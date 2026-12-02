#include "source.hpp"
#include <sys/attr.h>
#include <sys/acl.h>
#include <sys/xattr.h>
#include <copyfile.h>
#include <fcntl.h>
#include <unistd.h>
#include <algorithm>
#include <array>
#include <set>
#include <functional>
#include <cstring>

namespace publication {
namespace {
thread_local std::vector<std::weak_ptr<Payload>> payloads;
bool samePhysical(const Identity& a, const Identity& b) { return a.kind == b.kind && a.volume == b.volume && a.device == b.device && a.inode == b.inode; }
void intervalGuard(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& envelope) {
  if (!interval || !interval->active) fail("expired");
  guardInterval(interval, envelope);
}
int parentFd(const std::shared_ptr<Payload>& p) {
  return p->parent ? p->parent->descriptor.fd : p->envelope->descriptor.fd;
}
std::vector<std::string> attributeNames(int fd) {
  ssize_t n = flistxattr(fd, nullptr, 0, XATTR_SHOWCOMPRESSION);
  if (n < 0 || n > 1048576) fail("unsupported-representation");
  std::vector<char> bytes(static_cast<size_t>(n));
  if (flistxattr(fd, bytes.data(), bytes.size(), XATTR_SHOWCOMPRESSION) != n) fail("source-changed");
  std::vector<std::string> names;
  for (size_t offset = 0; offset < bytes.size();) {
    size_t length = strnlen(bytes.data() + offset, bytes.size() - offset);
    if (!length || length == bytes.size() - offset || length > XATTR_MAXNAMELEN) fail("unsupported-representation");
    if (names.size() == 65536) fail("capacity-exhausted");
    names.emplace_back(bytes.data() + offset, length); offset += length + 1;
  }
  std::sort(names.begin(), names.end()); return names;
}
std::vector<uint8_t> attribute(int fd, const std::string& name) {
  ssize_t n = fgetxattr(fd, name.c_str(), nullptr, 0, 0, XATTR_SHOWCOMPRESSION);
  if (n < 0 || n > 33554432) fail("unsupported-representation");
  std::vector<uint8_t> value(static_cast<size_t>(n));
  if (fgetxattr(fd, name.c_str(), value.data(), value.size(), 0, XATTR_SHOWCOMPRESSION) != n) fail("source-changed"); return value;
}
using OwnedAcl = std::unique_ptr<std::remove_pointer_t<acl_t>, decltype(&acl_free)>;

OwnedAcl readAcl(int fd) {
  errno = 0;
  auto acl = acl_get_fd_np(fd, ACL_TYPE_EXTENDED);
  if (!acl && errno != ENOENT) fail("unsupported-representation");
  return OwnedAcl(acl, acl_free);
}
std::vector<uint8_t> aclBytes(acl_t acl) {
  if (!acl) return {};
  const ssize_t length = acl_size(acl);
  if (length < 0 || length > 1048576) fail("capacity-exhausted");
  std::vector<uint8_t> bytes(static_cast<size_t>(length));
  if (acl_copy_ext(bytes.data(), acl, length) != length) fail("unsupported-representation");
  return bytes;
}
void restoreExactAcl(int fd, acl_t desired, const std::vector<uint8_t>& expected) {
  if (aclBytes(readAcl(fd).get()) == expected) return;
  if (desired) {
    syscallResult(acl_set_fd_np(fd, desired, ACL_TYPE_EXTENDED));
  } else {
    std::unique_ptr<std::remove_pointer_t<filesec_t>, decltype(&filesec_free)>
      security(filesec_init(), filesec_free);
    if (!security) fail("io");
    syscallResult(filesec_set_property(security.get(), FILESEC_ACL, _FILESEC_REMOVE_ACL));
    syscallResult(fchmodx_np(fd, security.get()));
  }
  if (aclBytes(readAcl(fd).get()) != expected) fail("identity-changed");
}
constexpr char provenanceAttribute[] = "com.apple.provenance";
enum class MetadataDigestScope { allAttributes, requiredAttributes };

std::string metadataDigest(int fd, MetadataDigestScope scope = MetadataDigestScope::allAttributes) {
  struct stat st; syscallResult(fstat(fd, &st));
  std::string value = std::to_string(st.st_uid) + ":" + std::to_string(st.st_gid) + ":" + std::to_string(st.st_mode) + ":" + std::to_string(st.st_flags) + ":" + signedTime(st.st_mtimespec) + ":" + signedTime(st.st_birthtimespec);
  const auto bytes = aclBytes(readAcl(fd).get());
  value += ":" + digestBytes(bytes.data(), bytes.size());
  for (const auto& name : attributeNames(fd)) {
    if (scope == MetadataDigestScope::requiredAttributes && name == provenanceAttribute) continue;
    auto bytes = attribute(fd, name);
    value += ":" + base64(name.data(), name.size()) + ":" + std::to_string(bytes.size()) + ":" + digestBytes(bytes.data(), bytes.size());
    if (value.size() > 1048576) fail("capacity-exhausted");
  }
  return digestBytes(value.data(), value.size());
}
void syncObject(int fd) { syscallResult(fsync(fd)); if (fcntl(fd, F_FULLFSYNC) < 0 && errno != EINVAL && errno != ENOTSUP) syscallResult(-1); }
void closeDescriptor(Descriptor& descriptor) { if (descriptor.fd >= 0) { int fd = descriptor.fd; descriptor.fd = -1; syscallResult(::close(fd)); } }

void requireReplayValue(const MetadataReplayAttribute& attribute,
                        const std::vector<uint8_t>& actual,
                        const std::shared_ptr<Payload>& payload) {
  if (actual.size() != attribute.length) fail("source-changed");
  std::array<uint8_t, 65536> window;
  CC_SHA256_CTX hash;
  CC_SHA256_Init(&hash);
  size_t position = 0;
  for (const auto& slice : attribute.slices) {
    const auto& file = slice.file;
    if (file->writable || !file->parent || !file->parent->parent ||
        file->parent->name != "evidence" ||
        !(file->parent->parent->object == payload->envelope->object) ||
        file->name.rfind("source-before-chunk-", 0) != 0)
      fail("unsafe-ancestry");
    guardInterval(payload->interval, file);
    const auto initial = guard(file).stat;
    if (initial.st_size <= 0 || initial.st_size > 1048576 ||
        slice.offset > static_cast<size_t>(initial.st_size) ||
        slice.length > static_cast<size_t>(initial.st_size) - slice.offset ||
        slice.length > actual.size() - position)
      fail("unsupported-representation");
    for (size_t read = 0; read < slice.length;) {
      const auto length = std::min(window.size(), slice.length - read);
      ssize_t count;
      do {
        count = pread(file->descriptor.fd, window.data(), length,
                      static_cast<off_t>(slice.offset + read));
      } while (count < 0 && errno == EINTR);
      if (count <= 0 || static_cast<size_t>(count) > length) fail("io");
      const auto n = static_cast<size_t>(count);
      if (!std::equal(window.begin(), window.begin() + n, actual.begin() + position))
        fail("source-changed");
      CC_SHA256_Update(&hash, window.data(), static_cast<CC_LONG>(n));
      read += n;
      position += n;
    }
    const auto observed = guard(file).stat;
    if (observed.st_size != initial.st_size ||
        signedTime(observed.st_ctimespec) != signedTime(initial.st_ctimespec) ||
        signedTime(observed.st_mtimespec) != signedTime(initial.st_mtimespec))
      fail("identity-changed");
  }
  unsigned char raw[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256_Final(raw, &hash);
  const char* hex = "0123456789abcdef";
  std::string observed;
  for (auto value : raw) { observed += hex[value >> 4]; observed += hex[value & 15]; }
  if (position != actual.size() || observed != attribute.sha256) fail("source-changed");
}
}
enum class PayloadAccess { observe, copyData, restoreMetadata };

static void checkPayload(const std::shared_ptr<Payload>& payload, PayloadAccess access) {
  if (!payload) fail("identity-changed");
  const bool endpoint = access == PayloadAccess::restoreMetadata;
  const auto& interval = payload->interval;
  const auto& envelope = payload->envelope;
  intervalGuard(interval, envelope);
  std::set<const Payload*> visited;
  auto p = payload;
  for (size_t depth = 0; p; ++depth) {
    if (depth > 256 || !visited.insert(p.get()).second || !p->active || p->descriptor.fd < 0) fail("identity-changed");
    if (p->interval != interval || p->envelope != envelope ||
        p->scope != payload->scope || (p->epoch && !(endpoint && p == payload))) fail("identity-changed");
    struct stat st, linked; syscallResult(fstat(p->descriptor.fd, &st));
    syscallResult(fstatat(parentFd(p), p->name.c_str(), &linked, AT_SYMLINK_NOFOLLOW));
    auto observed = payloadIdentity(p->descriptor.fd, st);
    if (p->epoch && endpoint) { if (!samePhysical(observed, p->object)) fail("identity-changed"); }
    else requireIdentity(observed, p->object);
    if (st.st_dev != linked.st_dev || st.st_ino != linked.st_ino || signedTime(st.st_birthtimespec) != signedTime(linked.st_birthtimespec) || (st.st_mode & S_IFMT) != (linked.st_mode & S_IFMT)) fail("identity-changed");
    if (p == payload && access != PayloadAccess::observe && !S_ISDIR(st.st_mode) &&
        (st.st_nlink != 1 || linked.st_nlink != 1)) fail("identity-changed");
    if (p->parent && p->parent->object.kind != "directory") fail("identity-changed");
    p = p->parent;
  }
  intervalGuard(interval, envelope);
}
void guardPayload(const std::shared_ptr<Payload>& payload) {
  checkPayload(payload, PayloadAccess::observe);
}
static void guardPayloadParent(const std::shared_ptr<Payload>& parent,
                               const std::shared_ptr<Interval>& interval,
                               const std::shared_ptr<Handle>& envelope,
                               const std::string& scope) {
  if (!parent || parent->interval != interval || parent->envelope != envelope ||
      parent->scope != scope || parent->object.kind != "directory") fail("identity-changed");
  guardPayload(parent);
}
std::shared_ptr<Payload> createPayload(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& envelope, const std::shared_ptr<Payload>& parent, const std::string& name, const std::string& kind, const std::string& target, const std::string& scope) {
  component(name); intervalGuard(interval, envelope);
  if (scope.size() != 64 || (kind != "directory" && kind != "regular" && kind != "symlink")) fail("unsafe-ancestry");
  if (parent) guardPayloadParent(parent, interval, envelope, scope);
  int parentfd = parent ? parent->descriptor.fd : envelope->descriptor.fd;
  if (!parent && (name != "payload" || kind != "directory")) fail("unsafe-ancestry");
  struct stat existing; if (fstatat(parentfd, name.c_str(), &existing, AT_SYMLINK_NOFOLLOW) == 0) fail("exists"); if (errno != ENOENT) syscallResult(-1);
  checkpoint("before-payload-create"); intervalGuard(interval, envelope); if (parent) guardPayloadParent(parent, interval, envelope, scope);
  int fd;
  if (kind == "directory") { syscallResult(mkdirat(parentfd, name.c_str(), 0700)); fd = openat(parentfd, name.c_str(), O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC); }
  else if (kind == "symlink") {
    if (target.empty() || target.front() == '/' || target.size() > 16384 || target.find('\0') != std::string::npos) fail("unsupported-representation");
    syscallResult(symlinkat(target.c_str(), parentfd, name.c_str())); fd = openat(parentfd, name.c_str(), O_RDONLY | O_SYMLINK | O_CLOEXEC);
  } else fd = openat(parentfd, name.c_str(), O_RDWR | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK, 0600);
  syscallResult(fd);
  auto result = std::make_shared<Payload>(fd); result->interval = interval; result->envelope = envelope; result->parent = parent; result->name = name; result->scope = scope;
  struct stat st; syscallResult(fstat(fd, &st)); result->object = payloadIdentity(fd, st); payloads.push_back(result);
  checkpoint("after-payload-create"); guardPayload(result); return result;
}
std::shared_ptr<Payload> openPayload(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& envelope, const std::shared_ptr<Payload>& parent, const std::string& name, const Identity& expected, const std::string& scope, bool writable) {
  component(name); intervalGuard(interval, envelope);
  if (scope.size() != 64 || (!parent && (name != "payload" || expected.kind != "directory"))) fail("unsafe-ancestry");
  if (parent) guardPayloadParent(parent, interval, envelope, scope);
  if (writable && expected.kind != "regular") fail("unsafe-ancestry");
  int flags = (writable ? O_RDWR : O_RDONLY) | O_CLOEXEC | O_NONBLOCK | (expected.kind == "symlink" ? O_SYMLINK : O_NOFOLLOW) | (expected.kind == "directory" ? O_DIRECTORY : 0);
  int fd = openat(parent ? parent->descriptor.fd : envelope->descriptor.fd, name.c_str(), flags); syscallResult(fd);
  auto p = std::make_shared<Payload>(fd); p->interval = interval; p->envelope = envelope; p->parent = parent; p->name = name; p->scope = scope; p->object = expected;
  guardPayload(p); payloads.push_back(p); return p;
}
void copyPayloadData(const std::shared_ptr<SourceRead>& source, size_t ordinal, const std::shared_ptr<Payload>& payload, size_t length, const std::string& expected) {
  if (payload->object.kind != "regular" || length > maximumFileOffset()) fail("unsupported-representation");
  guardPayload(payload); auto input = openSourceEntry(source, ordinal);
  if (static_cast<uint64_t>(source->entries[ordinal].observed.st_size) != length) fail("source-changed");
  CC_SHA256_CTX hash; CC_SHA256_Init(&hash); std::array<uint8_t, 65536> bytes;
  checkpoint("before-payload-data-reset");
  checkPayload(payload, PayloadAccess::copyData);
  syscallResult(ftruncate(payload->descriptor.fd, 0));
  for (size_t offset = 0; offset < length;) {
    size_t count = std::min(bytes.size(), length - offset); checkedEnd(offset, count);
    checkpoint("before-payload-data-read"); guardPayload(payload); auto checkedSource = openSourceEntry(source,ordinal); (void)checkedSource;
    ssize_t n = pread(input->fd, bytes.data(), count, static_cast<off_t>(offset));
    if (n < 0 && errno == EINTR) continue; if (n <= 0 || static_cast<size_t>(n) > count) fail("io");
    CC_SHA256_Update(&hash, bytes.data(), static_cast<CC_LONG>(n));
    for (size_t written = 0; written < static_cast<size_t>(n);) {
      checkpoint("before-payload-data-write");
      checkedEnd(offset + written, static_cast<size_t>(n) - written);
      checkPayload(payload, PayloadAccess::copyData);
      ssize_t m = pwrite(payload->descriptor.fd, bytes.data() + written, static_cast<size_t>(n) - written, static_cast<off_t>(offset + written));
      if (m < 0 && errno == EINTR) continue; if (m <= 0) fail("io"); written += static_cast<size_t>(m);
      checkpoint("after-payload-data-write");
    }
    offset += static_cast<size_t>(n);
  }
  unsigned char digest[32]; CC_SHA256_Final(digest, &hash); const char* hex = "0123456789abcdef"; std::string actual; for (auto b : digest) { actual += hex[b >> 4]; actual += hex[b & 15]; }
  if (actual != expected) fail("source-changed");
  auto checked = openSourceEntry(source, ordinal); (void)checked;
  CC_SHA256_Init(&hash);
  for (size_t offset = 0; offset < length;) {
    guardPayload(payload); ssize_t n = pread(payload->descriptor.fd, bytes.data(), std::min(bytes.size(), length - offset), static_cast<off_t>(offset));
    if (n < 0 && errno == EINTR) continue; if (n <= 0) fail("io"); CC_SHA256_Update(&hash, bytes.data(), static_cast<CC_LONG>(n)); offset += static_cast<size_t>(n);
  }
  CC_SHA256_Final(digest, &hash); actual.clear(); for (auto b : digest) { actual += hex[b >> 4]; actual += hex[b & 15]; }
  if (actual != expected) fail("identity-changed");
  checkpoint("before-payload-data-barrier"); guardPayload(payload); syncObject(payload->descriptor.fd); checkpoint("after-payload-data-barrier");
}
void createPayloadAlias(const std::shared_ptr<Payload>& leader, const std::shared_ptr<Payload>& parent, const std::string& name) {
  component(name); guardPayload(leader);
  if (leader->object.kind != "regular") fail("identity-changed");
  guardPayloadParent(parent, leader->interval, leader->envelope, leader->scope);
  checkpoint("before-payload-alias"); guardPayload(leader);
  guardPayloadParent(parent, leader->interval, leader->envelope, leader->scope);
  syscallResult(linkat(parentFd(leader), leader->name.c_str(), parent->descriptor.fd, name.c_str(), 0));
  checkpoint("after-payload-alias");
  struct stat linked; syscallResult(fstatat(parent->descriptor.fd, name.c_str(), &linked, AT_SYMLINK_NOFOLLOW));
  if (std::to_string(linked.st_dev) != leader->object.device || std::to_string(linked.st_ino) != leader->object.inode || signedTime(linked.st_birthtimespec) != leader->object.birth) fail("identity-changed");
}
std::vector<PayloadSetter> restorePayloadMetadata(const std::shared_ptr<SourceRead>& source, size_t ordinal, const std::shared_ptr<Payload>& payload, const Identity& before, const Identity& after, const SealedMetadataReplay& replay) {
  guardPayload(payload);
  checkPayload(payload, PayloadAccess::restoreMetadata);
  if ((!(payload->object == before) && !(payload->object == after)) || !samePhysical(before, after)) fail("identity-changed");
  auto input = openSourceEntry(source, ordinal); const auto& wanted = source->entries[ordinal].observed;
  if (signedTime(wanted.st_birthtimespec) != after.birth) fail("source-changed");
  const auto names = attributeNames(input->fd);
  struct stat observed;
  syscallResult(fstat(input->fd, &observed));
  if (replay.attemptId != payload->scope ||
      !(replay.object == payloadIdentity(input->fd, observed)) ||
      replay.attributes.size() != names.size()) fail("identity-changed");
  for (size_t i = 0; i < names.size(); ++i) {
    if (replay.attributes[i].name != names[i]) fail("source-changed");
    requireReplayValue(replay.attributes[i], attribute(input->fd, names[i]), payload);
  }
  if (payload->object.kind == "regular") {
    struct stat actual; syscallResult(fstat(payload->descriptor.fd,&actual));
    if (actual.st_size != wanted.st_size) fail("transition-endpoint-unverified");
    CC_SHA256_CTX hash; CC_SHA256_Init(&hash); std::array<uint8_t,65536> buffer;
    for (size_t offset=0;offset<static_cast<size_t>(wanted.st_size);) {
      guardPayload(payload); size_t length=std::min(buffer.size(),static_cast<size_t>(wanted.st_size)-offset); checkedEnd(offset,length);
      ssize_t n=pread(payload->descriptor.fd,buffer.data(),length,static_cast<off_t>(offset));
      if(n<0&&errno==EINTR)continue;if(n<=0)fail("io");CC_SHA256_Update(&hash,buffer.data(),static_cast<CC_LONG>(n));offset+=static_cast<size_t>(n);
    }
    unsigned char bytes[32];CC_SHA256_Final(bytes,&hash);const char* h="0123456789abcdef";std::string observed;
    for(auto b:bytes){observed+=h[b>>4];observed+=h[b&15];}
    if(observed != source->entries[ordinal].dataHash)fail("transition-endpoint-unverified");
  }
  if (payload->object == after) {
    const auto sourceMetadata = metadataDigest(input->fd);
    const auto outputMetadata = metadataDigest(payload->descriptor.fd);
    if (sourceMetadata == outputMetadata ||
        metadataDigest(input->fd, MetadataDigestScope::requiredAttributes) ==
          metadataDigest(payload->descriptor.fd, MetadataDigestScope::requiredAttributes)) {
      checkpoint("before-payload-metadata-recovery-barrier");
      auto checked = openSourceEntry(source, ordinal); (void)checked;
      checkPayload(payload, PayloadAccess::restoreMetadata);
      syncObject(payload->descriptor.fd);
      guardPayload(payload);
      if (metadataDigest(payload->descriptor.fd) != outputMetadata) fail("identity-changed");
      checkpoint("after-payload-metadata-recovery-barrier");
      return {{"recovered-object-sync", 0, 0, after, outputMetadata}};
    }
    if (!(payload->object == before)) fail("transition-endpoint-unverified");
  }
  payload->epoch = true; std::vector<PayloadSetter> observations;
  auto step = [&](const char* edge, const char* operation, const std::function<int()>& setter, bool provenance = false) {
    checkpoint(edge); auto checkedSource = openSourceEntry(source,ordinal); (void)checkedSource;
    checkPayload(payload, PayloadAccess::restoreMetadata); errno = 0;
    int rc = setter(), error = rc < 0 ? errno : 0;
    if (rc < 0 && !provenance) { errno = error; syscallResult(rc); }
    struct stat st; syscallResult(fstat(payload->descriptor.fd, &st)); auto current = payloadIdentity(payload->descriptor.fd, st);
    if (!samePhysical(current, before)) fail("identity-changed");
    observations.push_back({operation, rc, error, current, metadataDigest(payload->descriptor.fd)});
    checkpoint("after-payload-metadata-setter");
  };
  step("before-payload-metadata-copy", "metadata-copy", [&] {
    auto sourceAcl = readAcl(input->fd);
    auto expectedAcl = aclBytes(sourceAcl.get());
    if (expectedAcl.size() != replay.aclLength ||
        digestBytes(expectedAcl.data(), expectedAcl.size()) != replay.aclSha256)
      fail("source-changed");
    const int fd = payload->descriptor.fd;
    syscallResult(fcopyfile(input->fd, fd, nullptr, COPYFILE_METADATA & ~COPYFILE_ACL));
    checkPayload(payload, PayloadAccess::restoreMetadata);
    restoreExactAcl(fd, sourceAcl.get(), expectedAcl);
    return 0;
  });
  auto existing = attributeNames(payload->descriptor.fd);
  if (std::count_if(existing.begin(), existing.end(), [&](const auto& name) {
        return !std::binary_search(names.begin(), names.end(), name);
      }) > 5) fail("capacity-exhausted");
  for (const auto& name : existing) if (!std::binary_search(names.begin(), names.end(), name)) {
    const bool provenance = name == provenanceAttribute;
    step("before-payload-xattr-remove", provenance ? "provenance-remove" : "raw-xattr-remove", [&] { return fremovexattr(payload->descriptor.fd, name.c_str(), 0); }, provenance);
  }
  for (size_t i = 0; i < names.size(); ++i) {
    const auto& name = names[i];
    const auto& expected = replay.attributes[i];
    step("before-payload-xattr-set", name == provenanceAttribute ? "provenance-set" : "raw-xattr-set", [&] {
      int result, error;
      {
        const auto value = attribute(input->fd, name);
        requireReplayValue(expected, value, payload);
        result = fsetxattr(payload->descriptor.fd, name.c_str(), value.data(), value.size(), 0, 0);
        error = errno;
      }
      errno = error;
      return result;
    }, name == provenanceAttribute);
    if (name != provenanceAttribute)
      requireReplayValue(expected, attribute(payload->descriptor.fd, name), payload);
  }
  step("before-payload-chown", "chown", [&] { return fchown(payload->descriptor.fd, wanted.st_uid, wanted.st_gid); });
  step("before-payload-chmod", "chmod", [&] { return fchmod(payload->descriptor.fd, wanted.st_mode & 0777); });
  step("before-payload-futimens", "futimens", [&] { struct timespec times[2] = {wanted.st_atimespec, wanted.st_mtimespec}; return futimens(payload->descriptor.fd, times); });
  step("before-payload-birthtime", "birthtime", [&] { struct attrlist attrs = {}; attrs.bitmapcount = ATTR_BIT_MAP_COUNT; attrs.commonattr = ATTR_CMN_CRTIME; auto time = wanted.st_birthtimespec; return fsetattrlist(payload->descriptor.fd, &attrs, &time, sizeof time, 0); });
  step("before-payload-flags", "flags", [&] { return fchflags(payload->descriptor.fd, wanted.st_flags); });
  step("before-payload-metadata-barrier", "object-sync", [&] { syncObject(payload->descriptor.fd); return 0; });
  struct stat st; syscallResult(fstat(payload->descriptor.fd, &st)); requireIdentity(payloadIdentity(payload->descriptor.fd, st), after);
  if (st.st_uid != wanted.st_uid || st.st_gid != wanted.st_gid || (st.st_mode & 07777) != (wanted.st_mode & 07777) || st.st_flags != wanted.st_flags || signedTime(st.st_mtimespec) != signedTime(wanted.st_mtimespec)) fail("identity-changed");
  auto checked = openSourceEntry(source, ordinal); (void)checked;
  payload->object = after; payload->epoch = false; guardPayload(payload); return observations;
}
void payloadBarrier(const std::shared_ptr<Payload>& payload, bool parent) {
  guardPayload(payload); checkpoint(parent ? "before-payload-parent-barrier" : "before-payload-object-barrier"); guardPayload(payload); syncObject(parent ? parentFd(payload) : payload->descriptor.fd); checkpoint(parent ? "after-payload-parent-barrier" : "after-payload-object-barrier");
}
void closePayload(const std::shared_ptr<Payload>& p) { p->active = false; closeDescriptor(p->descriptor); }
void expireSources(const std::shared_ptr<Interval>& interval) {
  bool failed = false;
  for (const auto& weak : payloads) if (auto p = weak.lock()) if (p->interval == interval) { try { closePayload(p); } catch (...) { failed = true; } }
  payloads.erase(std::remove_if(payloads.begin(), payloads.end(), [](const auto& p) { return p.expired(); }), payloads.end());
  if (failed) fail("io");
}
}
