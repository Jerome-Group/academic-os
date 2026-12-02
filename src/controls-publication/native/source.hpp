#pragma once
#include "filesystem.hpp"
#include "../../migration/native-inventory/native/scan-core.h"
#include <CommonCrypto/CommonDigest.h>
#include <map>

namespace publication {
struct SourceEntry { std::string path; struct stat observed; size_t parent; std::string dataHash; };
struct SourceRead {
  Descriptor descriptor;
  std::shared_ptr<Anchor> anchor;
  size_t policyIndex;
  Identity root;
  std::vector<SourceEntry> entries;
  size_t allocation = 1024, pathAllocation = 0;
  bool active = true;
  explicit SourceRead(int fd) : descriptor(fd) {}
};
struct Payload {
  Descriptor descriptor;
  std::shared_ptr<Handle> envelope;
  std::shared_ptr<Payload> parent;
  std::shared_ptr<Interval> interval;
  std::string name, scope;
  Identity object;
  bool epoch = false;
  bool active = true;
  explicit Payload(int fd) : descriptor(fd) {}
};
struct Scan {
  AosScanCursor* cursor = nullptr;
  std::shared_ptr<SourceRead> source;
  std::shared_ptr<Payload> payload;
  std::shared_ptr<Handle> admittedEnvelope;
  Descriptor admittedRoot;
  Identity admittedExpected;
  CC_SHA256_CTX hash, totalHash;
  size_t ordinal = 0, frames = 0, metadataBytes = 0, totalBytes = 0;
  size_t fragmentOffset = 0, fragmentLength = 0, attributeOrdinal = 0;
  AosScanValueKind valueKind = AOS_SCAN_ACL;
  std::string volume, path, link, attributes, acl, valueName;
  std::vector<std::pair<std::string, size_t>> parents;
  struct stat entry;
  std::string dataHash;
  std::vector<uint8_t> pending;
  bool started = false, sealed = false, closed = false;
  ~Scan();
};
Identity payloadIdentity(int fd, const struct stat& st);
std::string signedTime(const struct timespec& t);
std::string digestBytes(const void* data, size_t size);
void guardSource(const std::shared_ptr<SourceRead>& source);
void guardPayload(const std::shared_ptr<Payload>& payload);
std::shared_ptr<SourceRead> bindSource(const std::shared_ptr<Anchor>& anchor, size_t policyIndex);
std::shared_ptr<Scan> beginSourceScan(const std::shared_ptr<SourceRead>& source);
std::shared_ptr<Scan> beginPayloadScan(const std::shared_ptr<Payload>& payload);
std::shared_ptr<Scan> beginAdmittedScan(const std::shared_ptr<Handle>& envelope, const Identity& expected);
std::vector<uint8_t> scanWindow(const std::shared_ptr<Scan>& scan, size_t maximum);
void closeScan(const std::shared_ptr<Scan>& scan);
std::shared_ptr<Descriptor> openSourceEntry(const std::shared_ptr<SourceRead>& source, size_t ordinal);
std::shared_ptr<Payload> createPayload(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& envelope, const std::shared_ptr<Payload>& parent, const std::string& name, const std::string& kind, const std::string& target, const std::string& scope);
std::shared_ptr<Payload> openPayload(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& envelope, const std::shared_ptr<Payload>& parent, const std::string& name, const Identity& expected, const std::string& scope, bool writable);
void copyPayloadData(const std::shared_ptr<SourceRead>& source, size_t ordinal, const std::shared_ptr<Payload>& payload, size_t length, const std::string& hash);
void createPayloadAlias(const std::shared_ptr<Payload>& leader, const std::shared_ptr<Payload>& parent, const std::string& name);
struct PayloadSetter { std::string operation; int returnCode, nativeErrno; Identity object; std::string readbackDigest; };
struct MetadataReplaySlice {
  std::shared_ptr<Handle> file;
  size_t offset, length;
};
struct MetadataReplayAttribute {
  std::string name, sha256;
  size_t length;
  std::vector<MetadataReplaySlice> slices;
};
struct SealedMetadataReplay {
  std::string attemptId;
  Identity object;
  size_t aclLength;
  std::string aclSha256;
  std::vector<MetadataReplayAttribute> attributes;
};
std::vector<PayloadSetter> restorePayloadMetadata(const std::shared_ptr<SourceRead>& source, size_t ordinal, const std::shared_ptr<Payload>& payload, const Identity& before, const Identity& after, const SealedMetadataReplay& replay);
void payloadBarrier(const std::shared_ptr<Payload>& payload, bool parent);
void closeSource(const std::shared_ptr<SourceRead>& source);
void expireReadOwner(const std::shared_ptr<Anchor>& anchor);
void closePayload(const std::shared_ptr<Payload>& payload);
void expireSources(const std::shared_ptr<Interval>& interval);
}
