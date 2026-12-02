#include "filesystem.hpp"
#include "source.hpp"
#include <CommonCrypto/CommonDigest.h>
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
#include "external-enrollment.hpp"
#include "publication-enrollment.hpp"
#endif
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE) || defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
#include "external-enrollment.hpp"
#endif
#include <sys/acl.h>
#include <sys/attr.h>
#include <sys/mount.h>
#include <sys/xattr.h>
#include <dirent.h>
#include <fcntl.h>
#include <membership.h>
#include <pwd.h>
#include <unistd.h>
#include <uuid/uuid.h>
#include <algorithm>
#include <cerrno>
#include <charconv>
#include <cstring>
#include <limits>
#include <map>
#include <string_view>

namespace publication {
namespace {
thread_local std::vector<std::weak_ptr<Handle>> handles;
std::string decimal(uint64_t value) { return std::to_string(value); }
std::string uuidString(const unsigned char* value) {
  char text[37];
  uuid_unparse_lower(value, text);
  return text;
}
Identity identity(int fd, const struct stat& st) {
  struct attrlist attributes = {};
  attributes.bitmapcount = ATTR_BIT_MAP_COUNT;
  attributes.volattr = ATTR_VOL_INFO | ATTR_VOL_UUID;
  struct { uint32_t length; uuid_t uuid; } result = {};
  syscallResult(fgetattrlist(fd, &attributes, &result, sizeof result, 0));
  if (result.length != sizeof result || uuid_is_null(result.uuid)) fail("unsupported-host");
  return {S_ISDIR(st.st_mode) ? "directory" : "regular", uuidString(result.uuid), decimal(st.st_dev), decimal(st.st_ino), decimal(static_cast<uint64_t>(st.st_birthtimespec.tv_sec) * 1000000000 + st.st_birthtimespec.tv_nsec)};
}
std::vector<uint8_t> privateAcl(int fd, bool privateEntry) {
  acl_t acl = acl_get_fd_np(fd, ACL_TYPE_EXTENDED);
  if (!acl) {
    if (errno == ENOENT) return {};
    fail("unsupported-host");
  }
  std::unique_ptr<std::remove_pointer_t<acl_t>, decltype(&acl_free)> owned(acl, acl_free);
  uuid_t writer;
  uuid_t root;
  if (mbr_uid_to_uuid(getuid(), writer) || mbr_uid_to_uuid(0, root)) fail("unsupported-host");
  acl_entry_t entry;
  int cursor = ACL_FIRST_ENTRY;
  while (true) {
    int status = acl_get_entry(acl, cursor, &entry);
    if (status == -1) {
      if (errno == EINVAL) break;
      fail("unsupported-host");
    }
    if (status != 0) break;
    cursor = ACL_NEXT_ENTRY;
    acl_tag_t tag;
    acl_permset_t permissions;
    acl_flagset_t flags;
    syscallResult(acl_get_tag_type(entry, &tag));
    syscallResult(acl_get_permset(entry, &permissions));
    syscallResult(acl_get_flagset_np(entry, &flags));
    if (tag == ACL_EXTENDED_DENY || acl_get_flag_np(flags, ACL_ENTRY_ONLY_INHERIT) == 1) continue;
    if (tag != ACL_EXTENDED_ALLOW) fail("unsupported-host");
    void* qualifier = acl_get_qualifier(entry);
    if (!qualifier) fail("unsupported-host");
    bool trusted = uuid_compare(static_cast<unsigned char*>(qualifier), writer) == 0 || uuid_compare(static_cast<unsigned char*>(qualifier), root) == 0;
    acl_free(qualifier);
    if (trusted) continue;
    const acl_perm_t mutation[] = {ACL_WRITE_DATA, ACL_APPEND_DATA, ACL_DELETE, ACL_DELETE_CHILD, ACL_WRITE_ATTRIBUTES, ACL_WRITE_EXTATTRIBUTES, ACL_WRITE_SECURITY, ACL_CHANGE_OWNER};
    for (auto permission : mutation) if (acl_get_perm_np(permissions, permission) != 0) fail("unsafe-ancestry");
    if (privateEntry && (acl_get_perm_np(permissions, ACL_READ_DATA) != 0 || acl_get_perm_np(permissions, ACL_SEARCH) != 0)) fail("unsafe-ancestry");
  }
  ssize_t length = acl_size(acl);
  if (length < 0 || length > 65536) fail("unsupported-host");
  std::vector<uint8_t> bytes(static_cast<size_t>(length));
  if (length && acl_copy_ext_native(bytes.data(), acl, length) != length) fail("unsupported-host");
  return bytes;
}
std::shared_ptr<Handle> remember(int fd, std::shared_ptr<Handle> parent, const std::string& name, bool privateEntry, bool writable, bool directory) {
  auto handle = std::make_shared<Handle>(fd);
  handle->parent = std::move(parent);
  handle->name = name;
  handle->privateEntry = privateEntry;
  handle->writable = writable;
  handle->object = inspectFd(fd, privateEntry, directory).object;
  handles.erase(std::remove_if(handles.begin(), handles.end(), [](const auto& value) { return value.expired(); }), handles.end());
  handles.push_back(handle);
  return handle;
}
std::vector<std::shared_ptr<Handle>> linkedHandlesAt(const std::shared_ptr<Handle>& source) {
  std::vector<std::shared_ptr<Handle>> linked;
  for (const auto& weak : handles) {
    auto handle = weak.lock();
    if (!handle || handle->descriptor.fd < 0 || !handle->parent || !(handle->parent->object == source->parent->object) || !(handle->object == source->object)) continue;
    try { guard(handle); } catch (const Failure&) { continue; }
    linked.push_back(std::move(handle));
  }
  return linked;
}
bool descendant(const std::shared_ptr<Handle>& handle, const std::shared_ptr<Handle>& anchor) {
  for (auto current = handle; current; current = current->parent) if (current == anchor) return true;
  return false;
}
void rejectSidecarDirectory(const std::shared_ptr<Handle>& parent, const std::string& name) {
  std::string folded = name;
  for (auto& byte : folded) if (byte >= 'A' && byte <= 'Z') byte += 'a' - 'A';
  if (folded == "journal-ownership") fail("unsafe-ancestry");
  struct stat candidate, sidecars;
  if (fstatat(parent->descriptor.fd, name.c_str(), &candidate, AT_SYMLINK_NOFOLLOW) == 0 && fstatat(parent->descriptor.fd, "journal-ownership", &sidecars, AT_SYMLINK_NOFOLLOW) == 0 && candidate.st_dev == sidecars.st_dev && candidate.st_ino == sidecars.st_ino) fail("unsafe-ancestry");
}
}
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
thread_local std::function<void(const char*)> checkpointHook;
#endif
void checkpoint(const char* edge) {
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
  auto hook = checkpointHook;
  if (hook) hook(edge);
#else
  (void)edge;
#endif
}
[[noreturn]] void fail(const char* code) { throw Failure(code); }
void syscallResult(int result) {
  if (result >= 0) return;
  switch (errno) {
    case EEXIST: case ENOTEMPTY: fail("exists");
    case ENOENT: fail("missing");
    case ELOOP: case ENOTDIR: case EACCES: case EPERM: fail("unsafe-ancestry");
    case ENOTSUP: case EXDEV: case EILSEQ: fail("unsupported-host");
    default: fail("io");
  }
}
Descriptor::~Descriptor() { if (fd >= 0) ::close(fd); }
bool Identity::operator==(const Identity& other) const { return kind == other.kind && volume == other.volume && device == other.device && inode == other.inode && birth == other.birth; }
void requireIdentity(const Identity& actual, const Identity& expected) { if (!(actual == expected)) fail("identity-changed"); }
std::string base64(const void* data, size_t length) {
  const auto* bytes = static_cast<const uint8_t*>(data);
  const char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string result;
  for (size_t i = 0; i < length; i += 3) {
    unsigned value = static_cast<unsigned>(bytes[i]) << 16;
    if (i + 1 < length) value |= static_cast<unsigned>(bytes[i + 1]) << 8;
    if (i + 2 < length) value |= bytes[i + 2];
    result += alphabet[(value >> 18) & 63]; result += alphabet[(value >> 12) & 63];
    result += i + 1 < length ? alphabet[(value >> 6) & 63] : '=';
    result += i + 2 < length ? alphabet[value & 63] : '=';
  }
  return result;
}
void requireAccount() { if (getuid() == 0 || getuid() != geteuid()) fail("unsupported-host"); }
void component(const std::string& name) { static_assert(NAME_MAX <= 255); if (name.empty() || name == "." || name == ".." || name.size() > NAME_MAX || name.find('/') != std::string::npos || name.find('\0') != std::string::npos) fail("unsafe-ancestry"); }
Identity physicalIdentityFd(int fd) {
  struct stat st;
  syscallResult(fstat(fd, &st));
  if (!S_ISDIR(st.st_mode) && !S_ISREG(st.st_mode)) fail("unsafe-ancestry");
  return identity(fd, st);
}
Observation inspectFd(int fd, bool privateEntry, bool directory) {
  requireAccount();
  struct stat st;
  syscallResult(fstat(fd, &st));
  if (directory ? !S_ISDIR(st.st_mode) : !S_ISREG(st.st_mode)) fail("unsafe-ancestry");
  if (privateEntry) {
    if (st.st_uid != getuid() || (st.st_mode & 07777) != (directory ? 0700 : 0600) || (st.st_flags & ~(UF_HIDDEN | UF_NODUMP | UF_TRACKED))) fail("unsafe-ancestry");
  } else if ((st.st_uid != 0 && st.st_uid != getuid()) || (st.st_mode & 0022)) fail("unsafe-ancestry");
  if (!directory && st.st_nlink != 1) fail("unsafe-ancestry");
  struct statfs filesystem;
  syscallResult(fstatfs(fd, &filesystem));
  if (!(filesystem.f_flags & MNT_LOCAL) || (privateEntry && (filesystem.f_flags & MNT_RDONLY))) fail("unsupported-host");
  auto acl = privateAcl(fd, privateEntry);
  return {identity(fd, st), st, std::move(acl)};
}
Observation guard(const std::shared_ptr<Handle>& handle) {
  checkpoint("before-handle-guard");
  requireAccount();
  if (!handle || handle->descriptor.fd < 0) fail("expired");
  if (handle->parent) {
    guard(handle->parent);
    struct stat entry;
    syscallResult(fstatat(handle->parent->descriptor.fd, handle->name.c_str(), &entry, AT_SYMLINK_NOFOLLOW));
    if (entry.st_dev != static_cast<dev_t>(std::stoull(handle->object.device)) || entry.st_ino != std::stoull(handle->object.inode) || entry.st_birthtimespec.tv_sec < 0 || std::to_string(static_cast<uint64_t>(entry.st_birthtimespec.tv_sec) * 1000000000 + entry.st_birthtimespec.tv_nsec) != handle->object.birth) fail("identity-changed");
  }
  auto observation = inspectFd(handle->descriptor.fd, handle->privateEntry, handle->object.kind == "directory");
  requireIdentity(observation.object, handle->object);
  return observation;
}
std::shared_ptr<Anchor> realAccount() {
  requireAccount();
  size_t length = 16384;
  std::vector<char> bytes(length);
  struct passwd record;
  struct passwd* found = nullptr;
  while (true) {
    int status = getpwuid_r(getuid(), &record, bytes.data(), bytes.size(), &found);
    if (!status && found) break;
    if (status != ERANGE || bytes.size() >= 1048576) fail("unsupported-host");
    bytes.resize(bytes.size() * 2);
  }
  auto anchor = std::make_shared<Anchor>();
  anchor->uid = getuid();
  anchor->home = found->pw_dir;
  anchor->syncHome = anchor->home;
  if (anchor->home.empty() || anchor->home.front() != '/') fail("unsupported-host");
  uuid_t account, host;
  struct timespec timeout = {2, 0};
  if (mbr_uid_to_uuid(getuid(), account) || gethostuuid(host, &timeout) || uuid_is_null(account) || uuid_is_null(host)) fail("unsupported-host");
  anchor->accountUuid = uuidString(account); anchor->hostUuid = uuidString(host);
  return anchor;
}
std::shared_ptr<Handle> privateDirectory(const std::string& path) {
  if (path.empty() || path.front() != '/') fail("unsupported-host");
  int rootFd = open("/", O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW);
  syscallResult(rootFd);
  auto current = remember(rootFd, nullptr, "", false, false, true);
  size_t start = 1;
  while (start < path.size()) {
    size_t end = path.find('/', start);
    std::string name = path.substr(start, end - start);
    component(name);
    int fd = openat(current->descriptor.fd, name.c_str(), O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
    syscallResult(fd);
    bool last = end == std::string::npos;
    current = remember(fd, current, name, last, false, true);
    if (last) break;
    start = end + 1;
  }
  guard(current);
  char canonical[PATH_MAX];
  syscallResult(fcntl(current->descriptor.fd, F_GETPATH, canonical));
  if (path != canonical) fail("unsafe-ancestry");
  return current;
}
std::shared_ptr<Anchor> resolveAnchor() {
#ifdef AOS_PUBLICATION_CATALOG_PROBE
  fail("unsupported-host");
#else
  auto anchor = realAccount();
  anchor->path = anchor->home + "/Library/Application Support";
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
  anchor->path = AOS_PUBLICATION_FIXTURE_ANCHOR;
  anchor->syncHome = AOS_PUBLICATION_FIXTURE_SYNC_HOME;
#endif
  anchor->directory = privateDirectory(anchor->path);
  return anchor;
#endif
}
std::shared_ptr<Handle> openChild(const std::shared_ptr<Handle>& parent, const std::string& name, bool directory, bool writable) {
  component(name); guard(parent); rejectSidecarDirectory(parent, name);
  struct stat before;
  syscallResult(fstatat(parent->descriptor.fd, name.c_str(), &before, AT_SYMLINK_NOFOLLOW));
  if (directory ? !S_ISDIR(before.st_mode) : (!S_ISREG(before.st_mode) || before.st_nlink != 1)) fail("unsafe-ancestry");
  int flags = (writable ? O_RDWR : O_RDONLY) | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK;
  if (directory) flags |= O_DIRECTORY;
  int fd = openat(parent->descriptor.fd, name.c_str(), flags);
  syscallResult(fd);
  auto handle = remember(fd, parent, name, true, writable, directory);
  guard(handle);
  return handle;
}
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
namespace {
bool policyNamespaceObject(const std::shared_ptr<Interval>& interval,
                           const std::shared_ptr<Handle>& handle) {
  if (handle->object == interval->policyNamespace) return true;
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
  return enrolledAcquisitionDescendant(handle);
#else
  auto parent = handle->parent;
  if (!parent) return false;
  if (parent->object == interval->policyNamespace)
    return handle->object.kind == "directory" ? policyDirectory(handle->name) : policyFile(handle->name);
  return parent->parent && parent->parent->object == interval->policyNamespace &&
    policyDirectory(parent->name) && handle->object.kind == "regular";
#endif
}
void requirePolicyChild(const std::shared_ptr<Interval>& interval,
                        const std::shared_ptr<Handle>& parent,
                        const std::string& name, bool directory) {
  if (!interval->policyLease) return;
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
  if (parent->object == interval->policyNamespace) {
    if (!directory || name != "native-sources") fail("unsafe-ancestry");
  } else if (!enrolledAcquisitionDescendant(parent)) {
    fail("unsafe-ancestry");
  }
#else
  if (parent->object == interval->policyNamespace) {
    const auto temporary = std::string_view(name).compare(0, 9, "selector-") == 0;
    if (directory ? !policyDirectory(name) : !temporary) fail("unsafe-ancestry");
  } else if (directory || !parent->parent ||
      !(parent->parent->object == interval->policyNamespace) || !policyDirectory(parent->name)) {
    fail("unsafe-ancestry");
  }
#endif
}
}
#endif
#if defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
namespace {
bool catalogStageAttempt(const std::string& name) {
  return name.size() == 36 && name[8] == '-' && name[13] == '-' &&
    name[18] == '-' && name[23] == '-' &&
    std::count(name.begin(), name.end(), '-') == 4 &&
    name.find_first_not_of("0123456789abcdef-") == std::string::npos;
}
std::vector<std::string> catalogRelative(
    const std::shared_ptr<Handle>& handle, const Identity& nameSpace) {
  std::vector<std::string> result;
  for (auto current = handle; current && current->parent; current = current->parent) {
    if (current->object == nameSpace) {
      std::reverse(result.begin(), result.end());
      return result;
    }
    result.push_back(current->name);
  }
  return {};
}
#ifdef AOS_PUBLICATION_CATALOG_GENESIS
bool genesisPath(const std::vector<std::string>& path, const std::string& candidate) {
  if (path.empty() || !genesisCatalogDirectory(path[0])) return false;
  if (path.size() == 1) return true;
  if (path[0] == "staging" ? !catalogStageAttempt(path[1]) :
      path[0] != "candidates" || path[1] != candidate) return false;
  if (path.size() == 2) return true;
  if (path[2] == "00 Module Admin") return path.size() == 3;
  return path[2] == ".academic-os" && (path.size() == 3 ||
    (path.size() == 4 && (path[3] == "control-generations" || path[3] == "retained-inputs")));
}
#endif
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
bool namedMemberPath(const EnrolledNamedGroup& group,
                     std::vector<std::string>::const_iterator first,
                     std::vector<std::string>::const_iterator last,
                     bool directory) {
  const auto depth = static_cast<size_t>(last - first);
  return std::any_of(group.members.begin(), group.members.end(), [&](const auto& member) {
    const auto count = member.destination.size() - 1;
    return (directory ? depth < count : depth == count) &&
      std::equal(first, last, member.destination.begin() + 1);
  });
}
bool namedStagePath(const std::shared_ptr<Interval>& interval,
                    const std::vector<std::string>& path, bool directory) {
  if (path.size() < 2 || path[0] != "staging" || !catalogStageAttempt(path[1]) ||
      (!interval->namedAttempt.empty() && path[1] != interval->namedAttempt))
    return false;
  if (!namedMemberPath(*interval->namedGroup, path.begin() + 2, path.end(), directory))
    return false;
  interval->namedAttempt = path[1];
  return true;
}
const EnrolledNamedMember& enrolledNamedLeaf(const std::shared_ptr<Interval>& interval,
                                             const std::shared_ptr<Handle>& file) {
  const auto path = catalogRelative(file, interval->policyNamespace);
  if (!namedStagePath(interval, path, false)) fail("unsafe-ancestry");
  const auto found = std::find_if(interval->namedGroup->members.begin(),
      interval->namedGroup->members.end(), [&](const auto& member) {
        return std::equal(path.begin() + 2, path.end(),
                          member.destination.begin() + 1, member.destination.end());
      });
  if (found == interval->namedGroup->members.end()) fail("unsafe-ancestry");
  return *found;
}
bool namedPromotedPath(const std::shared_ptr<Interval>& interval,
                       const std::shared_ptr<Handle>& handle) {
  const auto path = catalogRelative(handle, interval->namedCandidate->object);
  return !path.empty() && path[0] == interval->namedGroup->top &&
    namedMemberPath(*interval->namedGroup, path.begin() + 1, path.end(),
                    handle->object.kind == "directory");
}
#endif
}
#endif
static void guardOwnerTarget(const std::shared_ptr<Interval>& interval,
                             const std::shared_ptr<Handle>& handle,
                             [[maybe_unused]] bool syncPromoted) {
  if (!interval || !interval->active) fail("expired");
  if (!descendant(handle, interval->anchor->directory)) fail("unsafe-ancestry");
  guard(handle);
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
  checkedExternalCatalogAnchor(interval->policyLease);
  if (!(handle->object == interval->anchor->directory->object) &&
      !(handle->object == interval->policyLedger) &&
      !(handle->object == interval->policyNamespace) &&
      !enrolledPublicationTarget(interval, handle)) fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
  checkedExternalCatalogAnchor(interval->policyLease);
  guard(interval->namedCandidate);
  guard(interval->namedSource);
  const auto path = catalogRelative(handle, interval->policyNamespace);
  if (!(handle->object == interval->anchor->directory->object) &&
      !(handle->object == interval->policyLedger) &&
      !(handle->object == interval->policyNamespace) &&
      !(handle->object == interval->namedCandidate->object) &&
      !(handle->object.kind == "directory" && path == std::vector<std::string>{"staging"}) &&
      !(syncPromoted && namedPromotedPath(interval, handle)) &&
      !namedStagePath(interval, path, handle->object.kind == "directory"))
    fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_GENESIS)
  checkedExternalCatalogAnchor(interval->policyLease);
  if (!(handle->object == interval->anchor->directory->object) &&
      !(handle->object == interval->policyLedger) &&
      !(handle->object == interval->policyNamespace) &&
      (handle->object.kind != "directory" ||
       !genesisPath(catalogRelative(handle, interval->policyNamespace), interval->genesisCandidate)))
    fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
  if (interval->policyLease) {
    checkedExternalCatalogAnchor(interval->policyLease);
    if (!(handle->object == interval->anchor->directory->object) &&
        !(handle->object == interval->policyLedger) &&
        !policyNamespaceObject(interval, handle))
      fail("unsafe-ancestry");
  }
#endif
  recheckExclusions(interval->anchor);
}
void guardInterval(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& handle) {
  guardOwnerTarget(interval, handle, false);
}
static uint64_t openDescriptorCount() {
  DIR* directory = opendir("/dev/fd");
  if (!directory && (errno == EMFILE || errno == ENFILE)) fail("capacity-exhausted");
  if (!directory) fail("io");
  std::unique_ptr<DIR, decltype(&closedir)> owned(directory, closedir);
  uint64_t count = 0;
  errno = 0;
  while (auto* entry = readdir(directory)) {
    const char* end = entry->d_name + std::strlen(entry->d_name);
    int descriptor = -1;
    const auto parsed = std::from_chars(entry->d_name, end, descriptor);
    if (parsed.ec == std::errc{} && parsed.ptr == end && descriptor >= 0) ++count;
  }
  if (errno) syscallResult(-1);
  return count;
}
static unsigned __int128 availableSpace(const std::shared_ptr<Handle>& handle) {
  struct statfs filesystem;
  syscallResult(fstatfs(handle->descriptor.fd, &filesystem));
  if (!(filesystem.f_flags & MNT_LOCAL) || filesystem.f_flags & MNT_RDONLY ||
      !filesystem.f_bsize) fail("unsupported-host");
  return static_cast<unsigned __int128>(filesystem.f_bsize) * filesystem.f_bavail;
}
AcquisitionHeadroom acquisitionHeadroom(const std::shared_ptr<Anchor>& owner,
                                        const std::shared_ptr<Handle>& destination,
                                        const std::shared_ptr<Handle>& ledger,
                                        size_t additionalDescriptors,
                                        uint64_t destinationBytes, uint64_t ledgerBytes) {
  if (!owner->exclusions || !descendant(destination, owner->directory) ||
      !descendant(ledger, owner->directory)) fail("unsafe-ancestry");
  const auto target = guard(destination);
  const auto journal = guard(ledger);
  const int descriptorLimit = getdtablesize();
  if (descriptorLimit <= 0) fail("unsupported-host");
  const auto limit = static_cast<uint64_t>(descriptorLimit);
  const auto open = openDescriptorCount();
  const auto guards = std::max<size_t>(3, owner->exclusions->traversalDescriptors);
  if (open > limit || guards > limit - open ||
      additionalDescriptors > limit - open - guards)
    return AcquisitionHeadroom::descriptors;
  auto space = availableSpace(destination);
  // Separately mounted APFS volumes can draw on the same container.
  if (target.object.volume != journal.object.volume || target.object.device != journal.object.device)
    space = std::min(space, availableSpace(ledger));
  if (static_cast<unsigned __int128>(destinationBytes) + ledgerBytes > space)
    return AcquisitionHeadroom::space;
  return AcquisitionHeadroom::available;
}
std::shared_ptr<Handle> createChild(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& parent, const std::string& name, bool directory) {
  component(name); guardInterval(interval, parent);
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
  requireEnrolledPublicationChild(interval, parent, name, directory);
#elif defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
  auto path = catalogRelative(parent, interval->policyNamespace);
  path.push_back(name);
  if (!namedStagePath(interval, path, directory)) fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_GENESIS)
  auto path = catalogRelative(parent, interval->policyNamespace);
  if (!(parent->object == interval->policyNamespace) && path.empty()) fail("unsafe-ancestry");
  path.push_back(name);
  if (!directory || !genesisPath(path, interval->genesisCandidate) ||
      (path.size() > 1 && path[0] != "staging"))
    fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
  requirePolicyChild(interval, parent, name, directory);
#endif
  rejectSidecarDirectory(parent, name);
  if (directory) {
    checkpoint("before-create-directory");
    syscallResult(mkdirat(parent->descriptor.fd, name.c_str(), 0700));
    auto handle = openChild(parent, name, true, false);
    checkpoint("after-create-directory");
    return handle;
  }
  checkpoint("before-create-regular");
  int fd = openat(parent->descriptor.fd, name.c_str(), O_RDWR | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK, 0600);
  syscallResult(fd);
  auto handle = remember(fd, parent, name, true, true, false);
  guard(handle);
  checkpoint("after-create-regular");
  return handle;
}
uint64_t maximumFileOffset() {
  return std::min({uint64_t{9007199254740991}, static_cast<uint64_t>(std::numeric_limits<size_t>::max()), static_cast<uint64_t>(std::numeric_limits<off_t>::max())});
}
size_t checkedLength(off_t length) {
  if (length < 0 || static_cast<uint64_t>(length) > maximumFileOffset()) fail("unsafe-ancestry");
  return static_cast<size_t>(length);
}
size_t checkedEnd(size_t offset, size_t length) {
  if (offset > maximumFileOffset() || length > maximumFileOffset() - offset) fail("unsafe-ancestry");
  return offset + length;
}
bool sameSnapshot(const Observation& a, const Observation& b) {
  return a.object == b.object && a.stat.st_size == b.stat.st_size &&
    a.stat.st_mtimespec.tv_sec == b.stat.st_mtimespec.tv_sec && a.stat.st_mtimespec.tv_nsec == b.stat.st_mtimespec.tv_nsec &&
    a.stat.st_ctimespec.tv_sec == b.stat.st_ctimespec.tv_sec && a.stat.st_ctimespec.tv_nsec == b.stat.st_ctimespec.tv_nsec;
}
void requireExactDirectoryMembers(
    const std::shared_ptr<Handle>& parent,
    const std::vector<std::shared_ptr<Handle>>& members) {
  constexpr size_t maximumMembers = maximumExactDirectoryMembers;
  if (members.size() > maximumMembers) fail("capacity-exhausted");
  const auto before = guard(parent);
  if (before.object.kind != "directory") fail("unsafe-ancestry");
  std::array<ino_t, maximumMembers> inodes{};
  std::array<bool, maximumMembers> matched{};
  for (size_t index = 0; index < members.size(); ++index) {
    const auto& member = members[index];
    if (member->parent != parent) fail("unsafe-ancestry");
    const auto value = guard(member);
    if (value.object.device != before.object.device ||
        value.object.volume != before.object.volume) fail("identity-changed");
    inodes[index] = value.stat.st_ino;
  }
  const auto fd = openat(parent->descriptor.fd, ".",
                        O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  syscallResult(fd);
  DIR* raw = fdopendir(fd);
  if (!raw) { ::close(fd); fail("io"); }
  std::unique_ptr<DIR, decltype(&closedir)> entries(raw, closedir);
  errno = 0;
  while (const auto* entry = readdir(entries.get())) {
    const std::string_view name(entry->d_name);
    if (name == "." || name == "..") continue;
    const auto member = std::find_if(members.begin(), members.end(),
        [&](const auto& expected) { return expected->name == name; });
    if (member == members.end()) fail("identity-changed");
    const auto index = static_cast<size_t>(member - members.begin());
    if (matched[index] || inodes[index] != entry->d_ino) fail("identity-changed");
    matched[index] = true;
  }
  if (errno) syscallResult(-1);
  for (size_t index = 0; index < members.size(); ++index) {
    if (!matched[index]) fail("identity-changed");
    guard(members[index]);
  }
  const auto after = guard(parent);
  if (!sameSnapshot(before, after) || before.acl != after.acl ||
      before.stat.st_nlink != after.stat.st_nlink ||
      before.stat.st_uid != after.stat.st_uid ||
      before.stat.st_gid != after.stat.st_gid ||
      before.stat.st_mode != after.stat.st_mode ||
      before.stat.st_flags != after.stat.st_flags) fail("identity-changed");
}
void requireNamedPlacementChildren(
    const std::shared_ptr<Handle>& parent,
    const std::vector<std::pair<std::string, Identity>>& children) {
  if (children.size() > maximumNamedPlacementChildren) fail("capacity-exhausted");
  const auto before = guard(parent);
  if (before.object.kind != "directory") fail("unsafe-ancestry");
  std::map<std::string_view, const Identity*, std::less<>> expected;
  for (const auto& [name, object] : children) {
    component(name);
    if (object.device != before.object.device || object.volume != before.object.volume ||
        (object.kind != "directory" && object.kind != "regular") ||
        !expected.emplace(name, &object).second) fail("identity-changed");
  }
  const auto scanFd = openat(parent->descriptor.fd, ".",
                             O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  syscallResult(scanFd);
  DIR* raw = fdopendir(scanFd);
  if (!raw) { ::close(scanFd); fail("io"); }
  std::unique_ptr<DIR, decltype(&closedir)> entries(raw, closedir);
  for (;;) {
    errno = 0;
    const auto* entry = readdir(entries.get());
    if (!entry) {
      if (errno) syscallResult(-1);
      break;
    }
    const std::string_view name(entry->d_name);
    if (name == "." || name == "..") continue;
    const auto accepted = expected.find(name);
    if (accepted == expected.end()) fail("identity-changed");
    const auto& object = *accepted->second;
    const auto child = openChild(parent, std::string(name), object.kind == "directory", false);
    const auto observed = guard(child);
    if (!(observed.object == object) || observed.stat.st_ino != entry->d_ino)
      fail("identity-changed");
    expected.erase(accepted);
  }
  if (!expected.empty()) fail("identity-changed");
  const auto after = guard(parent);
  if (!sameSnapshot(before, after) || before.acl != after.acl ||
      before.stat.st_nlink != after.stat.st_nlink ||
      before.stat.st_uid != after.stat.st_uid ||
      before.stat.st_gid != after.stat.st_gid ||
      before.stat.st_mode != after.stat.st_mode ||
      before.stat.st_flags != after.stat.st_flags) fail("identity-changed");
}

static bool namedPlacementProvenance(int fd) {
  std::array<char, 256> names{};
  const auto count = flistxattr(fd, names.data(), names.size(), XATTR_SHOWCOMPRESSION);
  constexpr char provenance[] = "com.apple.provenance";
  if (count != 0 && (count != static_cast<ssize_t>(sizeof provenance) ||
                     std::memcmp(names.data(), provenance, sizeof provenance)))
    fail("unsupported-representation");
  return count != 0;
}

std::pair<Observation, bool> observeNamedPlacementFile(
    const std::shared_ptr<Handle>& file) {
  const auto before = guard(file);
  if (before.object.kind != "regular" || (before.stat.st_mode & 07777) != 0600 ||
      before.stat.st_nlink != 1 || before.stat.st_flags || !before.acl.empty())
    fail("unsupported-representation");
  const bool provenance = namedPlacementProvenance(file->descriptor.fd);
  const auto after = guard(file);
  if (!sameSnapshot(before, after) || before.acl != after.acl ||
      before.stat.st_nlink != after.stat.st_nlink ||
      before.stat.st_uid != after.stat.st_uid || before.stat.st_gid != after.stat.st_gid ||
      before.stat.st_mode != after.stat.st_mode ||
      before.stat.st_flags != after.stat.st_flags) fail("identity-changed");
  return {after, provenance};
}

static bool insideNamedPlacementStage(const std::shared_ptr<Interval>& interval,
                                      const std::shared_ptr<Handle>& file,
                                      size_t maximumDepth = 5) {
  auto stage = file;
  for (size_t depth = 1; depth <= maximumDepth && stage; ++depth, stage = stage->parent) {
    const auto staging = stage->parent;
    const auto nameSpace = staging ? staging->parent : nullptr;
    if (staging && staging->name == "staging" && nameSpace &&
        nameSpace->name == "academic-os-control-publication" &&
        nameSpace->parent == interval->anchor->directory) {
      return true;
    }
  }
  return false;
}
constexpr size_t namedPlacementDataWindow = 256 * 1024;
static void readNamedBytes(int fd, uint8_t* bytes,
                           size_t offset, size_t length) {
  checkedEnd(offset, length);
  for (size_t done = 0; done < length;) {
    const auto received = pread(fd, bytes + done, length - done,
                                static_cast<off_t>(offset + done));
    if (received < 0 && errno == EINTR) continue;
    if (received <= 0) fail("identity-changed");
    done += static_cast<size_t>(received);
  }
}
static std::string namedPlacementHexDigest(
    const std::array<unsigned char, CC_SHA256_DIGEST_LENGTH>& digest) {
  constexpr char hex[] = "0123456789abcdef";
  std::string result;
  for (const auto byte : digest) {
    result.push_back(hex[byte >> 4]);
    result.push_back(hex[byte & 15]);
  }
  return result;
}
static std::string namedPlacementHash(int fd, size_t length) {
  std::array<uint8_t, namedPlacementDataWindow> block;
  CC_SHA256_CTX hash;
  CC_SHA256_Init(&hash);
  for (size_t offset = 0; offset < length;) {
    const auto count = std::min(block.size(), length - offset);
    readNamedBytes(fd, block.data(), offset, count);
    CC_SHA256_Update(&hash, block.data(), static_cast<CC_LONG>(count));
    offset += count;
  }
  std::array<unsigned char, CC_SHA256_DIGEST_LENGTH> digest;
  CC_SHA256_Final(digest.data(), &hash);
  return namedPlacementHexDigest(digest);
}
void requireNamedPlacementHash(const std::shared_ptr<Handle>& file, size_t length,
                               const std::string& expected) {
  const auto before = observeNamedPlacementFile(file).first;
  if (checkedLength(before.stat.st_size) != length ||
      namedPlacementHash(file->descriptor.fd, length) != expected)
    fail("identity-changed");
  const auto after = observeNamedPlacementFile(file).first;
  if (!sameSnapshot(before, after) || before.acl != after.acl ||
      before.stat.st_uid != after.stat.st_uid ||
      before.stat.st_gid != after.stat.st_gid) fail("identity-changed");
}

static void requireDonorLocation(int parent, const std::string& name,
                                 const Observation& observed) {
  struct stat linked;
  syscallResult(fstatat(parent, name.c_str(), &linked, AT_SYMLINK_NOFOLLOW));
  const auto& held = observed.stat;
  if (linked.st_dev != held.st_dev || linked.st_ino != held.st_ino ||
      linked.st_birthtimespec.tv_sec != held.st_birthtimespec.tv_sec ||
      linked.st_birthtimespec.tv_nsec != held.st_birthtimespec.tv_nsec)
    fail("source-changed");
}

static void requireDonorEpoch(const Observation& observed,
                              const NamedPlacementDonorPart& retained, uid_t owner) {
  requireIdentity(observed.object, retained.object);
  if (observed.stat.st_uid != owner || observed.stat.st_gid != retained.gid ||
      (observed.stat.st_mode & 07777) != retained.mode ||
      signedTime(observed.stat.st_mtimespec) != retained.modifiedNs ||
      signedTime(observed.stat.st_ctimespec) != retained.changedNs)
    fail("source-changed");
}

static void guardNamedDonorEnvelope(const std::shared_ptr<Interval>& interval,
                                    const NamedPlacementDonor& donor) {
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
  checkedExternalCatalogAnchor(interval->policyLease);
  requireIdentity(guard(donor.envelope).object, guard(interval->namedSource->parent).object);
  requireIdentity(donor.root.object, guard(interval->namedSource).object);
  recheckExclusions(interval->anchor);
#else
  guardInterval(interval, donor.envelope);
#endif
}

template <typename RequireAttributes>
static void requireNamedPlacementDonor(
    const std::shared_ptr<Interval>& interval, const NamedPlacementDonor& donor,
    const std::vector<std::unique_ptr<Descriptor>>& descriptors, size_t length,
    RequireAttributes requireAttributes) {
  guardNamedDonorEnvelope(interval, donor);
  const auto root = inspectFd(descriptors.front()->fd, true, true);
  requireDonorEpoch(root, donor.root, interval->anchor->uid);
  requireDonorLocation(donor.envelope->descriptor.fd, "payload", root);
  for (size_t i = 0; i < donor.path.size(); ++i) {
    const auto& part = donor.path[i];
    const bool directory = i + 1 < donor.path.size();
    const int fd = descriptors[i + 1]->fd;
    const bool privateMode = part.mode == (directory ? 0700 : 0600);
    const auto observed = inspectFd(fd, privateMode, directory);
    requireDonorEpoch(observed, part, interval->anchor->uid);
    requireDonorLocation(descriptors[i]->fd, part.name, observed);
    if (observed.object.volume != root.object.volume ||
        observed.object.device != root.object.device)
      fail("source-changed");
    if (directory) {
      if (part.mode != 0700 && (part.mode != 0755 || observed.stat.st_flags ||
          !observed.acl.empty())) fail("unsupported-representation");
    } else {
      if ((part.mode != 0600 && part.mode != 0644) || observed.stat.st_flags ||
          observed.stat.st_nlink != 1 || !observed.acl.empty() ||
          checkedLength(observed.stat.st_size) != length)
        fail("unsupported-representation");
      requireAttributes(fd);
    }
  }
}

static std::vector<std::unique_ptr<Descriptor>> openNamedPlacementEndpoints(
    const std::shared_ptr<Interval>& interval, const NamedPlacementDonor& source,
    const std::shared_ptr<Handle>& target, const Identity& expected,
    [[maybe_unused]] size_t length, [[maybe_unused]] const std::string& digest,
    [[maybe_unused]] const PairedNamedPlacementAttributes* paired = nullptr) {
  guardNamedDonorEnvelope(interval, source);
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
  const auto& member = enrolledNamedLeaf(interval, target);
  std::vector<std::string> path;
  for (const auto& part : source.path) path.push_back(part.name);
  if (path != member.source || length != member.byteLength || digest != member.digest ||
      (paired != nullptr) != member.paired.has_value())
    fail("unsafe-ancestry");
  if (paired &&
      (paired->quarantine.byteLength != member.paired->quarantine.byteLength ||
       paired->quarantine.sha256 != member.paired->quarantine.sha256 ||
       paired->lastUse.byteLength != member.paired->lastUse.byteLength ||
       paired->lastUse.sha256 != member.paired->lastUse.sha256))
    fail("unsafe-ancestry");
#endif
  guardInterval(interval, target);
  requireIdentity(target->object, expected);
  const auto sources = source.envelope->parent;
  const auto nameSpace = sources ? sources->parent : nullptr;
  if (source.path.empty() || source.path.size() > 5 || source.envelope->writable ||
      !sources || sources->name != "native-sources" || !nameSpace ||
      nameSpace->name != "academic-os-control-publication" ||
      nameSpace->parent != interval->anchor->directory ||
      !target->writable || source.path.back().object == target->object ||
      !insideNamedPlacementStage(interval, target)) fail("unsafe-ancestry");
  std::vector<std::unique_ptr<Descriptor>> descriptors;
  auto openDonor = [&](int parent, const std::string& name, bool directory) {
    component(name);
    struct stat entry;
    syscallResult(fstatat(parent, name.c_str(), &entry, AT_SYMLINK_NOFOLLOW));
    if (directory ? !S_ISDIR(entry.st_mode) : (!S_ISREG(entry.st_mode) || entry.st_nlink != 1))
      fail("source-changed");
    const int flags = O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK;
    auto fd = std::make_unique<Descriptor>(
        openat(parent, name.c_str(), flags | (directory ? O_DIRECTORY : 0)));
    syscallResult(fd->fd);
    descriptors.push_back(std::move(fd));
  };
  openDonor(source.envelope->descriptor.fd, "payload", true);
  for (size_t i = 0; i < source.path.size(); ++i)
    openDonor(descriptors.back()->fd, source.path[i].name, i + 1 < source.path.size());
  return descriptors;
}

template <typename RequireDonor>
static void copyHeldNamedPlacementData(
    const std::shared_ptr<Interval>& interval, int donor,
    const std::shared_ptr<Handle>& target, size_t length, const std::string& digest,
    RequireDonor requireDonor, const char* writeCheckpoint = "after-named-placement-stream-write") {
  requireDonor();
  const auto targetBefore = observeNamedPlacementFile(target).first;
  const auto prefix = checkedLength(targetBefore.stat.st_size);
  if (prefix > length || namedPlacementHash(donor, length) != digest)
    fail("identity-changed");
  std::array<uint8_t, namedPlacementDataWindow> sourceBytes, existingBytes;
  for (size_t offset = 0; offset < prefix;) {
    const auto count = std::min(sourceBytes.size(), prefix - offset);
    readNamedBytes(donor, sourceBytes.data(), offset, count);
    readNamedBytes(target->descriptor.fd, existingBytes.data(), offset, count);
    if (!std::equal(sourceBytes.begin(), sourceBytes.begin() + count, existingBytes.begin()))
      fail("identity-changed");
    offset += count;
  }
  if (!sameSnapshot(targetBefore, observeNamedPlacementFile(target).first))
    fail("identity-changed");
  requireDonor();
  for (size_t offset = prefix; offset < length;) {
    const auto count = std::min(sourceBytes.size(), length - offset);
    readNamedBytes(donor, sourceBytes.data(), offset, count);
    for (size_t done = 0; done < count;) {
      guardInterval(interval, target);
      const auto written = pwrite(target->descriptor.fd, sourceBytes.data() + done,
                                  count - done, static_cast<off_t>(offset + done));
      if (written < 0 && errno == EINTR) continue;
      if (written <= 0) fail("io");
      done += static_cast<size_t>(written);
      checkpoint(writeCheckpoint);
    }
    offset += count;
  }
  requireDonor();
  requireNamedPlacementHash(target, length, digest);
  sync(interval, target);
}

void copyNamedPlacementData(const std::shared_ptr<Interval>& interval,
                            const NamedPlacementDonor& source,
                            const std::shared_ptr<Handle>& target,
                            const Identity& expected, size_t length,
                            const std::string& digest) {
  const auto descriptors = openNamedPlacementEndpoints(interval, source, target, expected, length, digest);
  copyHeldNamedPlacementData(interval, descriptors.back()->fd, target, length, digest, [&] {
    requireNamedPlacementDonor(interval, source, descriptors, length, [&](int fd) {
      if (namedPlacementProvenance(fd) != source.ambientProvenance)
        fail("unsupported-representation");
    });
  });
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
  interval->namedVerifiedLeaf = target->object;
  interval->namedVerifiedModified = source.path.back().modifiedNs;
#endif
}

void setNamedPlacementTime(const std::shared_ptr<Interval>& interval,
                          const std::shared_ptr<Handle>& file,
                          const Identity& expected, const struct timespec& modified) {
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
  fail("unsafe-ancestry");
#endif
  guardInterval(interval, file);
  requireIdentity(file->object, expected);
  if (!file->writable || !insideNamedPlacementStage(interval, file)) fail("unsafe-ancestry");
  const auto before = observeNamedPlacementFile(file).first;
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
  if (!(interval->namedVerifiedLeaf == file->object) ||
      interval->namedVerifiedModified != signedTime(modified))
    fail("identity-changed");
#endif
  if (before.stat.st_mtimespec.tv_sec == modified.tv_sec &&
      before.stat.st_mtimespec.tv_nsec == modified.tv_nsec) return;
  struct attrlist attributes {};
  attributes.bitmapcount = ATTR_BIT_MAP_COUNT;
  attributes.commonattr = ATTR_CMN_CRTIME | ATTR_CMN_MODTIME;
  struct timespec values[] = {before.stat.st_birthtimespec, modified};
  guardInterval(interval, file);
  syscallResult(fsetattrlist(file->descriptor.fd, &attributes, values, sizeof values, 0));
  const auto after = observeNamedPlacementFile(file).first;
  if (after.stat.st_mtimespec.tv_sec != modified.tv_sec ||
      after.stat.st_mtimespec.tv_nsec != modified.tv_nsec)
    fail("identity-changed");
}
constexpr char namedQuarantine[] = "com.apple.quarantine";
constexpr char namedLastUse[] = "com.apple.lastuseddate#PS";
constexpr char namedProvenance[] = "com.apple.provenance";
constexpr size_t maximumNamedAttribute = 4096;

struct PairedNamedAttributes {
  std::vector<uint8_t> quarantine;
  std::vector<uint8_t> lastUse;
  std::vector<uint8_t> provenance;
  bool operator!=(const PairedNamedAttributes& other) const {
    return quarantine != other.quarantine || lastUse != other.lastUse ||
      provenance != other.provenance;
  }
};

static PairedNamedAttributes readPairedNamedAttributes(int fd) {
  PairedNamedAttributes result;
  std::array<char, 256> names{};
  const auto count = flistxattr(fd, names.data(), names.size(), XATTR_SHOWCOMPRESSION);
  if (count < 0 || static_cast<size_t>(count) > names.size())
    fail("unsupported-representation");
  for (size_t start = 0; start < static_cast<size_t>(count);) {
    const auto end = std::find(names.begin() + start, names.begin() + count, '\0');
    if (end == names.begin() + count) fail("unsupported-representation");
    const std::string_view name(names.data() + start, end - (names.begin() + start));
    std::vector<uint8_t>* value;
    if (name == namedQuarantine) value = &result.quarantine;
    else if (name == namedLastUse) value = &result.lastUse;
    else if (name == namedProvenance) value = &result.provenance;
    else fail("unsupported-representation");
    if (!value->empty()) fail("unsupported-representation");
    const auto length = fgetxattr(fd, name.data(), nullptr, 0, 0, 0);
    if (length <= 0 || static_cast<size_t>(length) > maximumNamedAttribute)
      fail("unsupported-representation");
    value->resize(length);
    if (fgetxattr(fd, name.data(), value->data(), value->size(), 0, 0) != length)
      fail("identity-changed");
    start = end - names.begin() + 1;
  }
  return result;
}

static bool matchesPairedNamedValue(const std::vector<uint8_t>& value,
                                   const PairedNamedPlacementValue& expected) {
  if (value.size() != expected.byteLength) return false;
  std::array<unsigned char, CC_SHA256_DIGEST_LENGTH> digest;
  CC_SHA256(value.data(), static_cast<CC_LONG>(value.size()), digest.data());
  return namedPlacementHexDigest(digest) == expected.sha256;
}

static void requirePairedNamedBounds(const PairedNamedPlacementValue& quarantine,
                                     const PairedNamedPlacementValue& lastUse) {
  if (quarantine.byteLength == 0 || quarantine.byteLength > maximumNamedAttribute ||
      lastUse.byteLength != 16) fail("unsupported-representation");
}

std::pair<Observation, bool> observePairedNamedPlacementFile(
    const std::shared_ptr<Handle>& file, const Identity& expected, size_t length,
    const std::string& digest, const std::string& modifiedNs,
    const PairedNamedPlacementValue& quarantine, const PairedNamedPlacementValue& lastUse) {
  requirePairedNamedBounds(quarantine, lastUse);
  const auto before = guard(file);
  requireIdentity(before.object, expected);
  if (before.object.kind != "regular" || (before.stat.st_mode & 07777) != 0600 ||
      before.stat.st_nlink != 1 || before.stat.st_flags || !before.acl.empty() ||
      checkedLength(before.stat.st_size) != length ||
      signedTime(before.stat.st_mtimespec) != modifiedNs) fail("identity-changed");
  const auto fd = file->descriptor.fd;
  const auto attributes = readPairedNamedAttributes(fd);
  if (!matchesPairedNamedValue(attributes.quarantine, quarantine) ||
      !matchesPairedNamedValue(attributes.lastUse, lastUse) ||
      namedPlacementHash(fd, length) != digest) fail("identity-changed");
  const auto after = guard(file);
  if (!sameSnapshot(before, after) || before.stat.st_uid != after.stat.st_uid ||
      before.stat.st_gid != after.stat.st_gid || before.stat.st_mode != after.stat.st_mode ||
      before.stat.st_nlink != after.stat.st_nlink || before.stat.st_flags != after.stat.st_flags ||
      before.acl != after.acl) fail("identity-changed");
  return {after, !attributes.provenance.empty()};
}

static size_t writeStagedNamedPlacementPair(
    const std::shared_ptr<Interval>& interval, const NamedPlacementDonor& source,
    const std::shared_ptr<Handle>& target, const Identity& expected,
    size_t length, const std::string& digest, const std::string& modifiedNs, size_t targetGid,
    const PairedNamedPlacementValue& quarantine, const PairedNamedPlacementValue& lastUse,
    const struct timespec* stageBodyAndTime) {
  requirePairedNamedBounds(quarantine, lastUse);
  const PairedNamedPlacementAttributes pair{quarantine, lastUse};
  const auto descriptors = openNamedPlacementEndpoints(interval, source, target, expected,
                                                        length, digest, &pair);
  if ((!stageBodyAndTime && !insideNamedPlacementStage(interval, target, 1)) ||
      source.path.back().modifiedNs != modifiedNs) fail("unsafe-ancestry");
  guardInterval(interval, target->parent);
  const auto donor = [&] {
    PairedNamedAttributes attributes;
    requireNamedPlacementDonor(interval, source, descriptors, length, [&](int fd) {
      attributes = readPairedNamedAttributes(fd);
      if (!matchesPairedNamedValue(attributes.quarantine, quarantine) ||
          !matchesPairedNamedValue(attributes.lastUse, lastUse))
        fail("source-changed");
    });
    return attributes;
  };
  const auto sourceAttributes = donor();
  const auto requireDonor = [&] {
    if (donor() != sourceAttributes) fail("source-changed");
  };

  const int fd = target->descriptor.fd;
  const auto donorFd = descriptors.back()->fd;
  const auto observed = guard(target);
  if (observed.stat.st_gid != targetGid) fail("identity-changed");
  const auto initialAttributes = readPairedNamedAttributes(fd);
  if (stageBodyAndTime && initialAttributes.quarantine.empty() && initialAttributes.lastUse.empty()) {
    copyHeldNamedPlacementData(interval, donorFd, target, length, digest, requireDonor,
                               "after-paired-named-placement-stream-write");
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
    interval->namedVerifiedLeaf = target->object;
    interval->namedVerifiedModified = source.path.back().modifiedNs;
#endif
    setNamedPlacementTime(interval, target, expected, *stageBodyAndTime);
    sync(interval, target);
    sync(interval, target->parent);
  } else {
    if (namedPlacementHash(donorFd, length) != digest) fail("source-changed");
    requireDonor();
  }
  const auto stage = [&] {
    guardInterval(interval, target);
    const auto before = guard(target);
    if (before.object.kind != "regular" || (before.stat.st_mode & 07777) != 0600 ||
        before.stat.st_nlink != 1 || before.stat.st_gid != targetGid ||
        before.stat.st_flags || !before.acl.empty() ||
        checkedLength(before.stat.st_size) != length ||
        signedTime(before.stat.st_mtimespec) != modifiedNs ||
        namedPlacementHash(fd, length) != digest) fail("identity-changed");
    const auto attributes = readPairedNamedAttributes(fd);
    const auto after = guard(target);
    if (!sameSnapshot(before, after) || before.stat.st_gid != after.stat.st_gid ||
        before.stat.st_mode != after.stat.st_mode || before.acl != after.acl ||
        before.stat.st_flags != after.stat.st_flags ||
        before.stat.st_nlink != after.stat.st_nlink) fail("identity-changed");
    if ((!attributes.quarantine.empty() &&
         attributes.quarantine != sourceAttributes.quarantine) ||
        (!attributes.lastUse.empty() &&
         (attributes.quarantine.empty() || attributes.lastUse != sourceAttributes.lastUse)))
      fail("identity-changed");
    return attributes;
  };
  auto expectedAttributes = stage();
  const auto barrier = [&] {
    sync(interval, target);
    sync(interval, target->parent);
    if (stage() != expectedAttributes) fail("identity-changed");
    requireDonor();
  };
  size_t setters = 0;
  const auto create = [&](const char* name, const std::vector<uint8_t>& value,
                          std::vector<uint8_t>& expectedValue) {
    if (!expectedValue.empty()) return;
    if (stage() != expectedAttributes) fail("identity-changed");
    requireDonor();
    guardInterval(interval, target);
    syscallResult(fsetxattr(fd, name, value.data(), value.size(), 0, XATTR_CREATE));
    expectedValue = value;
    ++setters;
    barrier();
  };
  if (expectedAttributes.quarantine.empty()) {
    create(namedQuarantine, sourceAttributes.quarantine, expectedAttributes.quarantine);
    checkpoint(stageBodyAndTime ? "after-named-placement-quarantine" : "after-fixture-named-quarantine");
  }
  create(namedLastUse, sourceAttributes.lastUse, expectedAttributes.lastUse);
  if (setters == 0) barrier();
  return setters;
}

size_t stagePairedNamedPlacementFile(
    const std::shared_ptr<Interval>& interval, const NamedPlacementDonor& source,
    const std::shared_ptr<Handle>& target, const Identity& expected,
    size_t length, const std::string& digest, const struct timespec& modified,
    size_t targetGid, const PairedNamedPlacementValue& quarantine,
    const PairedNamedPlacementValue& lastUse) {
  return writeStagedNamedPlacementPair(interval, source, target, expected, length,
      digest, signedTime(modified), targetGid, quarantine, lastUse, &modified);
}

#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
size_t preserveFixtureNamedPlacementMetadata(
    const std::shared_ptr<Interval>& interval, const NamedPlacementDonor& source,
    const std::shared_ptr<Handle>& target, const Identity& expected,
    size_t length, const std::string& digest, const std::string& modifiedNs, size_t targetGid,
    const PairedNamedPlacementValue& quarantine, const PairedNamedPlacementValue& lastUse) {
  if (!interval || interval->anchor->path != AOS_PUBLICATION_FIXTURE_ANCHOR)
    fail("unsupported-host");
  if (length > 8 * 1024 * 1024) fail("unsupported-representation");
  return writeStagedNamedPlacementPair(interval, source, target, expected, length,
      digest, modifiedNs, targetGid, quarantine, lastUse, nullptr);
}
#endif
std::shared_ptr<LedgerReadSnapshot> startLedgerRead(const std::shared_ptr<Handle>& file) {
  auto initial = guard(file);
  if (file->object.kind != "regular") fail("unsafe-ancestry");
  auto result = std::make_shared<LedgerReadSnapshot>();
  result->file = file;
  for (auto current = file; current && current->parent; current = current->parent) result->linkage.emplace_back(current->parent->object, current->name);
  result->totalLength = checkedLength(initial.stat.st_size);
  result->initial = std::move(initial);
  return result;
}
Observation guardSnapshot(const std::shared_ptr<LedgerReadSnapshot>& snapshot, const std::shared_ptr<Handle>& file) {
  auto observed = guard(file);
  size_t index = 0;
  for (auto current = file; current && current->parent; current = current->parent) {
    if (index >= snapshot->linkage.size() || !(snapshot->linkage[index].first == current->parent->object) || snapshot->linkage[index].second != current->name) fail("identity-changed");
    index++;
  }
  if (index != snapshot->linkage.size() || !sameSnapshot(snapshot->initial, observed)) fail("identity-changed");
  return observed;
}
static std::vector<uint8_t> readLedgerRange(const std::shared_ptr<LedgerReadSnapshot>& snapshot, const std::shared_ptr<Handle>& file, size_t offset, size_t length) {
  guardSnapshot(snapshot, file);
  checkedEnd(offset, length);
  std::vector<uint8_t> bytes(length);
  checkpoint("before-read");
  if (length) {
    ssize_t count;
    do { count = pread(file->descriptor.fd, bytes.data(), length, static_cast<off_t>(offset)); } while (count < 0 && errno == EINTR);
    if (count < 0 || static_cast<size_t>(count) != length) fail("io");
  }
  checkpoint("after-read");
  guardSnapshot(snapshot, file);
  return bytes;
}
std::vector<uint8_t> readLedgerWindow(const std::shared_ptr<LedgerReadSnapshot>& snapshot, const std::shared_ptr<Handle>& file, size_t offset) {
  if (snapshot->file != file || snapshot->finished || offset != snapshot->nextOffset || offset > snapshot->totalLength) fail("unsafe-ancestry");
  size_t length = std::min(ledgerReadWindow, snapshot->totalLength - offset);
  auto bytes = readLedgerRange(snapshot, file, offset, length);
  snapshot->nextOffset = offset + length;
  snapshot->finished = snapshot->nextOffset == snapshot->totalLength;
  return bytes;
}
std::vector<uint8_t> readLedgerSlice(const std::shared_ptr<LedgerReadSnapshot>& snapshot, const std::shared_ptr<Handle>& file, size_t offset, size_t length) {
  if (snapshot->file != file || snapshot->finished || !length || length > maximumLedgerSlice ||
      offset > snapshot->totalLength || length > snapshot->totalLength - offset)
    fail("unsafe-ancestry");
  auto bytes = readLedgerRange(snapshot, file, offset, length);
  snapshot->finished = true;
  return bytes;
}
std::vector<uint8_t> readExact(const std::shared_ptr<Handle>& handle, size_t maximum, size_t length) {
  auto before = guard(handle);
  if (handle->object.kind != "regular" || maximum > maximumBytes || length > maximum || checkedLength(before.stat.st_size) != length) fail("identity-changed");
  std::vector<uint8_t> bytes(length);
  size_t offset = 0;
  while (offset < length) {
    checkpoint("before-read");
    ssize_t count = pread(handle->descriptor.fd, bytes.data() + offset, length - offset, offset);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) fail("io");
    offset += static_cast<size_t>(count);
  }
  checkpoint("after-read");
  auto after = guard(handle);
  if (!sameSnapshot(before, after)) fail("identity-changed");
  return bytes;
}
void writeExact(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& handle, const std::vector<uint8_t>& bytes, const Identity& expected, bool append, size_t expectedLength) {
  guardInterval(interval, handle);
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
  requireEnrolledPublicationWrite(interval, handle, bytes, append);
#elif defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
  if (!(handle->object == interval->policyLedger) || !append) fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
  if (interval->policyLease && handle->object == interval->policyLedger && !append) fail("unsafe-ancestry");
#endif
  requireIdentity(handle->object, expected);
  if (!handle->writable || handle->object.kind != "regular" || bytes.size() > maximumBytes) fail("unsafe-ancestry");
  auto before = guard(handle);
  size_t end = checkedEnd(append ? expectedLength : 0, bytes.size());
  if (append && checkedLength(before.stat.st_size) != expectedLength) fail("identity-changed");
  size_t offset = 0;
  while (offset < bytes.size()) {
    checkpoint("before-write");
    ssize_t count = pwrite(handle->descriptor.fd, bytes.data() + offset, bytes.size() - offset, static_cast<off_t>(checkedEnd(append ? expectedLength : 0, offset)));
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) fail("io");
    offset += static_cast<size_t>(count);
  }
  checkpoint("after-write");
  if (!append) {
    checkpoint("before-truncate");
    int result;
    do { result = ftruncate(handle->descriptor.fd, static_cast<off_t>(end)); } while (result < 0 && errno == EINTR);
    syscallResult(result);
    checkpoint("after-truncate");
  }
  auto after = guard(handle);
  if (checkedLength(after.stat.st_size) != end) fail("identity-changed");
}
void sync(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& handle) {
  guardOwnerTarget(interval, handle, true);
  checkpoint(handle->object.kind == "directory" ? "before-directory-sync" : "before-file-sync");
  int result;
  do { result = fsync(handle->descriptor.fd); } while (result < 0 && errno == EINTR);
  syscallResult(result);
  checkpoint(handle->object.kind == "directory" ? "after-directory-sync" : "after-file-sync");
  guard(handle);
}
void promote(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& sourceParent, const std::string& sourceName, const std::shared_ptr<Handle>& destinationParent, const std::string& destinationName, const Identity& expected, bool exclusive) {
  component(sourceName); component(destinationName);
  guardInterval(interval, sourceParent); guardInterval(interval, destinationParent);
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
  const bool directory = expected.kind == "directory";
  if (!exclusive ||
      catalogRelative(sourceParent, interval->policyNamespace) != std::vector<std::string>{"staging"} ||
      !(destinationParent->object == interval->namedCandidate->object) ||
      destinationName != interval->namedGroup->top ||
      !namedStagePath(interval, {"staging", sourceName}, directory))
    fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_GENESIS)
  if (!exclusive || expected.kind != "directory" ||
      catalogRelative(sourceParent, interval->policyNamespace) != std::vector<std::string>{"staging"} ||
      catalogRelative(destinationParent, interval->policyNamespace) != std::vector<std::string>{"candidates"} ||
      !catalogStageAttempt(sourceName) || destinationName != interval->genesisCandidate)
    fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
  requirePolicyChild(interval, sourceParent, sourceName, false);
  requirePolicyChild(interval, destinationParent, destinationName, false);
#endif
  rejectSidecarDirectory(sourceParent, sourceName); rejectSidecarDirectory(destinationParent, destinationName);
  auto source = openChild(sourceParent, sourceName, expected.kind == "directory", false);
  requireIdentity(source->object, expected);
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
  requireEnrolledPublicationPromotion(interval, source, destinationParent, destinationName, exclusive);
#endif
  auto linked = linkedHandlesAt(source);
  checkpoint("before-exclusive-promote");
  syscallResult(renameatx_np(sourceParent->descriptor.fd, sourceName.c_str(), destinationParent->descriptor.fd, destinationName.c_str(), exclusive ? RENAME_EXCL : 0));
  for (const auto& handle : linked) {
    handle->parent = destinationParent; handle->name = destinationName;
  }
  checkpoint("after-exclusive-promote");
  guard(source);
}
void replaceHead(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& parent, const std::string& temporaryName, const Identity& temporaryObject, const std::string& headName, const Identity* oldObject, const std::vector<uint8_t>& oldBytes) {
  component(temporaryName); component(headName);
  if (temporaryObject.kind != "regular" || temporaryName == headName) fail("unsafe-ancestry");
  guardInterval(interval, parent);
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
  requireEnrolledPublicationHead(interval, parent, temporaryName, headName, oldObject);
#elif defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
  fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
  if (interval->policyLease) fail("unsafe-ancestry");
#endif
  rejectSidecarDirectory(parent, temporaryName); rejectSidecarDirectory(parent, headName);
  auto temporary = openChild(parent, temporaryName, false, false);
  requireIdentity(temporary->object, temporaryObject);
  if (oldObject) {
    auto old = openChild(parent, headName, false, false);
    requireIdentity(old->object, *oldObject);
    if (readExact(old, maximumBytes, oldBytes.size()) != oldBytes) fail("identity-changed");
  } else {
    struct stat entry;
    if (fstatat(parent->descriptor.fd, headName.c_str(), &entry, AT_SYMLINK_NOFOLLOW) == 0) fail("exists");
    if (errno != ENOENT) syscallResult(-1);
  }
  auto linked = linkedHandlesAt(temporary);
  checkpoint("before-head-rename");
  syscallResult(renameatx_np(parent->descriptor.fd, temporaryName.c_str(), parent->descriptor.fd, headName.c_str(), oldObject ? 0 : RENAME_EXCL));
  for (const auto& handle : linked) {
    handle->parent = parent; handle->name = headName;
  }
  checkpoint("after-head-rename");
  guard(temporary);
}
void replaceSelector(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& parent, const std::string& temporaryName, const Identity& temporaryObject, const std::string& headName, const Identity* oldObject, const std::vector<uint8_t>& oldBytes, const std::string& historyName) {
  component(temporaryName); component(headName); component(historyName);
  if (temporaryName == headName || historyName == headName || historyName == temporaryName || temporaryObject.kind != "regular") fail("unsafe-ancestry");
  guardInterval(interval, parent);
#if defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION)
  fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
  if (interval->policyLease &&
      (!(parent->object == interval->policyNamespace) || oldObject ||
       (headName != "host-deployment.json" && headName != "native-source-policy.json") ||
       std::string_view(temporaryName).compare(0, 9, "selector-") != 0))
    fail("unsafe-ancestry");
#endif
  rejectSidecarDirectory(parent, temporaryName); rejectSidecarDirectory(parent, headName); rejectSidecarDirectory(parent, historyName);
  struct stat selected;
  bool exists = fstatat(parent->descriptor.fd, headName.c_str(), &selected, AT_SYMLINK_NOFOLLOW) == 0;
  if (!exists && errno != ENOENT) syscallResult(-1);
  bool replay = false;
  if (exists) {
    auto current = openChild(parent, headName, false, false);
    replay = current->object == temporaryObject;
    if (!replay && (!oldObject || !(current->object == *oldObject) || readExact(current, maximumBytes, oldBytes.size()) != oldBytes)) fail("identity-changed");
  } else if (oldObject) fail("identity-changed");
  if (!replay) {
    auto temporary = openChild(parent, temporaryName, false, false);
    requireIdentity(temporary->object, temporaryObject);
    std::vector<std::shared_ptr<Handle>> oldHandles;
    if (oldObject) {
      auto old = openChild(parent, headName, false, false);
      oldHandles = linkedHandlesAt(old);
      struct stat archived;
      if (fstatat(parent->descriptor.fd, historyName.c_str(), &archived, AT_SYMLINK_NOFOLLOW) == 0) fail("exists");
      if (errno != ENOENT) syscallResult(-1);
    }
    auto newHandles = linkedHandlesAt(temporary);
    guardInterval(interval, parent);
    checkpoint("before-policy-selector-swap");
    syscallResult(renameatx_np(parent->descriptor.fd, temporaryName.c_str(), parent->descriptor.fd, headName.c_str(), oldObject ? RENAME_SWAP : RENAME_EXCL));
    for (const auto& handle : newHandles) { handle->parent = parent; handle->name = headName; }
    for (const auto& handle : oldHandles) { handle->parent = parent; handle->name = temporaryName; }
    checkpoint("after-policy-selector-swap");
  }
  if (oldObject) {
    struct stat archived;
    if (fstatat(parent->descriptor.fd, historyName.c_str(), &archived, AT_SYMLINK_NOFOLLOW) == 0) {
      auto old = openChild(parent, historyName, false, false);
      requireIdentity(old->object, *oldObject);
      if (readExact(old, maximumBytes, oldBytes.size()) != oldBytes) fail("identity-changed");
      struct stat residue;
      if (fstatat(parent->descriptor.fd, temporaryName.c_str(), &residue, AT_SYMLINK_NOFOLLOW) == 0) fail("identity-changed");
      if (errno != ENOENT) syscallResult(-1);
    } else {
      if (errno != ENOENT) syscallResult(-1);
      auto old = openChild(parent, temporaryName, false, false);
      requireIdentity(old->object, *oldObject);
      if (readExact(old, maximumBytes, oldBytes.size()) != oldBytes) fail("identity-changed");
      auto oldHandles = linkedHandlesAt(old);
      guardInterval(interval, parent);
      checkpoint("before-policy-selector-archive");
      syscallResult(renameatx_np(parent->descriptor.fd, temporaryName.c_str(), parent->descriptor.fd, historyName.c_str(), RENAME_EXCL));
      for (const auto& handle : oldHandles) { handle->parent = parent; handle->name = historyName; }
      checkpoint("after-policy-selector-archive");
    }
  }
  auto current = openChild(parent, headName, false, false);
  requireIdentity(current->object, temporaryObject);
}
void closeHandle(const std::shared_ptr<Handle>& handle) {
  if (handle->descriptor.fd < 0) return;
  int fd = handle->descriptor.fd;
  handle->descriptor.fd = -1;
  handle->parent.reset();
  syscallResult(::close(fd));
}
}
