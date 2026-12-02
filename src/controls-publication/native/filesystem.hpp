#pragma once
#include <sys/stat.h>
#include <array>
#include <cstdint>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
#include <functional>
#endif

namespace publication {
struct Failure : std::runtime_error {
  std::string code;
  explicit Failure(std::string code) : std::runtime_error(code), code(std::move(code)) {}
};
void checkpoint(const char* edge);
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
extern thread_local std::function<void(const char*)> checkpointHook;
#endif
[[noreturn]] void fail(const char* code);
void syscallResult(int result);
struct Descriptor {
  int fd = -1;
  explicit Descriptor(int fd = -1) : fd(fd) {}
  ~Descriptor();
  Descriptor(const Descriptor&) = delete;
  Descriptor& operator=(const Descriptor&) = delete;
};
struct Identity {
  std::string kind, volume, device, inode, birth;
  bool operator==(const Identity& other) const;
};
struct Observation {
  Identity object;
  struct stat stat;
  std::vector<uint8_t> acl;
};
struct Handle {
  Descriptor descriptor;
  Identity object;
  std::shared_ptr<Handle> parent;
  std::string name;
  bool privateEntry = true;
  bool writable = false;
  explicit Handle(int fd) : descriptor(fd) {}
};
struct PathSnapshot {
  std::string path, signature, resolved, privateEnclosure;
  bool optional = false;
  bool absent = false;
  std::vector<Identity> ancestry;
  std::vector<Observation> observations;
  std::vector<std::string> names;
};
struct DeploymentFile { PathSnapshot path; std::vector<uint8_t> bytes; };
struct Exclusions {
  std::vector<PathSnapshot> paths;
  std::string cloudChildren;
  size_t traversalDescriptors = 0;
};
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN
class ExternalCatalogLock;
#endif
struct Anchor {
  std::shared_ptr<Handle> directory;
  std::string path, home, syncHome, accountUuid, hostUuid;
  uid_t uid;
  std::shared_ptr<Exclusions> exclusions;
  std::vector<PathSnapshot> policyRoots;
  std::vector<DeploymentFile> deploymentFiles;
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN
  std::weak_ptr<ExternalCatalogLock> acquisitionLease;
#endif
};
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE) || defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION)
class ExternalCatalogLock;
#endif
struct PairedNamedPlacementValue {
  size_t byteLength;
  std::string sha256;
};
struct PairedNamedPlacementAttributes {
  PairedNamedPlacementValue quarantine, lastUse;
};
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
struct EnrolledPublication;
#endif
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
struct EnrolledNamedMember {
  std::vector<std::string> destination, source;
  size_t byteLength;
  std::string digest;
  std::optional<PairedNamedPlacementAttributes> paired;
};
struct EnrolledNamedGroup {
  std::string requestId, top;
  std::vector<EnrolledNamedMember> members;
};
#endif
struct Interval {
  std::shared_ptr<Anchor> anchor;
  bool active = true;
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE) || defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION)
  std::shared_ptr<ExternalCatalogLock> policyLease;
  Identity policyLedger, policyNamespace;
#endif
#ifdef AOS_PUBLICATION_CATALOG_GENESIS
  std::string genesisCandidate;
#endif
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
  std::shared_ptr<EnrolledPublication> publication;
#endif
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
  const EnrolledNamedGroup* namedGroup = nullptr;
  std::shared_ptr<Handle> namedCandidate, namedSource;
  std::string namedAttempt;
  Identity namedVerifiedLeaf;
  std::string namedVerifiedModified;
#endif
};
struct LedgerReadSnapshot {
  std::shared_ptr<Handle> file;
  Observation initial;
  std::vector<std::pair<Identity, std::string>> linkage;
  size_t totalLength;
  size_t nextOffset = 0;
  bool finished = false;
  void* environment = nullptr;
};
constexpr size_t maximumBytes = 64 * 1024 * 1024;
constexpr size_t ledgerReadWindow = 64 * 1024;
constexpr size_t maximumLedgerSlice = 256 * 1024;
uint64_t maximumFileOffset();
size_t checkedLength(off_t length);
size_t checkedEnd(size_t offset, size_t length);
std::shared_ptr<LedgerReadSnapshot> startLedgerRead(const std::shared_ptr<Handle>& file);
std::vector<uint8_t> readLedgerWindow(const std::shared_ptr<LedgerReadSnapshot>& snapshot, const std::shared_ptr<Handle>& file, size_t offset);
std::vector<uint8_t> readLedgerSlice(const std::shared_ptr<LedgerReadSnapshot>& snapshot, const std::shared_ptr<Handle>& file, size_t offset, size_t length);
std::string base64(const void* bytes, size_t length);
void requireAccount();
void component(const std::string& value);
Identity physicalIdentityFd(int fd);
Observation inspectFd(int fd, bool privateEntry, bool directory);
Observation guard(const std::shared_ptr<Handle>& handle);
inline constexpr size_t maximumNamedPlacementChildren = 1024;
void requireNamedPlacementChildren(
    const std::shared_ptr<Handle>& parent,
    const std::vector<std::pair<std::string, Identity>>& children);
inline constexpr size_t maximumExactDirectoryMembers = 34;
void requireExactDirectoryMembers(const std::shared_ptr<Handle>& parent,
                                  const std::vector<std::shared_ptr<Handle>>& members);
std::pair<Observation, bool> observeNamedPlacementFile(const std::shared_ptr<Handle>& file);
void requireNamedPlacementHash(const std::shared_ptr<Handle>& file, size_t length,
                               const std::string& expected);
struct NamedPlacementDonorPart {
  std::string name;
  Identity object;
  size_t mode, gid;
  std::string modifiedNs, changedNs;
};
struct NamedPlacementDonor {
  std::shared_ptr<Handle> envelope;
  NamedPlacementDonorPart root;
  std::vector<NamedPlacementDonorPart> path;
  bool ambientProvenance;
};
void copyNamedPlacementData(const std::shared_ptr<Interval>& interval,
                            const NamedPlacementDonor& source,
                            const std::shared_ptr<Handle>& target,
                            const Identity& expected, size_t length,
                            const std::string& digest);
void setNamedPlacementTime(const std::shared_ptr<Interval>& interval,
                           const std::shared_ptr<Handle>& file,
                           const Identity& expected, const struct timespec& modified);
std::pair<Observation, bool> observePairedNamedPlacementFile(
    const std::shared_ptr<Handle>& file, const Identity& expected, size_t length,
    const std::string& digest, const std::string& modifiedNs,
    const PairedNamedPlacementValue& quarantine,
    const PairedNamedPlacementValue& lastUse);
size_t stagePairedNamedPlacementFile(
    const std::shared_ptr<Interval>& interval, const NamedPlacementDonor& source,
    const std::shared_ptr<Handle>& target, const Identity& expected,
    size_t length, const std::string& digest, const struct timespec& modified,
    size_t targetGid, const PairedNamedPlacementValue& quarantine,
    const PairedNamedPlacementValue& lastUse);
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
size_t preserveFixtureNamedPlacementMetadata(
    const std::shared_ptr<Interval>& interval, const NamedPlacementDonor& source,
    const std::shared_ptr<Handle>& target, const Identity& expected,
    size_t length, const std::string& digest, const std::string& modifiedNs, size_t targetGid,
    const PairedNamedPlacementValue& quarantine,
    const PairedNamedPlacementValue& lastUse);
#endif
std::shared_ptr<Anchor> realAccount();
std::shared_ptr<Handle> privateDirectory(const std::string& path);
std::shared_ptr<Anchor> resolveAnchor();
std::shared_ptr<Handle> openChild(const std::shared_ptr<Handle>& parent, const std::string& name, bool directory, bool writable);
std::shared_ptr<Handle> createChild(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& parent, const std::string& name, bool directory);
void guardInterval(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& handle);
enum class AcquisitionHeadroom { available, descriptors, space };
AcquisitionHeadroom acquisitionHeadroom(const std::shared_ptr<Anchor>& owner,
                                        const std::shared_ptr<Handle>& destination,
                                        const std::shared_ptr<Handle>& ledger,
                                        size_t additionalDescriptors,
                                        uint64_t destinationBytes, uint64_t ledgerBytes);
void requireIdentity(const Identity& actual, const Identity& expected);
std::vector<uint8_t> readExact(const std::shared_ptr<Handle>& handle, size_t maximum, size_t length);
void writeExact(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& handle, const std::vector<uint8_t>& bytes, const Identity& expected, bool append, size_t expectedLength);
void sync(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& handle);
void replaceHead(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& parent, const std::string& temporaryName, const Identity& temporaryObject, const std::string& headName, const Identity* oldObject, const std::vector<uint8_t>& oldBytes);
void replaceSelector(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& parent, const std::string& temporaryName, const Identity& temporaryObject, const std::string& headName, const Identity* oldObject, const std::vector<uint8_t>& oldBytes, const std::string& historyName);
void promote(const std::shared_ptr<Interval>& interval, const std::shared_ptr<Handle>& sourceParent, const std::string& sourceName, const std::shared_ptr<Handle>& destinationParent, const std::string& destinationName, const Identity& expected, bool exclusive);
void closeHandle(const std::shared_ptr<Handle>& handle);
std::shared_ptr<Exclusions> observeExclusions(const std::shared_ptr<Anchor>& anchor, const std::vector<std::string>& required);
void requireNonoverlap(const std::shared_ptr<Anchor>& anchor, const std::shared_ptr<Handle>& nameSpace, const std::shared_ptr<Exclusions>& exclusions);
std::string journalSidecarName(const std::string& anchorPath);
void recheckExclusions(const std::shared_ptr<Anchor>& anchor);
DeploymentFile readDeploymentFile(const std::shared_ptr<Anchor>& anchor, const std::string& path, bool retain = true);
std::vector<std::pair<PathSnapshot, PathSnapshot>> observePolicySlots(const std::shared_ptr<Anchor>& anchor, const std::vector<std::pair<std::string, std::string>>& slots);
int openPolicySource(const std::shared_ptr<Anchor>& anchor, size_t index);
}
