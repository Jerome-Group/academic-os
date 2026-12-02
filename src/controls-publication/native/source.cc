#include "source.hpp"
#include <sys/attr.h>
#include <sys/mount.h>
#include <fcntl.h>
#include <unistd.h>
#include <uuid/uuid.h>
#include <algorithm>
#include <array>
#include <cstring>
#include <set>

namespace publication {
namespace {
thread_local std::vector<std::weak_ptr<Scan>> scans;
thread_local std::vector<std::weak_ptr<SourceRead>> sources;
constexpr size_t window = 1048576, descriptorBudget = 64u * 1024u * 1024u;
std::string quoted(const std::string& x) { return "\"" + x + "\""; }
std::string encoded(const void* data, size_t n) { return quoted(base64(data, n)); }
std::string metadata(size_t n, const std::string& hash) { return "{\"byteLength\":\"" + std::to_string(n) + "\",\"sha256\":\"" + hash + "\"}"; }
void append64(std::vector<uint8_t>& out, uint64_t n, size_t width) { for (size_t i = width; i; --i) out.push_back(static_cast<uint8_t>(n >> ((i - 1) * 8))); }
void pushFrame(Scan& s, uint8_t tag, const std::vector<uint8_t>& body) {
  if (body.size() > window || s.frames == UINT64_MAX || s.totalBytes > 2147483648u - 13 - body.size()) fail("capacity-exhausted");
  std::vector<uint8_t> frame; frame.reserve(13 + body.size());
  frame.push_back(tag); append64(frame, body.size(), 4); append64(frame, s.frames++, 8); frame.insert(frame.end(), body.begin(), body.end());
  if (tag != 10) CC_SHA256_Update(&s.hash, frame.data(), static_cast<CC_LONG>(frame.size()));
  CC_SHA256_Update(&s.totalHash, frame.data(), static_cast<CC_LONG>(frame.size()));
  s.totalBytes += frame.size(); s.pending = std::move(frame);
}
void pushJson(Scan& s, uint8_t tag, const std::string& json) { pushFrame(s, tag, std::vector<uint8_t>(json.begin(), json.end())); }
std::string hexDigest(CC_SHA256_CTX hash) { unsigned char value[32]; CC_SHA256_Final(value, &hash); const char* hex = "0123456789abcdef"; std::string out; for (auto byte : value) { out += hex[byte >> 4]; out += hex[byte & 15]; } return out; }
void requireSupported(const struct stat& s) {
  if (s.st_uid != getuid() || (s.st_mode & 07000) || (s.st_flags & ~(UF_HIDDEN | UF_NODUMP | UF_TRACKED)) || s.st_size < 0 || static_cast<uint64_t>(s.st_size) > maximumFileOffset()) fail("unsupported-representation");
  int count = getgroups(0, nullptr); syscallResult(count); std::vector<gid_t> groups(static_cast<size_t>(count));
  if (count) syscallResult(getgroups(count, groups.data()));
  if (s.st_gid != getegid() && std::find(groups.begin(), groups.end(), s.st_gid) == groups.end()) fail("unsupported-representation");
  if (S_ISLNK(s.st_mode) && s.st_nlink != 1) fail("unsupported-representation");
}
void scanGuard(const std::shared_ptr<Scan>& s) {
  if (s->closed || !s->cursor) fail("expired");
  if (s->source) guardSource(s->source);
  else if (s->payload) guardPayload(s->payload);
  else if (s->admittedEnvelope) {
    guard(s->admittedEnvelope); struct stat st, linked;
    syscallResult(fstat(s->admittedRoot.fd, &st)); syscallResult(fstatat(s->admittedEnvelope->descriptor.fd, "payload", &linked, AT_SYMLINK_NOFOLLOW));
    requireIdentity(payloadIdentity(s->admittedRoot.fd, st), s->admittedExpected);
    if (st.st_dev != linked.st_dev || st.st_ino != linked.st_ino || signedTime(st.st_birthtimespec) != signedTime(linked.st_birthtimespec)) fail("identity-changed");
  }
  else fail("expired");
}
std::shared_ptr<Scan> begin(int fd, const std::string& volume) {
  auto s = std::make_shared<Scan>(); s->cursor = aos_scan_cursor_open(fd, descriptorBudget);
  if (!s->cursor) fail(errno == ENOMEM ? "capacity-exhausted" : "io");
  s->volume = volume; CC_SHA256_Init(&s->hash); CC_SHA256_Init(&s->totalHash); return s;
}
std::string identityJson(const Scan& s) {
  const auto& st = s.entry;
  std::string kind = S_ISDIR(st.st_mode) ? "directory" : S_ISLNK(st.st_mode) ? "symlink" : "regular";
  return "{\"birthtimeNs\":" + quoted(signedTime(st.st_birthtimespec)) + ",\"device\":" + quoted(std::to_string(st.st_dev)) + ",\"inode\":" + quoted(std::to_string(st.st_ino)) + ",\"kind\":" + quoted(kind) + ",\"volumeUuid\":" + quoted(s.volume) + "}";
}
void fragment(Scan& s, const void* bytes, size_t n) {
  std::vector<uint8_t> body; body.reserve(30 + s.valueName.size() + n);
  append64(body, s.ordinal, 8); append64(body, s.attributeOrdinal, 4); append64(body, s.fragmentOffset, 8); append64(body, s.fragmentLength, 8); append64(body, s.valueName.size(), 2);
  body.insert(body.end(), s.valueName.begin(), s.valueName.end());
  if (n) body.insert(body.end(), static_cast<const uint8_t*>(bytes), static_cast<const uint8_t*>(bytes) + n);
  s.fragmentOffset += n; s.metadataBytes += n;
  pushFrame(s, s.valueKind == AOS_SCAN_ACL ? 2 : 3, body);
}
void next(Scan& s) {
  if (!s.started) {
    s.started = true; s.pending = {'A','O','N','R','0','0','0','1'}; s.totalBytes = 8;
    CC_SHA256_Update(&s.hash, s.pending.data(), 8); CC_SHA256_Update(&s.totalHash, s.pending.data(), 8); return;
  }
  while (s.pending.empty() && !s.sealed) {
    AosCursorEvent e;
    int result = aos_scan_cursor_next(s.cursor, &e);
    if (result < 0) fail(errno == ENOMEM || errno == EOVERFLOW ? "capacity-exhausted" : errno == ESTALE ? "source-changed" : errno == ENOTSUP ? "unsupported-representation" : "io");
    if (e.kind == AOS_CURSOR_COMPLETE) {
      auto seal = "{\"entryCount\":\"" + std::to_string(s.ordinal) + "\",\"frameCount\":\"" + std::to_string(s.frames) + "\",\"metadataBytes\":\"" + std::to_string(s.metadataBytes) + "\",\"precedingSha256\":\"" + hexDigest(s.hash) + "\",\"schema\":\"native-frame-seal/1\"}";
      pushJson(s, 10, seal); s.sealed = true; break;
    }
    if (e.kind == AOS_CURSOR_ENTRY) {
      s.entry = e.entry.before; requireSupported(s.entry);
      s.path.assign(reinterpret_cast<const char*>(e.entry.path.data), e.entry.path.length);
      s.dataHash = digestBytes(nullptr, 0);
      if (e.entry.data_sha256) { const char* h = "0123456789abcdef"; s.dataHash.clear(); for (size_t i = 0; i < 32; ++i) { s.dataHash += h[e.entry.data_sha256[i] >> 4]; s.dataHash += h[e.entry.data_sha256[i] & 15]; } }
      s.link.clear(); s.attributes.clear(); s.acl.clear(); s.attributeOrdinal = 0;
      if (s.source) {
        const size_t pathBytes = ((s.path.size() + 16) / 16) * 16 + 32 + 112;
        size_t capacity = s.source->entries.capacity();
        if (s.source->entries.size() == capacity) {
          const size_t next = capacity ? capacity * 2 : 8;
          if (next > AOS_SCAN_MAX_ENTRIES || next * sizeof(SourceEntry) + 32 > descriptorBudget - s.source->allocation) fail("capacity-exhausted");
          s.source->entries.reserve(next); capacity = s.source->entries.capacity();
        }
        if (pathBytes > descriptorBudget - (1024 + capacity * sizeof(SourceEntry) + 32 + s.source->pathAllocation)) fail("capacity-exhausted");
        s.source->pathAllocation += pathBytes;
        s.source->allocation = 1024 + capacity * sizeof(SourceEntry) + 32 + s.source->pathAllocation;
        size_t parent = SIZE_MAX;
        if (!s.path.empty()) {
          auto slash = s.path.rfind('/'); auto parentPath = slash == std::string::npos ? "" : s.path.substr(0,slash);
          auto found = std::find_if(s.parents.rbegin(),s.parents.rend(),[&](const auto& value){return value.first == parentPath;});
          if (found == s.parents.rend()) fail("source-changed"); parent = found->second;
        }
        s.source->entries.push_back({s.path, s.entry, parent, s.dataHash});
      }
    } else if (e.kind == AOS_CURSOR_VALUE) {
      s.valueKind = e.value_kind; s.fragmentLength = e.byte_length; s.fragmentOffset = 0;
      s.valueName.assign(e.name.length ? reinterpret_cast<const char*>(e.name.data) : "", e.name.length);
      const char* h = "0123456789abcdef"; std::string hash; for (auto b : e.sha256) { hash += h[b >> 4]; hash += h[b & 15]; }
      if (e.value_kind == AOS_SCAN_ACL) { s.attributeOrdinal = 0; s.acl = metadata(e.byte_length, hash); }
      else if (e.value_kind == AOS_SCAN_XATTR) { if (!s.attributes.empty()) s.attributes += ","; s.attributes += "{\"rawNameBase64\":" + encoded(e.name.data, e.name.length) + ",\"value\":" + metadata(e.byte_length, hash) + "}"; }
      if (e.value_kind != AOS_SCAN_LINK && e.byte_length == 0) fragment(s, nullptr, 0);
    } else if (e.kind == AOS_CURSOR_BYTES) {
      if (s.valueKind == AOS_SCAN_LINK) s.link.append(reinterpret_cast<const char*>(e.bytes.data), e.bytes.length);
      else fragment(s, e.bytes.data, e.bytes.length);
    } else if (e.kind == AOS_CURSOR_VALUE_END) {
      if (s.valueKind == AOS_SCAN_XATTR) ++s.attributeOrdinal;
      if (s.attributes.size() + s.acl.size() > window) fail("capacity-exhausted");
    } else if (e.kind == AOS_CURSOR_ENTRY_END) {
      size_t slash = s.path.rfind('/'); std::string parent = slash == std::string::npos ? "" : s.path.substr(0, slash), name = slash == std::string::npos ? s.path : s.path.substr(slash + 1);
      std::string parentOrdinal = "null";
      if (!s.path.empty()) {
        while (!s.parents.empty() && s.parents.back().first != parent) s.parents.pop_back();
        if (s.parents.empty()) fail("source-changed");
        parentOrdinal = std::to_string(s.parents.back().second);
      }
      if (S_ISDIR(s.entry.st_mode)) s.parents.emplace_back(s.path, s.ordinal);
      std::string row = "{\"acl\":" + s.acl + ",\"aclEncoding\":\"darwin-acl-copy-ext/1\",\"atimeNs\":" + quoted(signedTime(s.entry.st_atimespec)) + ",\"attributes\":[" + s.attributes + "],\"ctimeNs\":" + quoted(signedTime(s.entry.st_ctimespec)) + ",\"data\":" + metadata(S_ISREG(s.entry.st_mode) ? static_cast<size_t>(s.entry.st_size) : 0, s.dataHash) + ",\"flags\":" + std::to_string(s.entry.st_flags) + ",\"gid\":" + quoted(std::to_string(s.entry.st_gid)) + ",\"linkCount\":" + quoted(std::to_string(s.entry.st_nlink)) + ",\"mode\":" + std::to_string(s.entry.st_mode & 0777) + ",\"mtimeNs\":" + quoted(signedTime(s.entry.st_mtimespec)) + ",\"object\":" + identityJson(s) + ",\"ordinal\":" + std::to_string(s.ordinal) + ",\"parentOrdinal\":" + parentOrdinal + ",\"rawLinkTargetBase64\":" + encoded(s.link.data(), s.link.size()) + ",\"rawNameBase64\":" + (s.path.empty() ? "null" : encoded(name.data(), name.size())) + ",\"uid\":" + quoted(std::to_string(s.entry.st_uid)) + "}";
      pushJson(s, 1, row); ++s.ordinal;
    }
  }
}
}
std::string signedTime(const struct timespec& t) {
  if (t.tv_nsec < 0 || t.tv_nsec >= 1000000000) fail("unsupported-representation");
  __int128 n = static_cast<__int128>(t.tv_sec) * 1000000000 + t.tv_nsec;
  bool negative = n < 0; if (negative) n = -n;
  std::string value; do { value += static_cast<char>('0' + n % 10); n /= 10; } while (n);
  if (negative) value += '-'; std::reverse(value.begin(), value.end()); return value;
}
std::string digestBytes(const void* data, size_t n) {
  if (n > UINT32_MAX) fail("capacity-exhausted");
  unsigned char hash[32]; CC_SHA256(data, static_cast<CC_LONG>(n), hash);
  const char* h = "0123456789abcdef"; std::string result; for (auto b : hash) { result += h[b >> 4]; result += h[b & 15]; } return result;
}
Identity payloadIdentity(int fd, const struct stat& st) {
  struct statfs fs; syscallResult(fstatfs(fd, &fs)); if (!(fs.f_flags & MNT_LOCAL)) fail("unsupported-representation");
  struct attrlist attributes = {}; attributes.bitmapcount = ATTR_BIT_MAP_COUNT; attributes.volattr = ATTR_VOL_INFO | ATTR_VOL_UUID;
  struct { uint32_t length; uuid_t uuid; } result = {}; syscallResult(fgetattrlist(fd, &attributes, &result, sizeof result, 0));
  if (result.length != sizeof result || uuid_is_null(result.uuid)) fail("unsupported-representation");
  char uuid[37]; uuid_unparse_lower(result.uuid, uuid);
  if (!(S_ISDIR(st.st_mode) || S_ISREG(st.st_mode) || S_ISLNK(st.st_mode))) fail("unsupported-representation");
  return {S_ISDIR(st.st_mode) ? "directory" : S_ISLNK(st.st_mode) ? "symlink" : "regular", uuid, std::to_string(st.st_dev), std::to_string(st.st_ino), signedTime(st.st_birthtimespec)};
}
void guardSource(const std::shared_ptr<SourceRead>& source) {
  if (!source->active || source->descriptor.fd < 0) fail("expired");
  Descriptor fresh(openPolicySource(source->anchor, source->policyIndex));
  struct stat st; syscallResult(fstat(source->descriptor.fd, &st));
  requireIdentity(payloadIdentity(source->descriptor.fd, st), source->root);
  struct stat current; syscallResult(fstat(fresh.fd, &current));
  if (!aos_scan_stat_equal(&current, &st)) fail("source-changed");
}
std::shared_ptr<SourceRead> bindSource(const std::shared_ptr<Anchor>& anchor, size_t index) {
  auto source = std::make_shared<SourceRead>(openPolicySource(anchor, index)); source->anchor = anchor; source->policyIndex = index;
  struct stat st; syscallResult(fstat(source->descriptor.fd, &st)); source->root = payloadIdentity(source->descriptor.fd, st); sources.push_back(source); return source;
}
std::shared_ptr<Scan> beginSourceScan(const std::shared_ptr<SourceRead>& source) {
  guardSource(source); source->entries.clear(); source->pathAllocation = 0; source->allocation = 1024 + source->entries.capacity() * sizeof(SourceEntry) + 32;
  auto scan = begin(source->descriptor.fd, source->root.volume); scan->source = source; scans.push_back(scan); return scan;
}
std::shared_ptr<Scan> beginPayloadScan(const std::shared_ptr<Payload>& payload) {
  guardPayload(payload); auto scan = begin(payload->descriptor.fd, payload->object.volume); scan->payload = payload; scans.push_back(scan); return scan;
}
std::shared_ptr<Scan> beginAdmittedScan(const std::shared_ptr<Handle>& envelope, const Identity& expected) {
  guard(envelope); int fd = openat(envelope->descriptor.fd, "payload", O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC); syscallResult(fd); Descriptor temporary(fd);
  struct stat st; syscallResult(fstat(fd, &st)); requireIdentity(payloadIdentity(fd, st), expected);
  auto scan = begin(fd, expected.volume); scan->admittedEnvelope = envelope; scan->admittedExpected = expected; scan->admittedRoot.fd = dup(fd); syscallResult(scan->admittedRoot.fd); scans.push_back(scan); return scan;
}
std::vector<uint8_t> scanWindow(const std::shared_ptr<Scan>& scan, size_t maximum) {
  if (maximum != window) fail("capacity-exhausted"); scanGuard(scan);
  std::vector<uint8_t> out; out.reserve(maximum);
  while (out.size() < maximum) {
    if (scan->pending.empty()) { if (scan->sealed) break; next(*scan); }
    size_t n = std::min(maximum - out.size(), scan->pending.size());
    out.insert(out.end(), scan->pending.begin(), scan->pending.begin() + n);
    scan->pending.erase(scan->pending.begin(), scan->pending.begin() + n);
  }
  scanGuard(scan); return out;
}
std::shared_ptr<Descriptor> openSourceEntry(const std::shared_ptr<SourceRead>& source, size_t ordinal) {
  guardSource(source); if (ordinal >= source->entries.size()) fail("source-changed");
  std::array<size_t, AOS_SCAN_MAX_DEPTH + 1> ancestry; size_t count = 0, current = ordinal;
  for (;;) {
    if (count == ancestry.size() || current >= source->entries.size()) fail("source-changed");
    ancestry[count++] = current; auto parent = source->entries[current].parent;
    if (parent == SIZE_MAX) { if (current != 0) fail("source-changed"); break; }
    if (parent >= current) fail("source-changed"); current = parent;
  }
  auto fd = std::make_shared<Descriptor>(dup(source->descriptor.fd)); syscallResult(fd->fd);
  for (size_t index = count; index; --index) {
    const auto& entry = source->entries[ancestry[index-1]];
    if (ancestry[index-1] != 0) {
      auto slash = entry.path.rfind('/'); auto name = slash == std::string::npos ? entry.path : entry.path.substr(slash+1); component(name);
      int child = openat(fd->fd,name.c_str(),O_RDONLY|O_CLOEXEC|O_NONBLOCK|(S_ISLNK(entry.observed.st_mode)?O_SYMLINK:O_NOFOLLOW)|(S_ISDIR(entry.observed.st_mode)?O_DIRECTORY:0));
      syscallResult(child); fd = std::make_shared<Descriptor>(child);
    }
    struct stat actual; syscallResult(fstat(fd->fd,&actual));
    if (!aos_scan_stat_equal(&actual,&entry.observed)) fail("source-changed");
  }
  return fd;
}
void closeScan(const std::shared_ptr<Scan>& scan) {
  if (scan->closed) return;
  scan->closed = true;
  aos_scan_cursor_close(scan->cursor);
  scan->cursor = nullptr;
  if (scan->admittedRoot.fd >= 0) {
    const int fd = scan->admittedRoot.fd;
    scan->admittedRoot.fd = -1;
    syscallResult(::close(fd));
  }
}
Scan::~Scan() { if (cursor) aos_scan_cursor_close(cursor); }
void expireReadOwner(const std::shared_ptr<Anchor>& anchor) {
  bool failed = false;
  for (const auto& weak : scans) if (auto scan = weak.lock()) {
    bool owned = (scan->source && scan->source->anchor == anchor) || (scan->payload && scan->payload->interval->anchor == anchor);
    for (auto handle = scan->admittedEnvelope; handle; handle = handle->parent) if (handle == anchor->directory) owned = true;
    if (owned) { try { closeScan(scan); } catch (...) { failed = true; } }
  }
  for (const auto& weak : sources) if (auto source = weak.lock()) if (source->anchor == anchor) { try { closeSource(source); } catch (...) { failed = true; } }
  scans.erase(std::remove_if(scans.begin(),scans.end(),[](const auto& x){return x.expired();}),scans.end());
  sources.erase(std::remove_if(sources.begin(),sources.end(),[](const auto& x){return x.expired();}),sources.end());
  if (failed) fail("io");
}
void closeSource(const std::shared_ptr<SourceRead>& source) { source->active = false; if (source->descriptor.fd >= 0) { int fd = source->descriptor.fd; source->descriptor.fd = -1; syscallResult(::close(fd)); } }
}
