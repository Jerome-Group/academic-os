#include "external-enrollment.hpp"
#include "publication-enrollment.hpp"
#include <CommonCrypto/CommonDigest.h>
#include <algorithm>
#include <set>
#include <string_view>

namespace publication {
namespace {
using Path = std::vector<std::string>;
const std::vector<Path> installedControls = AOS_PUBLICATION_CATALOG_PUBLICATION_CONTROL_PATHS;
const std::set<std::string> installedRetained = AOS_PUBLICATION_CATALOG_PUBLICATION_RETAINED;

std::string hash(const std::vector<uint8_t>& bytes) {
  unsigned char result[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(bytes.data(), static_cast<CC_LONG>(bytes.size()), result);
  std::string hex;
  for (const auto byte : result) {
    hex += "0123456789abcdef"[byte >> 4];
    hex += "0123456789abcdef"[byte & 15];
  }
  return hex;
}
bool digestName(std::string_view name) {
  return name.size() == 64 && name.find_first_not_of("0123456789abcdef") == std::string::npos;
}
bool attempt(std::string_view name) {
  return name.size() == 36 && name[8] == '-' && name[13] == '-' &&
    name[18] == '-' && name[23] == '-' &&
    std::count(name.begin(), name.end(), '-') == 4 &&
    name.find_first_not_of("0123456789abcdef-") == std::string::npos;
}
bool temporary(std::string_view name, std::string_view prefix) {
  return name.substr(0, prefix.size()) == prefix && attempt(name.substr(prefix.size()));
}
bool is(const std::shared_ptr<Handle>& handle, const std::shared_ptr<Handle>& expected) {
  return handle && handle->object == expected->object;
}
Path relative(const std::shared_ptr<Handle>& handle, const std::shared_ptr<Handle>& root) {
  Path path;
  for (auto item = handle; item; item = item->parent) {
    if (is(item, root)) {
      std::reverse(path.begin(), path.end());
      return path;
    }
    path.push_back(item->name);
  }
  return {};
}
bool controlPath(const EnrolledPublication& scope, const Path& path, bool directory) {
  return std::any_of(scope.plan.controls.begin(), scope.plan.controls.end(), [&](const auto& item) {
    const auto& name = item.first;
    return (directory ? path.size() < name.size() : path.size() == name.size()) &&
      std::equal(path.begin(), path.end(), name.begin());
  });
}
bool stagePath(EnrolledPublication& scope, const Path& path, bool directory) {
  if (path.empty() || !attempt(path[0])) return false;
  if (path.size() == 1 && !directory) return true;
  if (!scope.generationStage.empty() && path[0] != scope.generationStage) return false;
  if (!controlPath(scope, {path.begin() + 1, path.end()}, directory)) return false;
  scope.generationStage = path[0];
  return true;
}
bool ready(const EnrolledPublication& scope) { return !scope.plan.generation.empty(); }
bool digestLeaf(const std::shared_ptr<Handle>& file, const std::string& expected) {
  const auto size = checkedLength(guard(file).stat.st_size);
  return hash(readExact(file, maximumBytes, size)) == expected;
}
}

std::shared_ptr<Interval> beginExternalPublicationInterval(
    const std::shared_ptr<ExternalCatalogLock>& lease,
    const std::shared_ptr<Anchor>& anchor) {
  const auto fresh = observeExternalBootstrapAnchor(lease);
  if (fresh->path != anchor->path || fresh->uid != anchor->uid ||
      fresh->accountUuid != anchor->accountUuid || fresh->hostUuid != anchor->hostUuid)
    fail("identity-changed");
  requireIdentity(guard(fresh->directory).object, guard(anchor->directory).object);
  const auto layout = enrolledBootstrapLayout(fresh, false);
  const auto candidates = openChild(layout.nameSpace, "candidates", true, false);
  const auto candidate = openChild(candidates, AOS_PUBLICATION_CATALOG_PUBLICATION_CANDIDATE, true, false);
  if (candidate->object.inode != AOS_PUBLICATION_CATALOG_PUBLICATION_CANDIDATE_INODE ||
      candidate->object.birth != AOS_PUBLICATION_CATALOG_PUBLICATION_CANDIDATE_BIRTH ||
      candidate->object.volume != AOS_PUBLICATION_CATALOG_VOLUME)
    fail("identity-changed");
  auto scope = std::make_shared<EnrolledPublication>();
  scope->candidate = candidate;
  scope->admin = openChild(candidate, "00 Module Admin", true, false);
  scope->internal = openChild(candidate, ".academic-os", true, false);
  scope->generations = openChild(scope->internal, "control-generations", true, false);
  scope->retained = openChild(scope->internal, "retained-inputs", true, false);
  scope->staging = openChild(layout.nameSpace, "staging", true, false);
  scope->receipts = openChild(layout.nameSpace, "receipts", true, false);
  auto interval = std::make_shared<Interval>();
  interval->anchor = anchor;
  interval->policyLease = lease;
  interval->policyLedger = layout.ledger->object;
  interval->policyNamespace = layout.nameSpace->object;
  interval->publication = scope;
  return interval;
}

void bindEnrolledPublicationPlan(const std::shared_ptr<Interval>& interval,
                                EnrolledPublicationPlan plan) {
  if (!interval->active || !interval->publication) fail("expired");
  checkedExternalCatalogAnchor(interval->policyLease);
  auto& scope = *interval->publication;
  guard(scope.candidate);
  if (plan.generation.rfind("generation-", 0) != 0 ||
      !digestName(std::string_view(plan.generation).substr(11)) ||
      plan.receipt.rfind("receipt-", 0) != 0 ||
      !digestName(std::string_view(plan.receipt).substr(8)) ||
      !digestName(plan.headSha256) ||
      (!plan.receiptSha256.empty() && !digestName(plan.receiptSha256)) ||
      plan.controls.size() != installedControls.size())
    fail("identity-changed");
  for (const auto& path : installedControls) {
    const auto file = plan.controls.find(path);
    if (file == plan.controls.end() || !digestName(file->second)) fail("identity-changed");
  }
  if (ready(scope) &&
      (scope.plan.generation != plan.generation || scope.plan.receipt != plan.receipt ||
       scope.plan.headSha256 != plan.headSha256 || scope.plan.controls != plan.controls ||
       (!scope.plan.receiptSha256.empty() && scope.plan.receiptSha256 != plan.receiptSha256)))
    fail("identity-changed");
  scope.plan = std::move(plan);
}

bool enrolledPublicationTarget(const std::shared_ptr<Interval>& interval,
                               const std::shared_ptr<Handle>& handle) {
  auto& scope = *interval->publication;
  guard(scope.candidate);
  if (!ready(scope)) return false;
  if (is(handle, scope.candidate) || is(handle, scope.admin) || is(handle, scope.internal) ||
      is(handle, scope.generations) || is(handle, scope.retained) || is(handle, scope.staging) ||
      is(handle, scope.receipts)) return true;
  const auto& name = handle->name;
  const bool directory = handle->object.kind == "directory";
  if (!directory && is(handle->parent, scope.admin))
    return temporary(name, "head-") || name == "00 Module.json";
  if (!directory && is(handle->parent, scope.receipts))
    return temporary(name, "receipt-") || name == scope.plan.receipt + ".json";
  if (!directory && is(handle->parent, scope.retained)) return installedRetained.count(name) != 0;
  const auto generated = relative(handle, scope.generations);
  if (!generated.empty() && generated[0] == scope.plan.generation)
    return controlPath(scope, {generated.begin() + 1, generated.end()}, directory);
  return stagePath(scope, relative(handle, scope.staging), directory);
}

void requireEnrolledPublicationChild(const std::shared_ptr<Interval>& interval,
    const std::shared_ptr<Handle>& parent, const std::string& name, bool directory) {
  auto& scope = *interval->publication;
  if (ready(scope)) {
    if (!directory &&
        ((is(parent, scope.admin) && temporary(name, "head-")) ||
         (is(parent, scope.receipts) && temporary(name, "receipt-") &&
          !scope.plan.receiptSha256.empty()))) return;
    auto path = relative(parent, scope.staging);
    if (!path.empty() || is(parent, scope.staging)) {
      path.push_back(name);
      if (stagePath(scope, path, directory)) return;
    }
  }
  fail("unsafe-ancestry");
}

void requireEnrolledPublicationWrite(const std::shared_ptr<Interval>& interval,
    const std::shared_ptr<Handle>& file, const std::vector<uint8_t>& bytes, bool append) {
  if (file->object == interval->policyLedger) {
    if (!append) fail("unsafe-ancestry");
    return;
  }
  auto& scope = *interval->publication;
  if (append || !ready(scope) || bytes.size() > maximumBytes) fail("unsafe-ancestry");
  const auto actual = hash(bytes);
  if (is(file->parent, scope.admin) && temporary(file->name, "head-") &&
      actual == scope.plan.headSha256) return;
  if (is(file->parent, scope.receipts) && temporary(file->name, "receipt-") &&
      actual == scope.plan.receiptSha256) return;
  const auto stage = relative(file, scope.staging);
  if (stage.size() == 1 && attempt(stage[0]) && installedRetained.count(actual)) return;
  if (stage.size() > 1 && stage[0] == scope.generationStage) {
    const auto member = scope.plan.controls.find({stage.begin() + 1, stage.end()});
    if (member != scope.plan.controls.end() && member->second == actual) return;
  }
  fail("unsafe-ancestry");
}

void requireEnrolledPublicationPromotion(const std::shared_ptr<Interval>& interval,
    const std::shared_ptr<Handle>& source, const std::shared_ptr<Handle>& destinationParent,
    const std::string& destinationName, bool exclusive) {
  auto& scope = *interval->publication;
  if (!ready(scope) || !exclusive) fail("unsafe-ancestry");
  if (is(source->parent, scope.staging) && attempt(source->name)) {
    if (source->object.kind == "directory" && is(destinationParent, scope.generations) &&
        stagePath(scope, {source->name}, true) && destinationName == scope.plan.generation) return;
    if (source->object.kind == "regular" && is(destinationParent, scope.retained) &&
        installedRetained.count(destinationName) && digestLeaf(source, destinationName)) return;
  }
  if (source->object.kind == "regular" && is(source->parent, scope.receipts) &&
      is(destinationParent, scope.receipts) && temporary(source->name, "receipt-") &&
      destinationName == scope.plan.receipt + ".json" &&
      digestLeaf(source, scope.plan.receiptSha256)) return;
  fail("unsafe-ancestry");
}

void requireEnrolledPublicationHead(const std::shared_ptr<Interval>& interval,
    const std::shared_ptr<Handle>& parent, const std::string& temporaryName,
    const std::string& headName, const Identity* oldObject) {
  const auto& scope = *interval->publication;
  if (!ready(scope) || oldObject || !is(parent, scope.admin) ||
      !temporary(temporaryName, "head-") || headName != "00 Module.json" ||
      !digestLeaf(openChild(parent, temporaryName, false, false), scope.plan.headSha256))
    fail("unsafe-ancestry");
}
}
