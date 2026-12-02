#define _DARWIN_C_SOURCE
#include "scan-core.h"
#include <CommonCrypto/CommonDigest.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/acl.h>
#include <sys/xattr.h>
#include <unistd.h>

_Static_assert(NAME_MAX <= 255, "Native inventory requires bounded raw names.");

typedef enum { SCANNING, SINK_REJECTED, LIMIT_REACHED } ScanStatus;

typedef struct {
  const AosScanSink *sink;
  unsigned pass;
  size_t discovered, live_bytes;
  dev_t root_device;
  ScanStatus status;
} ScanContext;

/* Queued names, growing pointer arrays, active paths and one metadata value. */
static const size_t maximum_live_bytes =
  (size_t)AOS_SCAN_MAX_ENTRIES * (NAME_MAX + 1 + 3 * sizeof(char *)) +
  (size_t)(AOS_SCAN_MAX_DEPTH + 1) * (AOS_SCAN_MAX_DEPTH + 1) * (NAME_MAX + 1) +
  (size_t)AOS_SCAN_MAX_ATTRIBUTE * (2 + sizeof(char *) / 2) +
  1024 * 1024 + AOS_SCAN_WINDOW;

static AosScanBytes bytes(const void *value, size_t length) {
  return (AosScanBytes){value, length};
}
static AosScanBytes name_bytes(const char *value) { return bytes(value, strlen(value)); }
static int delivered(ScanContext *scan, int result) {
  if (result) scan->status = SINK_REJECTED;
  return scan->status;
}
static void issue(ScanContext *scan, const char *path, AosScanDiagnostic code, int error) {
  if (scan->status != SINK_REJECTED)
    delivered(scan, scan->sink->diagnostic(scan->sink->context, scan->pass, name_bytes(path), code, error));
}
static void *allocate(ScanContext *scan, size_t count, size_t width) {
  if (width && count > SIZE_MAX / width) { errno = ENOMEM; return NULL; }
  size_t length = count * width;
  if (length > maximum_live_bytes - scan->live_bytes) { errno = ENOMEM; return NULL; }
  void *value = malloc(length ? length : 1);
  if (value) scan->live_bytes += length;
  return value;
}
static void release(ScanContext *scan, void *value, size_t length) {
  if (value) { free(value); scan->live_bytes -= length; }
}

int aos_scan_stat_equal(const struct stat *a, const struct stat *b) {
  return a->st_dev == b->st_dev && a->st_ino == b->st_ino &&
    a->st_mode == b->st_mode && a->st_uid == b->st_uid && a->st_gid == b->st_gid &&
    a->st_rdev == b->st_rdev && a->st_size == b->st_size && a->st_nlink == b->st_nlink && a->st_flags == b->st_flags &&
    a->st_mtimespec.tv_sec == b->st_mtimespec.tv_sec && a->st_mtimespec.tv_nsec == b->st_mtimespec.tv_nsec &&
    a->st_ctimespec.tv_sec == b->st_ctimespec.tv_sec && a->st_ctimespec.tv_nsec == b->st_ctimespec.tv_nsec &&
    a->st_birthtimespec.tv_sec == b->st_birthtimespec.tv_sec && a->st_birthtimespec.tv_nsec == b->st_birthtimespec.tv_nsec;
}
static int compare_names(const void *a, const void *b) { return strcmp(*(char *const *)a, *(char *const *)b); }
static int unavailable(ScanContext *scan, AosScanValueKind kind, AosScanBytes name) {
  delivered(scan, scan->sink->value_unavailable(scan->sink->context, kind, name));
  return -1;
}
static void value(ScanContext *scan, AosScanValueKind kind, AosScanBytes name, const void *data, size_t length) {
  unsigned char hash[CC_SHA256_DIGEST_LENGTH];
  if (kind != AOS_SCAN_LINK) CC_SHA256(data, (CC_LONG)length, hash);
  if (delivered(scan, scan->sink->value_begin(scan->sink->context, kind, name, length, kind == AOS_SCAN_LINK ? NULL : hash))) return;
  for (size_t offset = 0; offset < length && !scan->status;) {
    size_t count = length - offset;
    if (count > AOS_SCAN_WINDOW) count = AOS_SCAN_WINDOW;
    delivered(scan, scan->sink->value_bytes(scan->sink->context, bytes((const unsigned char *)data + offset, count)));
    offset += count;
  }
  if (!scan->status) delivered(scan, scan->sink->value_end(scan->sink->context, kind));
}

static int acl_value(ScanContext *scan, int fd) {
  errno = 0;
  acl_t acl = acl_get_fd_np(fd, ACL_TYPE_EXTENDED);
  if (!acl) {
    if (errno != ENOENT) return unavailable(scan, AOS_SCAN_ACL, bytes(NULL, 0));
    value(scan, AOS_SCAN_ACL, bytes(NULL, 0), "", 0); return 0;
  }
  ssize_t length = acl_size(acl);
  void *data = length < 0 || length > AOS_SCAN_MAX_ATTRIBUTE ? NULL : allocate(scan, (size_t)length, 1);
  if (!data) { acl_free(acl); return unavailable(scan, AOS_SCAN_ACL, bytes(NULL, 0)); }
  ssize_t count = acl_copy_ext(data, acl, length);
  acl_free(acl);
  if (count < 0 || count > length) {
    release(scan, data, (size_t)length); return unavailable(scan, AOS_SCAN_ACL, bytes(NULL, 0));
  }
  value(scan, AOS_SCAN_ACL, bytes(NULL, 0), data, (size_t)count);
  release(scan, data, (size_t)length); return 0;
}

static int xattrs(ScanContext *scan, int fd) {
  ssize_t length = flistxattr(fd, NULL, 0, XATTR_SHOWCOMPRESSION);
  if (length < 0 || length > AOS_SCAN_MAX_ATTRIBUTE) return unavailable(scan, AOS_SCAN_XATTR, bytes(NULL, 0));
  char *data = allocate(scan, (size_t)length + 1, 1);
  if (!data) return unavailable(scan, AOS_SCAN_XATTR, bytes(NULL, 0));
  ssize_t actual = flistxattr(fd, data, (size_t)length, XATTR_SHOWCOMPRESSION);
  if (actual != length) {
    release(scan, data, (size_t)length + 1); return unavailable(scan, AOS_SCAN_XATTR, bytes(NULL, 0));
  }
  size_t count = 0;
  for (ssize_t i = 0; i < length; i++) if (!data[i]) count++;
  if (count > (size_t)length / 2) {
    release(scan, data, (size_t)length + 1); return unavailable(scan, AOS_SCAN_XATTR, bytes(NULL, 0));
  }
  char **names = allocate(scan, count + 1, sizeof(char *));
  if (!names) { release(scan, data, (size_t)length + 1); return unavailable(scan, AOS_SCAN_XATTR, bytes(NULL, 0)); }
  size_t index = 0;
  for (size_t offset = 0; offset < (size_t)length;) {
    size_t remaining = (size_t)length - offset;
    size_t n = strnlen(data + offset, remaining);
    if (!n || n == remaining || n > XATTR_MAXNAMELEN) {
      release(scan, names, (count + 1) * sizeof(char *)); release(scan, data, (size_t)length + 1);
      return unavailable(scan, AOS_SCAN_XATTR, bytes(NULL, 0));
    }
    names[index++] = data + offset; offset += n + 1;
  }
  qsort(names, index, sizeof(char *), compare_names);
  delivered(scan, scan->sink->xattrs_begin(scan->sink->context));
  int failure = 0;
  for (size_t i = 0; i < index && !scan->status; i++) {
    AosScanBytes name = name_bytes(names[i]);
    ssize_t size = fgetxattr(fd, names[i], NULL, 0, 0, XATTR_SHOWCOMPRESSION);
    void *payload = size < 0 || size > AOS_SCAN_MAX_ATTRIBUTE ? NULL : allocate(scan, (size_t)size + 1, 1);
    ssize_t observed = payload ? fgetxattr(fd, names[i], payload, (size_t)size, 0, XATTR_SHOWCOMPRESSION) : -1;
    if (observed < 0 || observed != size) failure = unavailable(scan, AOS_SCAN_XATTR, name);
    else value(scan, AOS_SCAN_XATTR, name, payload, (size_t)size);
    if (payload) release(scan, payload, (size_t)size + 1);
  }
  if (!scan->status) delivered(scan, scan->sink->xattrs_end(scan->sink->context));
  release(scan, names, (count + 1) * sizeof(char *)); release(scan, data, (size_t)length + 1);
  return failure;
}

static int file_digest(int fd, unsigned char *value) {
  CC_SHA256_CTX hash; CC_SHA256_Init(&hash);
  char buffer[AOS_SCAN_WINDOW]; ssize_t size;
  while ((size = read(fd, buffer, sizeof(buffer))) > 0) CC_SHA256_Update(&hash, buffer, (CC_LONG)size);
  if (size < 0) return -1;
  CC_SHA256_Final(value, &hash); return 0;
}

static void entry(ScanContext *, int, const char *, const char *, unsigned);
static void children(ScanContext *scan, int fd, const char *path, unsigned depth) {
  int duplicate = dup(fd);
  DIR *directory = duplicate < 0 ? NULL : fdopendir(duplicate);
  if (!directory) { if (duplicate >= 0) close(duplicate); issue(scan, path, AOS_SCAN_DIRECTORY_UNREADABLE, errno); return; }
  char **names = NULL; size_t count = 0, capacity = 0;
  errno = 0;
  struct dirent *child;
  while (!scan->status && (child = readdir(directory))) {
    if (!strcmp(child->d_name, ".") || !strcmp(child->d_name, "..")) continue;
    if (scan->discovered == AOS_SCAN_MAX_ENTRIES) {
      issue(scan, path, AOS_SCAN_INVENTORY_LIMIT, 0);
      if (scan->status != SINK_REJECTED) scan->status = LIMIT_REACHED;
      break;
    }
    size_t length = strnlen(child->d_name, NAME_MAX + 1);
    if (!length || length > NAME_MAX) { issue(scan, path, AOS_SCAN_DIRECTORY_UNREADABLE, 0); break; }
    if (count == capacity) {
      size_t next = capacity ? capacity * 2 : 8;
      if (next > AOS_SCAN_MAX_ENTRIES) next = AOS_SCAN_MAX_ENTRIES;
      char **grown = allocate(scan, next, sizeof(char *));
      if (!grown) { issue(scan, path, AOS_SCAN_ALLOCATION_FAILED, errno); break; }
      if (count) memcpy(grown, names, count * sizeof(char *));
      release(scan, names, capacity * sizeof(char *)); names = grown; capacity = next;
    }
    char *name = allocate(scan, length + 1, 1);
    if (!name) { issue(scan, path, AOS_SCAN_ALLOCATION_FAILED, errno); break; }
    memcpy(name, child->d_name, length + 1); names[count++] = name; scan->discovered++;
  }
  if (errno) issue(scan, path, AOS_SCAN_DIRECTORY_UNREADABLE, errno);
  closedir(directory); qsort(names, count, sizeof(char *), compare_names);
  for (size_t i = 0; i < count; i++) {
    size_t parent_length = strlen(path), name_length = strlen(names[i]);
    size_t length = parent_length + name_length + 2;
    char *child_path = scan->status ? NULL : allocate(scan, length, 1);
    if (!child_path) { if (!scan->status) issue(scan, path, AOS_SCAN_ALLOCATION_FAILED, errno); }
    else {
      memcpy(child_path, path, parent_length);
      size_t offset = parent_length;
      if (offset) child_path[offset++] = '/';
      memcpy(child_path + offset, names[i], name_length + 1);
      entry(scan, fd, names[i], child_path, depth + 1); release(scan, child_path, length);
    }
    release(scan, names[i], name_length + 1);
  }
  release(scan, names, capacity * sizeof(char *));
}

static void entry(ScanContext *scan, int parent, const char *name, const char *path, unsigned depth) {
  if (scan->status) return;
  if (depth > AOS_SCAN_MAX_DEPTH) { issue(scan, path, AOS_SCAN_INVENTORY_LIMIT, 0); return; }
  struct stat before, opened, after;
  if (fstatat(parent, name, &before, AT_SYMLINK_NOFOLLOW)) { issue(scan, path, AOS_SCAN_ENTRY_UNREADABLE, errno); return; }
  if (before.st_dev != scan->root_device) { issue(scan, path, AOS_SCAN_CROSS_DEVICE, 0); return; }
  if (before.st_flags & SF_DATALESS) { issue(scan, path, AOS_SCAN_DATALESS, 0); return; }
  int fd = -1;
  if (S_ISREG(before.st_mode) || S_ISDIR(before.st_mode) || S_ISLNK(before.st_mode)) {
    int flags = O_RDONLY | O_CLOEXEC | O_NONBLOCK;
    flags |= S_ISLNK(before.st_mode) ? O_SYMLINK : O_NOFOLLOW;
    if (S_ISDIR(before.st_mode)) flags |= O_DIRECTORY;
    fd = openat(parent, name, flags);
    if (fd < 0) { issue(scan, path, AOS_SCAN_ENTRY_UNREADABLE, errno); return; }
    if (fstat(fd, &opened) || !aos_scan_stat_equal(&before, &opened)) { issue(scan, path, AOS_SCAN_SOURCE_CHANGED, 0); close(fd); return; }
  }
  unsigned char hash[CC_SHA256_DIGEST_LENGTH];
  int data_error = S_ISREG(before.st_mode) ? file_digest(fd, hash) : 0;
  const size_t target_capacity = 1024 * 1024;
  char *target = NULL; ssize_t target_length = -1;
  if (S_ISLNK(before.st_mode)) {
    target = allocate(scan, target_capacity, 1);
    target_length = target ? readlinkat(parent, name, target, target_capacity) : -1;
    if (target_length < 0 || target_length == (ssize_t)target_capacity) issue(scan, path, AOS_SCAN_LINK_UNREADABLE, errno);
  }
  AosScanEntry observed = {scan->pass, name_bytes(path), before, S_ISREG(before.st_mode) && !data_error ? hash : NULL};
  if (!scan->status) delivered(scan, scan->sink->entry_begin(scan->sink->context, &observed));
  if (!scan->status) {
    if (target && target_length >= 0 && target_length < (ssize_t)target_capacity) value(scan, AOS_SCAN_LINK, bytes(NULL, 0), target, (size_t)target_length);
    else unavailable(scan, AOS_SCAN_LINK, bytes(NULL, 0));
  }
  release(scan, target, target_capacity);
  int acl_error = 0, xattr_error = 0;
  if (!scan->status) acl_error = fd < 0 ? unavailable(scan, AOS_SCAN_ACL, bytes(NULL, 0)) : acl_value(scan, fd);
  if (!scan->status) xattr_error = fd < 0 ? unavailable(scan, AOS_SCAN_XATTR, bytes(NULL, 0)) : xattrs(scan, fd);
  int after_error = fstatat(parent, name, &after, AT_SYMLINK_NOFOLLOW);
  if (!scan->status) delivered(scan, scan->sink->entry_end(scan->sink->context, after_error ? NULL : &after));
  if (data_error) issue(scan, path, AOS_SCAN_DATA_UNREADABLE, errno);
  if (acl_error) issue(scan, path, AOS_SCAN_ACL_UNREADABLE, 0);
  if (xattr_error) issue(scan, path, AOS_SCAN_XATTRS_UNREADABLE, 0);
  if (after_error || !aos_scan_stat_equal(&before, &after)) issue(scan, path, AOS_SCAN_SOURCE_CHANGED, 0);
  if (S_ISDIR(before.st_mode) && !scan->status) {
    children(scan, fd, path, depth);
    if (fstatat(parent, name, &after, AT_SYMLINK_NOFOLLOW) || !aos_scan_stat_equal(&before, &after)) issue(scan, path, AOS_SCAN_SOURCE_CHANGED, 0);
  }
  if (fd >= 0) close(fd);
}

int aos_scan_pass(int root_fd, unsigned pass, const AosScanSink *sink) {
  if (!sink || !sink->entry_begin || !sink->value_begin || !sink->value_bytes || !sink->value_end ||
      !sink->value_unavailable || !sink->xattrs_begin || !sink->xattrs_end || !sink->entry_end || !sink->diagnostic ||
      (pass != 1 && pass != 2)) return -1;
  struct stat root;
  if (fstat(root_fd, &root) || !S_ISDIR(root.st_mode)) return -1;
  ScanContext scan = {sink, pass, 1, 0, root.st_dev, 0};
  entry(&scan, root_fd, ".", "", 0);
  return scan.status == SINK_REJECTED ? 1 : 0;
}

typedef struct {
  int fd;
  struct stat before;
  char *path;
  char **names;
  size_t count, next, capacity;
} CursorDirectory;
struct AosScanCursor {
  CursorDirectory stack[AOS_SCAN_MAX_DEPTH + 1];
  unsigned depth;
  int fd, root_fd, phase, value_phase;
  size_t entries, allocated, limit, value_length, value_offset;
  struct stat before;
  char *path, *link;
  char **attributes;
  char *attribute_names;
  size_t attribute_count, attribute_index, attribute_names_length;
  unsigned char *value;
  AosScanValueKind value_kind;
  unsigned char data_hash[32];
  dev_t device;
};
static size_t cursor_charge(size_t n) {
  if (n > SIZE_MAX - 47) return SIZE_MAX;
  return ((n ? n : 1) + 15) / 16 * 16 + 32;
}
static void *cursor_alloc(AosScanCursor *c, size_t n) {
  size_t charge = cursor_charge(n);
  if (charge > c->limit - c->allocated) { errno = ENOMEM; return NULL; }
  void *p = malloc(n ? n : 1);
  if (p) c->allocated += charge;
  return p;
}
static void cursor_free(AosScanCursor *c, void *p, size_t n) {
  if (p) { free(p); c->allocated -= cursor_charge(n); }
}
static int cursor_names(AosScanCursor *c, CursorDirectory *d) {
  int duplicate = openat(d->fd, ".", O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  DIR *dir = duplicate < 0 ? NULL : fdopendir(duplicate);
  if (!dir) { if (duplicate >= 0) close(duplicate); return -1; }
  struct dirent *e; int error = 0;
  errno = 0;
  while ((e = readdir(dir))) {
    if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..")) continue;
    size_t n = strnlen(e->d_name, NAME_MAX + 1);
    if (!n || n > NAME_MAX || ++c->entries > AOS_SCAN_MAX_ENTRIES) { error = EOVERFLOW; break; }
    if (d->count == d->capacity) {
      size_t capacity = d->capacity ? d->capacity * 2 : 8;
      char **names = cursor_alloc(c, capacity * sizeof(char *));
      if (!names) { error = errno; break; }
      if (d->count) memcpy(names, d->names, d->count * sizeof(char *));
      cursor_free(c, d->names, d->capacity * sizeof(char *));
      d->names = names; d->capacity = capacity;
    }
    char *name = cursor_alloc(c, n + 1);
    if (!name) { error = errno; break; }
    memcpy(name, e->d_name, n + 1); d->names[d->count++] = name;
    errno = 0;
  }
  if (!error) error = errno;
  closedir(dir);
  qsort(d->names, d->count, sizeof(char *), compare_names);
  if (error) { errno = error; return -1; }
  return 0;
}
static void cursor_directory_close(AosScanCursor *c, CursorDirectory *d) {
  for (size_t i = 0; i < d->count; ++i) cursor_free(c, d->names[i], strlen(d->names[i]) + 1);
  cursor_free(c, d->names, d->capacity * sizeof(char *));
  if (d->fd >= 0) close(d->fd);
  cursor_free(c, d->path, d->path ? strlen(d->path) + 1 : 0);
  memset(d, 0, sizeof *d); d->fd = -1;
}
static void cursor_attributes_close(AosScanCursor *c) {
  cursor_free(c, c->attributes, c->attribute_count * sizeof(char *)); c->attributes = NULL;
  cursor_free(c, c->attribute_names, c->attribute_names_length); c->attribute_names = NULL;
  c->attribute_count = c->attribute_index = c->attribute_names_length = 0;
}
AosScanCursor *aos_scan_cursor_open(int root_fd, size_t limit) {
  if (limit > 256u * 1024u * 1024u || limit < cursor_charge(sizeof(AosScanCursor))) { errno = EINVAL; return NULL; }
  AosScanCursor *c = calloc(1, sizeof *c);
  if (!c) return NULL;
  c->limit = limit; c->allocated = cursor_charge(sizeof *c); c->fd = c->root_fd = -1;
  for (size_t i = 0; i <= AOS_SCAN_MAX_DEPTH; ++i) c->stack[i].fd = -1;
  c->root_fd = openat(root_fd, ".", O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  if (c->root_fd < 0 || fstat(c->root_fd, &c->before)) { aos_scan_cursor_close(c); return NULL; }
  c->device = c->before.st_dev; c->entries = 1;
  c->path = cursor_alloc(c, 1);
  if (!c->path) { aos_scan_cursor_close(c); return NULL; }
  c->path[0] = 0;
  return c;
}
static int cursor_open_entry(AosScanCursor *c, int parent, const char *name) {
  if (fstatat(parent, name, &c->before, AT_SYMLINK_NOFOLLOW)) return -1;
  if (c->before.st_dev != c->device || (c->before.st_flags & SF_DATALESS) ||
      !(S_ISREG(c->before.st_mode) || S_ISDIR(c->before.st_mode) || S_ISLNK(c->before.st_mode))) { errno = ENOTSUP; return -1; }
  int flags = O_RDONLY | O_CLOEXEC | O_NONBLOCK | (S_ISLNK(c->before.st_mode) ? O_SYMLINK : O_NOFOLLOW);
  if (S_ISDIR(c->before.st_mode)) flags |= O_DIRECTORY;
  c->fd = openat(parent, name, flags);
  struct stat opened;
  if (c->fd < 0 || fstat(c->fd, &opened) || !aos_scan_stat_equal(&c->before, &opened)) return -1;
  if (S_ISREG(c->before.st_mode) && file_digest(c->fd, c->data_hash)) return -1;
  if (S_ISLNK(c->before.st_mode)) {
    c->link = cursor_alloc(c, 16385);
    if (!c->link) return -1;
    ssize_t n = readlinkat(parent, name, c->link, 16385);
    if (n < 0 || n > 16384) { errno = EOVERFLOW; return -1; }
    c->link[n] = 0;
  }
  return 0;
}
static int cursor_value(AosScanCursor *c, AosCursorEvent *out) {
  unsigned char hash[32]; CC_SHA256(c->value, (CC_LONG)c->value_length, hash);
  out->kind = AOS_CURSOR_VALUE; out->value_kind = c->value_kind;
  out->byte_length = c->value_length; memcpy(out->sha256, hash, sizeof hash);
  out->name = c->value_kind == AOS_SCAN_XATTR ? name_bytes(c->attributes[c->attribute_index]) : bytes(NULL, 0);
  c->value_offset = 0; c->value_phase = 1;
  return 1;
}
int aos_scan_cursor_next(AosScanCursor *c, AosCursorEvent *out) {
  if (!c || !out || c->phase < 0) { errno = EINVAL; return -1; }
  memset(out, 0, sizeof *out);
  if (c->value_phase == 1) {
    if (c->value_offset < c->value_length) {
      size_t n = c->value_length - c->value_offset; if (n > AOS_SCAN_WINDOW) n = AOS_SCAN_WINDOW;
      out->kind = AOS_CURSOR_BYTES; out->value_kind = c->value_kind;
      out->bytes = bytes(c->value + c->value_offset, n); c->value_offset += n; return 1;
    }
    c->value_phase = 2;
    out->kind = AOS_CURSOR_VALUE_END; out->value_kind = c->value_kind; return 1;
  }
  if (c->value_phase == 2) {
    cursor_free(c, c->value, c->value_length); c->value = NULL; c->value_length = 0; c->value_phase = 0;
    if (c->phase == 5) ++c->attribute_index;
  }
  for (;;) {
    if (c->phase == 0) {
      if (cursor_open_entry(c, c->root_fd, ".")) goto failed;
      c->phase = 1;
    }
    if (c->phase == 1) {
      out->kind = AOS_CURSOR_ENTRY;
      out->entry = (AosScanEntry){1, name_bytes(c->path), c->before, S_ISREG(c->before.st_mode) ? c->data_hash : NULL};
      c->phase = 2; return 1;
    }
    if (c->phase == 2) {
      c->phase = 3;
      if (c->link) {
        c->value_kind = AOS_SCAN_LINK; c->value_length = strlen(c->link);
        c->value = cursor_alloc(c, c->value_length);
        if (!c->value) goto failed;
        memcpy(c->value, c->link, c->value_length);
        return cursor_value(c, out);
      }
    }
    if (c->phase == 3) {
      c->phase = 4; c->value_kind = AOS_SCAN_ACL;
      errno = 0; acl_t acl = acl_get_fd_np(c->fd, ACL_TYPE_EXTENDED);
      if (!acl && errno != ENOENT) goto failed;
      ssize_t n = acl ? acl_size(acl) : 0;
      if (n < 0 || n > 1048576) { if (acl) acl_free(acl); errno = EOVERFLOW; goto failed; }
      c->value_length = (size_t)n; c->value = cursor_alloc(c, c->value_length);
      if (!c->value) { if (acl) acl_free(acl); goto failed; }
      ssize_t actual = acl ? acl_copy_ext(c->value, acl, n) : 0;
      if (acl) acl_free(acl);
      if (actual != n) goto failed;
      return cursor_value(c, out);
    }
    if (c->phase == 4) {
      c->phase = 5;
      ssize_t n = flistxattr(c->fd, NULL, 0, XATTR_SHOWCOMPRESSION);
      if (n < 0 || n > 1048576) { errno = EOVERFLOW; goto failed; }
      c->attribute_names_length = (size_t)n;
      c->attribute_names = cursor_alloc(c, (size_t)n);
      if (!c->attribute_names || flistxattr(c->fd, c->attribute_names, (size_t)n, XATTR_SHOWCOMPRESSION) != n) goto failed;
      for (size_t offset = 0; offset < (size_t)n;) {
        size_t length = strnlen(c->attribute_names + offset, (size_t)n - offset);
        if (!length || length == (size_t)n - offset || length > XATTR_MAXNAMELEN) { errno = EILSEQ; goto failed; }
        ++c->attribute_count; offset += length + 1;
      }
      if (c->attribute_count > 65536) { errno = EOVERFLOW; goto failed; }
      c->attributes = cursor_alloc(c, c->attribute_count * sizeof(char *));
      if (!c->attributes) goto failed;
      size_t i = 0;
      for (size_t offset = 0; offset < (size_t)n;) { c->attributes[i++] = c->attribute_names + offset; offset += strlen(c->attribute_names + offset) + 1; }
      qsort(c->attributes, c->attribute_count, sizeof(char *), compare_names);
    }
    if (c->phase == 5) {
      if (c->attribute_index < c->attribute_count) {
        const char *name = c->attributes[c->attribute_index];
        ssize_t n = fgetxattr(c->fd, name, NULL, 0, 0, XATTR_SHOWCOMPRESSION);
        if (n < 0 || n > AOS_SCAN_MAX_ATTRIBUTE) { errno = EOVERFLOW; goto failed; }
        c->value_kind = AOS_SCAN_XATTR; c->value_length = (size_t)n; c->value = cursor_alloc(c, (size_t)n);
        if (!c->value || fgetxattr(c->fd, name, c->value, (size_t)n, 0, XATTR_SHOWCOMPRESSION) != n) goto failed;
        return cursor_value(c, out);
      }
      c->phase = 6;
    }
    if (c->phase == 6) {
      if (fstat(c->fd, &out->after) || !aos_scan_stat_equal(&c->before, &out->after)) { errno = ESTALE; goto failed; }
      out->kind = AOS_CURSOR_ENTRY_END; c->phase = 7; return 1;
    }
    if (c->phase == 7) {
      cursor_attributes_close(c);
      cursor_free(c, c->link, c->link ? 16385 : 0); c->link = NULL;
      if (S_ISDIR(c->before.st_mode)) {
        if (c->depth > AOS_SCAN_MAX_DEPTH) { errno = EOVERFLOW; goto failed; }
        CursorDirectory *d = &c->stack[c->depth++];
        d->fd = c->fd; c->fd = -1; d->path = c->path; c->path = NULL; d->before = c->before;
        if (cursor_names(c, d)) goto failed;
      } else { close(c->fd); c->fd = -1; cursor_free(c, c->path, strlen(c->path) + 1); c->path = NULL; }
      c->phase = 8;
    }
    if (c->phase == 8) {
      while (c->depth) {
        CursorDirectory *d = &c->stack[c->depth - 1];
        if (d->next < d->count) {
          const char *name = d->names[d->next++];
          size_t a = strlen(d->path), b = strlen(name), n = a + (a ? 1 : 0) + b;
          if (n > 16384 || c->depth > AOS_SCAN_MAX_DEPTH) { errno = EOVERFLOW; goto failed; }
          c->path = cursor_alloc(c, n + 1);
          if (!c->path) goto failed;
          memcpy(c->path, d->path, a); size_t offset = a;
          if (a) c->path[offset++] = '/'; memcpy(c->path + offset, name, b + 1);
          if (cursor_open_entry(c, d->fd, name)) goto failed;
          c->phase = 1; break;
        }
        struct stat after;
        if (fstat(d->fd, &after) || !aos_scan_stat_equal(&d->before, &after)) { errno = ESTALE; goto failed; }
        cursor_directory_close(c, d); --c->depth;
      }
      if (!c->depth && c->phase == 8) { c->phase = 9; }
      else continue;
    }
    if (c->phase == 9) { out->kind = AOS_CURSOR_COMPLETE; return 0; }
  }
failed:
  c->phase = -1; return -1;
}
size_t aos_scan_cursor_allocation(const AosScanCursor *c) { return c ? c->allocated : 0; }
void aos_scan_cursor_close(AosScanCursor *c) {
  if (!c) return;
  cursor_free(c, c->value, c->value_length);
  cursor_attributes_close(c);
  cursor_free(c, c->path, c->path ? strlen(c->path) + 1 : 0);
  cursor_free(c, c->link, c->link ? 16385 : 0);
  if (c->fd >= 0) close(c->fd);
  if (c->root_fd >= 0) close(c->root_fd);
  for (unsigned i = 0; i < c->depth; ++i) cursor_directory_close(c, &c->stack[i]);
  free(c);
}
