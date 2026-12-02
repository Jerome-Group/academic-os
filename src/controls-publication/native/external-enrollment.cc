#include "external-enrollment.hpp"

#ifdef AOS_PUBLICATION_CATALOG_PROBE
#include <dirent.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <sys/mount.h>
#include <unistd.h>
#include <algorithm>
#include <string_view>

namespace publication {
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN) || defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION) || defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
bool policyDirectory(std::string_view name) {
  return name == "host-deployments" || name == "native-source-policy" ||
    name == "native-policy-receipts" || name == "native-policy-staging";
}
bool policyFile(std::string_view name) {
  return name == "host-deployment.json" || name == "native-source-policy.json" ||
    name.compare(0, 9, "selector-") == 0;
}
#endif
#if defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION) || defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
bool genesisCatalogDirectory(std::string_view name) {
  return name == "staging" || name == "candidates" || name == "requests" || name == "receipts";
}
#endif
namespace {
void requireEnrolledFilesystem(const std::shared_ptr<Handle>& handle) {
  const auto observed = guard(handle);
  struct statfs filesystem;
  syscallResult(fstatfs(handle->descriptor.fd, &filesystem));
  if (!(filesystem.f_flags & MNT_LOCAL) ||
      (filesystem.f_flags & (MNT_RDONLY | MNT_IGNORE_OWNERSHIP)) ||
      std::string_view(filesystem.f_fstypename) != "apfs" ||
      std::string_view(filesystem.f_mntonname) != AOS_PUBLICATION_CATALOG_MOUNT ||
      observed.object.volume != AOS_PUBLICATION_CATALOG_VOLUME)
    fail("unsupported-host");
}
void requireCatalogEntries(const std::shared_ptr<Handle>& handle,
                           std::initializer_list<std::string_view> expected = {}) {
  guard(handle);
  const auto fd = openat(handle->descriptor.fd, ".", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
  syscallResult(fd);
  DIR* directory = fdopendir(fd);
  if (!directory) { ::close(fd); fail("io"); }
  std::unique_ptr<DIR, decltype(&closedir)> owned(directory, closedir);
  std::vector<std::string_view> missing(expected);
  errno = 0;
  while (const auto* entry = readdir(directory)) {
    const std::string_view name(entry->d_name);
    if (name == "." || name == "..") continue;
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN) || defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION) || defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
    if (expected.size() == 0 && (policyDirectory(name) || policyFile(name))) continue;
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
    if (expected.size() == 0 && name == "native-sources") continue;
#endif
#endif
#if defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION) || defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
    if (expected.size() == 0 && (name == "native-sources" || genesisCatalogDirectory(name))) continue;
#endif
    auto found = std::find(missing.begin(), missing.end(), name);
    if (found == missing.end()) fail("unsafe-ancestry");
    missing.erase(found);
  }
  if (errno) syscallResult(-1);
  if (!missing.empty()) fail("missing");
}
#ifdef AOS_PUBLICATION_CATALOG_GATE
std::pair<std::shared_ptr<Handle>, Identity> requireGateLayout(
    const std::shared_ptr<Anchor>& anchor) {
  constexpr const char* directoryName = "journal-ownership";
  requireCatalogEntries(anchor->directory,
      {directoryName, bootstrapLedgerName, bootstrapNamespaceName});
  const auto fd = openat(anchor->directory->descriptor.fd, directoryName,
                         O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  syscallResult(fd);
  const auto gate = std::make_shared<Handle>(fd);
  gate->parent = anchor->directory;
  gate->name = directoryName;
  gate->object = inspectFd(fd, true, true).object;
  requireEnrolledFilesystem(gate);
  if (gate->object.device != anchor->directory->object.device ||
      gate->object.inode != AOS_PUBLICATION_CATALOG_GATE_INODE ||
      gate->object.birth != AOS_PUBLICATION_CATALOG_GATE_BIRTH)
    fail("identity-changed");
  const auto name = journalSidecarName(anchor->path);
  requireCatalogEntries(gate, {name});
  return {gate, {"regular", gate->object.volume, gate->object.device,
                 AOS_PUBLICATION_CATALOG_SIDECAR_INODE,
                 AOS_PUBLICATION_CATALOG_SIDECAR_BIRTH}};
}
#endif
std::shared_ptr<Anchor> enrolledCatalog() {
  Dl_info loaded = {};
  const std::string runtime = AOS_PUBLICATION_CATALOG_RUNTIME;
  if (!dladdr(reinterpret_cast<const void*>(&enrolledCatalog), &loaded) ||
      !loaded.dli_fname ||
      runtime + "/native/publication-native.node" != loaded.dli_fname)
    fail("unsafe-ancestry");
  const auto installation = privateDirectory(runtime);
  requireEnrolledFilesystem(installation);
  if (installation->object.inode != AOS_PUBLICATION_CATALOG_RUNTIME_INODE ||
      installation->object.birth != AOS_PUBLICATION_CATALOG_RUNTIME_BIRTH)
    fail("identity-changed");
  auto anchor = realAccount();
  if (anchor->uid != AOS_PUBLICATION_CATALOG_UID ||
      anchor->accountUuid != AOS_PUBLICATION_CATALOG_ACCOUNT ||
      anchor->hostUuid != AOS_PUBLICATION_CATALOG_HOST)
    fail("unsupported-host");
  anchor->path = AOS_PUBLICATION_CATALOG_PATH;
  anchor->directory = privateDirectory(anchor->path);
  requireEnrolledFilesystem(anchor->directory);
  const auto& catalog = anchor->directory->object;
  if (catalog.device != installation->object.device ||
      catalog.inode != AOS_PUBLICATION_CATALOG_INODE ||
      catalog.birth != AOS_PUBLICATION_CATALOG_BIRTH)
    fail("identity-changed");
  observeExclusions(anchor, {runtime});
#ifndef AOS_PUBLICATION_CATALOG_GATE
  requireCatalogEntries(anchor->directory);
#endif
  recheckExclusions(anchor);
  requireEnrolledFilesystem(installation);
  requireEnrolledFilesystem(anchor->directory);
  return anchor;
}
}
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
ExternalBootstrapLayout enrolledBootstrapLayout(
    const std::shared_ptr<Anchor>& anchor, bool writable) {
  const auto ledger = openChild(anchor->directory, bootstrapLedgerName, false, writable);
  const auto nameSpace = openChild(anchor->directory, bootstrapNamespaceName, true, false);
  requireEnrolledFilesystem(ledger);
  requireEnrolledFilesystem(nameSpace);
  if (ledger->object.device != anchor->directory->object.device ||
      nameSpace->object.device != anchor->directory->object.device ||
      ledger->object.inode != AOS_PUBLICATION_CATALOG_LEDGER_INODE ||
      ledger->object.birth != AOS_PUBLICATION_CATALOG_LEDGER_BIRTH ||
      nameSpace->object.inode != AOS_PUBLICATION_CATALOG_NAMESPACE_INODE ||
      nameSpace->object.birth != AOS_PUBLICATION_CATALOG_NAMESPACE_BIRTH)
    fail("identity-changed");
  requireCatalogEntries(nameSpace);
  const ExternalBootstrapLayout layout = {ledger, nameSpace};
#ifdef AOS_PUBLICATION_CATALOG_STARTER_METADATA_SHA256
  if (bootstrapMetadataSeal(layout) != AOS_PUBLICATION_CATALOG_STARTER_METADATA_SHA256)
    fail("identity-changed");
#else
  if (guard(ledger).stat.st_size != 0) fail("unsafe-ancestry");
#endif
#ifdef AOS_PUBLICATION_CATALOG_POLICY
  requireExternalCatalogPolicyPrefix(layout.ledger);
#endif
  return layout;
}
std::shared_ptr<Anchor> observeExternalBootstrapAnchor(
    const std::shared_ptr<ExternalCatalogLock>& lock) {
  const auto held = checkedExternalCatalogAnchor(lock);
  const auto fresh = enrolledCatalog();
  requireIdentity(fresh->directory->object, held->directory->object);
  requireGateLayout(fresh);
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN
  fresh->acquisitionLease = lock;
#endif
  return fresh;
}
#endif
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE) || defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
std::shared_ptr<Interval>
#if defined(AOS_PUBLICATION_CATALOG_GENESIS)
beginExternalCatalogGenesisInterval(
#elif defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
beginExternalCatalogNamedPlacementInterval(
#elif defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
beginExternalCatalogAcquisitionInterval(
#else
beginExternalCatalogPolicyInterval(
#endif
    const std::shared_ptr<ExternalCatalogLock>& lease,
    const std::shared_ptr<Anchor>& anchor
#ifdef AOS_PUBLICATION_CATALOG_GENESIS
    , const std::string& releaseDigest
#endif
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
    , const std::string& requestId
#endif
    ) {
  const auto fresh = observeExternalBootstrapAnchor(lease);
  if (fresh->path != anchor->path || fresh->uid != anchor->uid ||
      fresh->accountUuid != anchor->accountUuid || fresh->hostUuid != anchor->hostUuid)
    fail("identity-changed");
  requireIdentity(guard(fresh->directory).object, guard(anchor->directory).object);
  const auto layout = enrolledBootstrapLayout(fresh, false);
  const auto interval = std::make_shared<Interval>();
  interval->anchor = anchor;
  interval->policyLease = lease;
  interval->policyLedger = layout.ledger->object;
  interval->policyNamespace = layout.nameSpace->object;
#ifdef AOS_PUBLICATION_CATALOG_GENESIS
  interval->genesisCandidate = enrolledGenesisCandidate(releaseDigest);
#endif
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
  static const std::vector<EnrolledNamedGroup> groups = AOS_PUBLICATION_CATALOG_NAMED_GROUPS;
  const auto group = std::find_if(groups.begin(), groups.end(), [&](const auto& item) {
    return item.requestId == requestId;
  });
  if (group == groups.end()) fail("unsafe-ancestry");
  interval->namedGroup = &*group;
  const auto candidates = openChild(layout.nameSpace, "candidates", true, false);
  const auto nativeSources = openChild(layout.nameSpace, "native-sources", true, false);
  const auto envelope = openChild(nativeSources, AOS_PUBLICATION_CATALOG_NAMED_SOURCE, true, false);
  interval->namedCandidate = openChild(candidates, AOS_PUBLICATION_CATALOG_NAMED_CANDIDATE, true, false);
  interval->namedSource = openChild(envelope, "payload", true, false);
  const auto& candidate = interval->namedCandidate->object;
  const auto& source = interval->namedSource->object;
  if (candidate.inode != AOS_PUBLICATION_CATALOG_NAMED_CANDIDATE_INODE ||
      candidate.birth != AOS_PUBLICATION_CATALOG_NAMED_CANDIDATE_BIRTH ||
      source.inode != AOS_PUBLICATION_CATALOG_NAMED_SOURCE_INODE ||
      source.birth != AOS_PUBLICATION_CATALOG_NAMED_SOURCE_BIRTH ||
      source.volume != AOS_PUBLICATION_CATALOG_VOLUME ||
      candidate.volume != AOS_PUBLICATION_CATALOG_VOLUME)
    fail("identity-changed");
#endif
  return interval;
}
#endif
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
bool enrolledAcquisitionDescendant(const std::shared_ptr<Handle>& handle) {
  for (auto child = handle; child && child->parent; child = child->parent) {
    const auto& parent = child->parent->object;
    if (parent.inode == AOS_PUBLICATION_CATALOG_NAMESPACE_INODE &&
        parent.birth == AOS_PUBLICATION_CATALOG_NAMESPACE_BIRTH &&
        parent.volume == AOS_PUBLICATION_CATALOG_VOLUME)
      return child->name == "native-sources";
  }
  return false;
}
#endif
#ifndef AOS_PUBLICATION_CATALOG_LOCK
void probeExternalCatalog() {
  const auto anchor = enrolledCatalog();
  requireCatalogEntries(anchor->directory);
}
#else
std::shared_ptr<ExternalCatalogLock> acquireExternalCatalogLock() {
  auto processSlot = std::make_shared<CatalogGateProcessSlot>();
  const auto anchor = enrolledCatalog();
  const auto [gate, sidecar] = requireGateLayout(anchor);
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
  enrolledBootstrapLayout(anchor, false);
#endif
  return lockBoundCatalogGate(std::move(processSlot), anchor, gate,
                              journalSidecarName(anchor->path), sidecar);
}
#endif
}
#endif
