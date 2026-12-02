#include "external-enrollment.hpp"
#include "filesystem.hpp"
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
#include "publication-enrollment.hpp"
#endif
#include "source.hpp"
#include <node_api.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>
#include <algorithm>
#include <charconv>
#include <cmath>
#include <cstring>
#include <functional>
#include <iterator>
#include <limits>
#include <optional>
#include <string_view>

namespace {
using namespace publication;
thread_local size_t activeCalls = 0;
struct ActiveCall { ActiveCall() { if (activeCalls) fail("expired"); ++activeCalls; } ~ActiveCall() { --activeCalls; } };
const napi_type_tag snapshotTag = {0x195f286931f553ac, 0xf448ecc510701abc};
const napi_type_tag handleTag = {0x70344282929d11a4, 0x923abd139729b2d1};
const napi_type_tag nameTag = {0x38498c72382914a2, 0x823a34ae4d894db7};
const napi_type_tag anchorTag = {0x0982bce284292dba, 0xcaf5427938a49f2b};
const napi_type_tag intervalTag = {0x2e49e2ddf289931a, 0xeacb349287a43f93};
const napi_type_tag admittedTag = {0xa27f2500d8d84272, 0x4d9cb7b5d7d203e1};
struct AdmittedRead { std::shared_ptr<Handle> envelope; Identity root; };
const napi_type_tag sourceTag = {0x6c828e315eeebace, 0x4008366d7b220967};
const napi_type_tag payloadTag = {0xb28d032c2e7c3090, 0x808fb518825af151};
const napi_type_tag scanTag = {0x4bfa991589531a33, 0x0ce773de10488b6d};
const napi_type_tag exclusionsTag = {0x894729a1e38fbaac, 0xfead192312e7baca};
void check(napi_status status) { if (status != napi_ok) fail("unsafe-ancestry"); }
napi_value object(napi_env env) { napi_value value; check(napi_create_object(env, &value)); return value; }
napi_value undefined(napi_env env) { napi_value value; check(napi_get_undefined(env, &value)); return value; }
napi_value text(napi_env env, const std::string& value) { napi_value result; check(napi_create_string_utf8(env, value.data(), value.size(), &result)); return result; }
napi_value number(napi_env env, uint64_t value) { napi_value result; check(napi_create_double(env, static_cast<double>(value), &result)); return result; }
void put(napi_env env, napi_value value, const char* name, napi_value property) { check(napi_set_named_property(env, value, name, property)); }
napi_value get(napi_env env, napi_value value, const char* name) { napi_value result; check(napi_get_named_property(env, value, name, &result)); return result; }
std::string string(napi_env env, napi_value value) {
  size_t length;
  check(napi_get_value_string_utf8(env, value, nullptr, 0, &length));
  if (length > PATH_MAX * 2) fail("unsafe-ancestry");
  std::vector<char> bytes(length + 1);
  check(napi_get_value_string_utf8(env, value, bytes.data(), bytes.size(), &length));
  return std::string(bytes.data(), length);
}
size_t offset(napi_env env, napi_value value) {
  double result;
  check(napi_get_value_double(env, value, &result));
  if (!std::isfinite(result) || result < 0 || std::floor(result) != result || result > static_cast<double>(maximumFileOffset())) fail("unsafe-ancestry");
  return static_cast<size_t>(result);
}
uint64_t capacityBytes(napi_env env, napi_value value) {
  uint64_t result;
  bool exact;
  check(napi_get_value_bigint_uint64(env, value, &result, &exact));
  if (!exact) fail("capacity-exhausted");
  return result;
}
size_t size(napi_env env, napi_value value) {
  auto result = offset(env, value);
  if (result > maximumBytes) fail("unsafe-ancestry");
  return result;
}
std::vector<uint8_t> bytes(napi_env env, napi_value value, size_t maximum = maximumBytes) {
  napi_typedarray_type type;
  size_t length, offset;
  void* data;
  napi_value buffer;
  check(napi_get_typedarray_info(env, value, &type, &length, &data, &buffer, &offset));
  if (type != napi_uint8_array || length > maximum) fail("unsafe-ancestry");
  const auto* first = static_cast<const uint8_t*>(data);
  return length ? std::vector<uint8_t>(first, first + length) : std::vector<uint8_t>();
}
napi_value byteArray(napi_env env, const std::vector<uint8_t>& bytes) {
  void* data;
  napi_value buffer, result;
  check(napi_create_arraybuffer(env, bytes.size(), &data, &buffer));
  if (!bytes.empty()) std::memcpy(data, bytes.data(), bytes.size());
  check(napi_create_typedarray(env, napi_uint8_array, bytes.size(), buffer, 0, &result));
  return result;
}
template <typename T> napi_value wrap(napi_env env, const std::shared_ptr<T>& value, const napi_type_tag& tag, napi_value result = nullptr) {
  if (!result) result = object(env);
  auto* owned = new std::shared_ptr<T>(value);
  napi_status status = napi_wrap(env, result, owned, [](napi_env, void* data, void*) { delete static_cast<std::shared_ptr<T>*>(data); }, nullptr, nullptr);
  if (status != napi_ok) { delete owned; check(status); }
  check(napi_type_tag_object(env, result, &tag));
  check(napi_object_freeze(env, result));
  return result;
}
template <typename T> std::shared_ptr<T> unwrap(napi_env env, napi_value value, const napi_type_tag& tag) {
  bool tagged = false;
  check(napi_check_object_type_tag(env, value, &tag, &tagged));
  if (!tagged) fail("unsafe-ancestry");
  void* result = nullptr;
  check(napi_unwrap(env, value, &result));
  if (!result) fail("unsafe-ancestry");
  return *static_cast<std::shared_ptr<T>*>(result);
}
std::shared_ptr<Handle> handle(napi_env env, napi_value value) { return unwrap<Handle>(env, value, handleTag); }
std::shared_ptr<Handle> directory(napi_env env, napi_value value) { auto result = handle(env, value); if (result->object.kind != "directory") fail("unsafe-ancestry"); return result; }
std::shared_ptr<Handle> regular(napi_env env, napi_value value) { auto result = handle(env, value); if (result->object.kind != "regular") fail("unsafe-ancestry"); return result; }
std::shared_ptr<Anchor> anchor(napi_env env, napi_value value) { return unwrap<Anchor>(env, value, anchorTag); }
std::shared_ptr<Interval> interval(napi_env env, napi_value input) { return unwrap<Interval>(env, get(env, input, "interval"), intervalTag); }
std::shared_ptr<SourceRead> source(napi_env env, napi_value input) { return unwrap<SourceRead>(env, input, sourceTag); }
std::shared_ptr<Payload> payload(napi_env env, napi_value input) { return unwrap<Payload>(env, input, payloadTag); }
std::shared_ptr<Payload> optionalPayload(napi_env env, napi_value input) { napi_valuetype type; check(napi_typeof(env, input, &type)); return type == napi_null ? nullptr : payload(env, input); }
std::string name(napi_env env, napi_value value) { return *unwrap<std::string>(env, value, nameTag); }
napi_value identity(napi_env env, const Identity& value) {
  auto result = object(env);
  put(env, result, "kind", text(env, value.kind)); put(env, result, "volumeUuid", text(env, value.volume));
  put(env, result, "device", text(env, value.device)); put(env, result, "inode", text(env, value.inode)); put(env, result, "birthtimeNs", text(env, value.birth));
  return result;
}
Identity identity(napi_env env, napi_value input) {
  return {string(env, get(env, input, "kind")), string(env, get(env, input, "volumeUuid")), string(env, get(env, input, "device")), string(env, get(env, input, "inode")), string(env, get(env, input, "birthtimeNs"))};
}
SealedMetadataReplay metadataReplay(napi_env env, napi_value input) {
  napi_valuetype type;
  check(napi_typeof(env, input, &type));
  if (type != napi_object) fail("unsupported-representation");
  auto acl = get(env, input, "acl");
  SealedMetadataReplay result{
    string(env, get(env, input, "attemptId")),
    identity(env, get(env, input, "object")),
    offset(env, get(env, acl, "byteLength")),
    string(env, get(env, acl, "sha256")), {}
  };
  auto attributes = get(env, input, "attributes");
  uint32_t count;
  check(napi_get_array_length(env, attributes, &count));
  if (count > 65536) fail("capacity-exhausted");
  result.attributes.reserve(count);
  for (uint32_t index = 0; index < count; ++index) {
    napi_value row;
    check(napi_get_element(env, attributes, index, &row));
    const auto name = bytes(env, get(env, row, "rawName"));
    MetadataReplayAttribute attribute{
      std::string(name.begin(), name.end()),
      string(env, get(env, row, "sha256")),
      offset(env, get(env, row, "byteLength")), {}
    };
    auto slices = get(env, row, "slices");
    uint32_t sliceCount;
    check(napi_get_array_length(env, slices, &sliceCount));
    if (attribute.length > 33554432 || sliceCount > attribute.length) fail("capacity-exhausted");
    size_t remaining = attribute.length;
    for (uint32_t sliceIndex = 0; sliceIndex < sliceCount; ++sliceIndex) {
      napi_value slice;
      check(napi_get_element(env, slices, sliceIndex, &slice));
      const auto length = offset(env, get(env, slice, "byteLength"));
      if (!length || length > remaining || length > 1048576) fail("unsupported-representation");
      attribute.slices.push_back({
        regular(env, get(env, slice, "file")),
        offset(env, get(env, slice, "offset")),
        length
      });
      remaining -= length;
    }
    if (remaining) fail("unsupported-representation");
    result.attributes.push_back(std::move(attribute));
  }
  return result;
}
napi_value metadata(napi_env env, const Observation& value) {
  static_assert(sizeof(value.stat.st_uid) <= 4 && sizeof(value.stat.st_gid) <= 4 && sizeof(value.stat.st_mode) <= 4 && sizeof(value.stat.st_flags) <= 4 && sizeof(value.stat.st_nlink) <= 4);
  auto result = object(env);
  put(env, result, "uid", number(env, value.stat.st_uid)); put(env, result, "gid", number(env, value.stat.st_gid));
  put(env, result, "mode", number(env, value.stat.st_mode & 07777)); put(env, result, "flags", number(env, value.stat.st_flags)); put(env, result, "linkCount", number(env, value.stat.st_nlink));
  put(env, result, "aclBytesBase64", text(env, base64(value.acl.data(), value.acl.size())));
  napi_value yes; check(napi_get_boolean(env, true, &yes)); put(env, result, "localVolume", yes);
  return result;
}
napi_value observation(napi_env env, const Observation& value) {
  auto result = object(env); put(env, result, "object", identity(env, value.object)); put(env, result, "metadata", metadata(env, value)); return result;
}
napi_value pathValue(napi_env env, const PathSnapshot& value) {
  auto result = object(env);
  put(env, result, "locatorBase64", text(env, base64(value.path.data(), value.path.size())));
  put(env, result, "signature", text(env, value.signature));
  napi_value components; check(napi_create_array_with_length(env, value.observations.size(), &components));
  for (size_t i = 0; i < value.observations.size(); ++i) {
    auto component = observation(env, value.observations[i]);
    put(env, component, "rawNameBase64", text(env, base64(value.names[i].data(), value.names[i].size())));
    check(napi_set_element(env, components, i, component));
  }
  put(env, result, "components", components);
  return result;
}
napi_value anchorValue(napi_env env, const std::shared_ptr<Anchor>& value) {
  auto result = object(env), host = object(env);
  put(env, host, "writerUid", number(env, value->uid)); put(env, host, "accountUuid", text(env, value->accountUuid)); put(env, host, "hostUuid", text(env, value->hostUuid));
  put(env, host, "accountHomeDisplay", text(env, value->home)); put(env, host, "anchor", identity(env, value->directory->object));
  put(env, result, "host", host); put(env, result, "canonicalAnchorPath", text(env, value->path)); put(env, result, "directory", wrap(env, value->directory, handleTag));
  std::vector<std::shared_ptr<Handle>> chain;
  for (auto current = value->directory; current && current->parent; current = current->parent) chain.push_back(current);
  napi_value claims; check(napi_create_array_with_length(env, chain.size(), &claims));
  size_t index = 0;
  for (auto current = chain.rbegin(); current != chain.rend(); ++current) {
    auto claim = observation(env, guard(*current)), location = object(env);
    put(env, location, "parent", identity(env, (*current)->parent->object)); put(env, location, "rawNameBase64", text(env, base64((*current)->name.data(), (*current)->name.size())));
    put(env, claim, "location", location); check(napi_set_element(env, claims, index++, claim));
  }
  put(env, result, "ancestry", claims);
  return wrap(env, value, anchorTag, result);
}
NamedPlacementDonor namedPlacementDonor(napi_env env, napi_value donor) {
  auto path = get(env, donor, "path");
  uint32_t count;
  check(napi_get_array_length(env, path, &count));
  if (count == 0 || count > 5) fail("unsafe-ancestry");
  bool provenance;
  check(napi_get_value_bool(env, get(env, donor, "ambientProvenance"), &provenance));
  auto part = [&](napi_value value, std::string rawName) -> NamedPlacementDonorPart {
    return {std::move(rawName), identity(env, get(env, value, "object")),
      offset(env, get(env, value, "mode")), offset(env, get(env, value, "gid")),
      string(env, get(env, value, "modifiedNs")), string(env, get(env, value, "changedNs"))};
  };
  NamedPlacementDonor source{
    directory(env, get(env, donor, "envelope")), part(get(env, donor, "root"), "payload"), {}, provenance};
  for (uint32_t i = 0; i < count; ++i) {
    napi_value value;
    check(napi_get_element(env, path, i, &value));
    source.path.push_back(part(value, name(env, get(env, value, "name"))));
  }
  return source;
}
PairedNamedPlacementValue namedPlacementAttribute(napi_env env, napi_value input,
                                                  const char* field) {
  const auto value = get(env, get(env, input, "attributes"), field);
  return {offset(env, get(env, value, "byteLength")),
          string(env, get(env, value, "sha256"))};
}
napi_value namedPlacementObservation(napi_env env, const std::pair<Observation, bool>& observed) {
  auto result = object(env);
  put(env, result, "modifiedNs", text(env, signedTime(observed.first.stat.st_mtimespec)));
  put(env, result, "ambientProvenance", text(env, observed.second ? "observed" : "absent"));
  return result;
}
struct timespec namedPlacementTime(napi_env env, napi_value input) {
  const auto raw = string(env, get(env, input, "seconds"));
  const auto nanos = offset(env, get(env, input, "nanoseconds"));
  int64_t seconds;
  const auto parsed = std::from_chars(raw.data(), raw.data() + raw.size(), seconds);
  if (parsed.ec != std::errc{} || parsed.ptr != raw.data() + raw.size() ||
      nanos >= 1000000000 || std::to_string(seconds) != raw)
    fail("unsupported-representation");
  return {static_cast<time_t>(seconds), static_cast<long>(nanos)};
}
const char* operations[] = {"resolveAccountAnchor", "component", "componentBytes", "observeAt", "observe", "openDirectoryNoFollow", "openRegularNoFollow", "requireLocation", "observeExclusionRoots", "requirePrivateLocalNonoverlap", "beginIntervalUnderHeldGate", "createDirectoryExclusive", "createRegularExclusive", "readBounded", "writeExact", "appendExact", "syncFile", "syncDirectory", "promoteExclusive", "replaceHeadGuarded", "expireAndDrain", "close", "readLedger", "readDeploymentFile", "observePolicySlots", "describeExclusionRoots", "replaceSelectorGuarded", "bindSourceSync", "createPayloadExclusiveSync", "openPayloadSync", "observePayloadSync", "copyDataSync", "createAliasSync", "restoreMetadataEpochSync", "beginScanSync", "readScanWindowSync", "closeScanSync", "closeSourceSync", "closePayloadSync", "payloadBarrierSync", "openAdmittedSourceSync", "expireReadOwnerSync", "acquisitionHeadroomSync","requireExactDirectoryMembers","observeNamedPlacementFile","setNamedPlacementTime","requireNamedPlacementHash","copyNamedPlacementData","requireNamedPlacementChildren",
  "observePairedNamedPlacementFile",
  "stagePairedNamedPlacementFile",
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
  "preserveFixtureNamedPlacementMetadata",
#endif
};
napi_value invoke(napi_env env, size_t operation, size_t argc, napi_value* args) {
  auto input = argc ? args[0] : undefined(env);
#ifdef AOS_PUBLICATION_CATALOG_GENESIS
  constexpr std::string_view allowed[] = {
    "component", "componentBytes", "observeAt", "observe", "openDirectoryNoFollow",
    "openRegularNoFollow", "requireLocation", "observeExclusionRoots",
    "requirePrivateLocalNonoverlap", "createDirectoryExclusive", "readBounded",
    "appendExact", "syncFile", "syncDirectory", "promoteExclusive", "expireAndDrain",
    "close", "readLedger", "readDeploymentFile", "observePolicySlots", "describeExclusionRoots",
    "openAdmittedSourceSync", "beginScanSync", "readScanWindowSync", "closeScanSync",
    "closeSourceSync", "expireReadOwnerSync", "requireExactDirectoryMembers",
  };
#elif defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
  constexpr std::string_view allowed[] = {
    "component", "componentBytes", "observeAt", "observe", "openDirectoryNoFollow",
    "openRegularNoFollow", "requireLocation", "observeExclusionRoots",
    "requirePrivateLocalNonoverlap", "createDirectoryExclusive", "createRegularExclusive",
    "readBounded", "appendExact", "syncFile", "syncDirectory", "promoteExclusive",
    "expireAndDrain", "close", "readLedger", "readDeploymentFile", "observePolicySlots",
    "describeExclusionRoots", "openAdmittedSourceSync", "beginScanSync", "readScanWindowSync",
    "closeScanSync", "closeSourceSync", "expireReadOwnerSync", "requireExactDirectoryMembers",
    "acquisitionHeadroomSync",
    "observeNamedPlacementFile", "setNamedPlacementTime", "requireNamedPlacementHash",
    "copyNamedPlacementData", "requireNamedPlacementChildren",
    "observePairedNamedPlacementFile", "stagePairedNamedPlacementFile",
  };
#elif defined(AOS_PUBLICATION_CATALOG_PUBLICATION)
  constexpr std::string_view allowed[] = {
    "component", "componentBytes", "observeAt", "observe", "openDirectoryNoFollow",
    "openRegularNoFollow", "requireLocation", "observeExclusionRoots",
    "requirePrivateLocalNonoverlap", "createDirectoryExclusive", "createRegularExclusive",
    "readBounded", "writeExact", "appendExact", "syncFile", "syncDirectory", "promoteExclusive",
    "replaceHeadGuarded", "expireAndDrain", "close", "readLedger", "readDeploymentFile",
    "observePolicySlots", "describeExclusionRoots", "openAdmittedSourceSync", "beginScanSync",
    "readScanWindowSync", "closeScanSync", "closeSourceSync", "expireReadOwnerSync",
    "requireExactDirectoryMembers", "acquisitionHeadroomSync", "observeNamedPlacementFile",
    "requireNamedPlacementHash", "requireNamedPlacementChildren", "observePairedNamedPlacementFile",
  };
#elif defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
  constexpr std::string_view allowed[] = {
    "component", "componentBytes", "observeAt", "observe", "openDirectoryNoFollow",
    "openRegularNoFollow", "requireLocation", "observeExclusionRoots",
    "requirePrivateLocalNonoverlap", "readBounded", "close", "readLedger",
    "readDeploymentFile", "observePolicySlots", "describeExclusionRoots",
    "openAdmittedSourceSync", "beginScanSync", "readScanWindowSync", "closeScanSync",
    "closeSourceSync", "expireReadOwnerSync", "requireExactDirectoryMembers",
    "observeNamedPlacementFile", "requireNamedPlacementHash", "requireNamedPlacementChildren",
    "observePairedNamedPlacementFile",
  };
#elif defined(AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN)
  constexpr std::string_view allowed[] = {
    "resolveAccountAnchor", "component", "componentBytes", "observeAt", "observe",
    "openDirectoryNoFollow", "openRegularNoFollow", "requireLocation",
    "observeExclusionRoots", "requirePrivateLocalNonoverlap",
    "beginIntervalUnderHeldGate", "createDirectoryExclusive", "createRegularExclusive",
    "readBounded", "writeExact", "appendExact", "syncFile", "syncDirectory",
    "promoteExclusive", "expireAndDrain", "close", "readLedger", "readDeploymentFile",
    "observePolicySlots", "describeExclusionRoots", "bindSourceSync", "beginScanSync",
    "readScanWindowSync", "closeScanSync", "closeSourceSync", "expireReadOwnerSync",
    "acquisitionHeadroomSync",
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
    "createPayloadExclusiveSync", "openPayloadSync", "observePayloadSync", "copyDataSync",
    "createAliasSync", "restoreMetadataEpochSync", "closePayloadSync", "payloadBarrierSync",
    "openAdmittedSourceSync",
#endif
  };
#endif
#if defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION) || defined(AOS_PUBLICATION_CATALOG_VERIFICATION) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_PLAN)
  const std::string_view method = operations[operation];
  if (std::find(std::begin(allowed), std::end(allowed), method) == std::end(allowed))
    fail("unsupported-host");
#endif
  switch (operation) {
    case 0: return anchorValue(env, resolveAnchor());
    case 1: {
      auto raw = bytes(env, input); std::string value(raw.begin(), raw.end()); component(value);
      return wrap(env, std::make_shared<std::string>(value), nameTag);
    }
    case 2: { auto value = name(env, input); return byteArray(env, std::vector<uint8_t>(value.begin(), value.end())); }
    case 3: {
      auto parent = directory(env, input); auto raw = name(env, args[1]); guard(parent);
      struct stat entry;
      auto result = object(env);
      if (fstatat(parent->descriptor.fd, raw.c_str(), &entry, AT_SYMLINK_NOFOLLOW) < 0) {
        if (errno != ENOENT) syscallResult(-1);
        put(env, result, "kind", text(env, "absent")); return result;
      }
      if (!S_ISDIR(entry.st_mode) && (!S_ISREG(entry.st_mode) || entry.st_nlink != 1)) fail("unsafe-ancestry");
      int fd = openat(parent->descriptor.fd, raw.c_str(), O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK | (S_ISDIR(entry.st_mode) ? O_DIRECTORY : 0));
      syscallResult(fd); Descriptor temporary(fd);
      auto observed = inspectFd(fd, true, S_ISDIR(entry.st_mode));
      if (observed.stat.st_dev != entry.st_dev || observed.stat.st_ino != entry.st_ino) fail("identity-changed");
      put(env, result, "kind", text(env, "present")); put(env, result, "observation", observation(env, observed)); return result;
    }
    case 4: return observation(env, guard(handle(env, input)));
    case 5: return wrap(env, openChild(directory(env, input), name(env, args[1]), true, false), handleTag);
    case 6: {
      auto access = string(env, args[2]); if (access != "read" && access != "read-write") fail("unsafe-ancestry");
      return wrap(env, openChild(directory(env, input), name(env, args[1]), false, access == "read-write"), handleTag);
    }
    case 7: {
      auto expected = identity(env, get(env, input, "object"));
      auto target = openChild(directory(env, get(env, input, "parent")), name(env, get(env, input, "name")), expected.kind == "directory", false);
      requireIdentity(target->object, expected); return observation(env, guard(target));
    }
    case 8: {
      auto paths = get(env, input, "requiredRepositoryAndSourcePaths"); uint32_t length;
      check(napi_get_array_length(env, paths, &length)); if (length > 64) fail("unsafe-ancestry");
      std::vector<std::string> required;
      for (uint32_t i = 0; i < length; ++i) { napi_value path; check(napi_get_element(env, paths, i, &path)); auto raw = bytes(env, path); required.emplace_back(raw.begin(), raw.end()); }
      return wrap(env, observeExclusions(anchor(env, get(env, input, "anchor")), required), exclusionsTag);
    }
    case 9: requireNonoverlap(anchor(env, get(env, input, "anchor")), directory(env, get(env, input, "namespace")), unwrap<Exclusions>(env, get(env, input, "exclusions"), exclusionsTag)); return undefined(env);
    case 10: {
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
      fail("unsupported-host");
#else
      auto value = anchor(env, input); guard(value->directory); recheckExclusions(value);
      auto result = std::make_shared<Interval>(); result->anchor = value; return wrap(env, result, intervalTag);
#endif
    }
    case 11: case 12: return wrap(env, createChild(interval(env, input), directory(env, get(env, input, "parent")), name(env, get(env, input, "name")), operation == 11), handleTag);
    case 13: {
      auto file = regular(env, get(env, input, "file")); auto maximum = size(env, get(env, input, "maximumBytes"));
      auto exact = get(env, input, "exactLength"); napi_valuetype type; check(napi_typeof(env, exact, &type));
      auto length = type == napi_undefined ? checkedLength(guard(file).stat.st_size) : size(env, exact);
      return byteArray(env, readExact(file, maximum, length));
    }
    case 14: case 15: writeExact(interval(env, input), regular(env, get(env, input, "file")), bytes(env, get(env, input, "bytes")), identity(env, get(env, input, "expectedObject")), operation == 15, operation == 15 ? offset(env, get(env, input, "expectedLength")) : 0); return undefined(env);
    case 16: sync(interval(env, input), regular(env, get(env, input, "file"))); return undefined(env);
    case 17: sync(interval(env, input), directory(env, get(env, input, "directory"))); return undefined(env);
    case 18: promote(interval(env, input), directory(env, get(env, input, "sourceParent")), name(env, get(env, input, "sourceName")), directory(env, get(env, input, "destinationParent")), name(env, get(env, input, "destinationName")), identity(env, get(env, input, "expectedObject")), true); return undefined(env);
    case 19: case 26: {
      auto owner = interval(env, input); auto parent = directory(env, get(env, input, "parent"));
      auto temporaryName = name(env, get(env, input, "temporaryName")), headName = name(env, get(env, input, "headName"));
      auto temporaryObject = identity(env, get(env, input, "temporaryObject"));
      auto expected = get(env, input, "expectedHead"); auto kind = string(env, get(env, expected, "kind"));
      if (kind == "present") {
        auto oldObject = identity(env, get(env, expected, "object"));
        if (operation == 26) replaceSelector(owner, parent, temporaryName, temporaryObject, headName, &oldObject, bytes(env, get(env, expected, "bytes")), name(env, get(env, input, "historyName")));
        else replaceHead(owner, parent, temporaryName, temporaryObject, headName, &oldObject, bytes(env, get(env, expected, "bytes")));
      } else if (kind == "absent") {
        if (operation == 26) replaceSelector(owner, parent, temporaryName, temporaryObject, headName, nullptr, {}, name(env, get(env, input, "historyName")));
        else replaceHead(owner, parent, temporaryName, temporaryObject, headName, nullptr, {});
      }
      else fail("unsafe-ancestry");
      return undefined(env);
    }
    case 20: {
      auto owner = unwrap<Interval>(env, input, intervalTag);
      try { checkpoint("before-expiry"); expireSources(owner); } catch (...) { owner->active = false; throw; }
      owner->active = false;
      checkpoint("after-expiry"); checkpoint("after-drain"); return undefined(env);
    }
    case 21: closeHandle(handle(env, input)); return undefined(env);
    case 22: {
      auto file = regular(env, get(env, input, "file"));
      auto kind = string(env, get(env, input, "kind"));
      std::shared_ptr<LedgerReadSnapshot> snapshot;
      napi_value token;
      size_t position = 0;
      if (kind == "first" || kind == "slice") {
        snapshot = startLedgerRead(file);
        snapshot->environment = env;
        token = wrap(env, snapshot, snapshotTag);
      } else if (kind == "next") {
        token = get(env, input, "snapshot");
        snapshot = unwrap<LedgerReadSnapshot>(env, token, snapshotTag);
        if (snapshot->environment != env) fail("unsafe-ancestry");
        position = offset(env, get(env, input, "offset"));
      } else fail("unsafe-ancestry");
      auto data = kind == "slice"
        ? readLedgerSlice(snapshot, file, offset(env, get(env, input, "offset")),
                          offset(env, get(env, input, "length")))
        : readLedgerWindow(snapshot, file, position);
      auto result = object(env);
      put(env, result, "snapshot", token);
      put(env, result, "totalLength", number(env, snapshot->totalLength));
      put(env, result, "bytes", byteArray(env, data));
      return result;
    }
    case 23: {
      auto raw = bytes(env, get(env, input, "locator"));
#ifdef AOS_PUBLICATION_CATALOG_GENESIS
      if (base64(raw.data(), raw.size()) != AOS_PUBLICATION_CATALOG_GENESIS_DEPLOYMENT_LOCATOR)
        fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
      if (base64(raw.data(), raw.size()) != AOS_PUBLICATION_CATALOG_NAMED_DEPLOYMENT_LOCATOR)
        fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_PUBLICATION)
      if (base64(raw.data(), raw.size()) != AOS_PUBLICATION_CATALOG_PUBLICATION_DEPLOYMENT_LOCATOR)
        fail("unsafe-ancestry");
#elif defined(AOS_PUBLICATION_CATALOG_VERIFICATION)
      if (base64(raw.data(), raw.size()) != AOS_PUBLICATION_CATALOG_VERIFICATION_DEPLOYMENT_LOCATOR)
        fail("unsafe-ancestry");
#endif
      auto value = readDeploymentFile(anchor(env, get(env, input, "anchor")), std::string(raw.begin(), raw.end()));
      auto result = object(env);
      put(env, result, "bytes", byteArray(env, value.bytes)); put(env, result, "path", pathValue(env, value.path));
      return result;
    }
    case 24: {
      auto slots = get(env, input, "slots"); uint32_t length;
      check(napi_get_array_length(env, slots, &length)); if (length > 64) fail("unsafe-ancestry");
      std::vector<std::pair<std::string, std::string>> paths;
      for (uint32_t i = 0; i < length; ++i) {
        napi_value slot; check(napi_get_element(env, slots, i, &slot));
        auto enclosure = bytes(env, get(env, slot, "enclosure")), source = bytes(env, get(env, slot, "snapshot"));
        paths.emplace_back(std::string(enclosure.begin(), enclosure.end()), std::string(source.begin(), source.end()));
      }
      auto values = observePolicySlots(anchor(env, get(env, input, "anchor")), paths);
      napi_value result; check(napi_create_array_with_length(env, values.size(), &result));
      for (size_t i = 0; i < values.size(); ++i) {
        auto slot = object(env); put(env, slot, "enclosure", pathValue(env, values[i].first)); put(env, slot, "snapshot", pathValue(env, values[i].second)); check(napi_set_element(env, result, i, slot));
      }
      return result;
    }
    case 25: {
      auto value = anchor(env, input); guard(value->directory); recheckExclusions(value);
      auto result = object(env); napi_value roots; check(napi_create_array_with_length(env, value->exclusions->paths.size(), &roots));
      for (size_t i = 0; i < value->exclusions->paths.size(); ++i) {
        const auto& path = value->exclusions->paths[i]; auto root = object(env);
        put(env, root, "locatorBase64", text(env, base64(path.path.data(), path.path.size()))); put(env, root, "resolvedLocatorBase64", text(env, base64(path.resolved.data(), path.resolved.size()))); put(env, root, "signature", text(env, path.signature));
        napi_value absent; check(napi_get_boolean(env, path.absent, &absent)); put(env, root, "absent", absent);
        napi_value chain; check(napi_create_array_with_length(env, path.ancestry.size(), &chain));
        for (size_t j = 0; j < path.ancestry.size(); ++j) check(napi_set_element(env, chain, j, identity(env, path.ancestry[j])));
        put(env, root, "ancestry", chain); check(napi_set_element(env, roots, i, root));
      }
      put(env, result, "roots", roots); put(env, result, "cloudChildren", text(env, value->exclusions->cloudChildren)); return result;
    }
    case 27: return wrap(env, bindSource(anchor(env, get(env, input, "owner")), offset(env, get(env, input, "policyIndex"))), sourceTag);
    case 28: {
      const auto envelope = directory(env, get(env, input, "envelope"));
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
      if (!enrolledAcquisitionDescendant(envelope)) fail("unsafe-ancestry");
#endif
      auto value = createPayload(interval(env, input), envelope, optionalPayload(env, get(env, input, "parent")), name(env, get(env, input, "name")), string(env, get(env, input, "kind")), [&] { auto target = bytes(env, get(env, input, "target")); return std::string(target.begin(), target.end()); }(), string(env, get(env, input, "scope")));
      return wrap(env, value, payloadTag);
    }
    case 29: {
      const auto envelope = directory(env, get(env, input, "envelope"));
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
      if (!enrolledAcquisitionDescendant(envelope)) fail("unsafe-ancestry");
#endif
      bool writable;
      check(napi_get_value_bool(env, get(env, input, "writable"), &writable));
      return wrap(env, openPayload(interval(env, input), envelope, optionalPayload(env, get(env, input, "parent")), name(env, get(env, input, "name")), identity(env, get(env, input, "expected")), string(env, get(env, input, "scope")), writable), payloadTag);
    }
    case 30: { auto p = payload(env, input); guardPayload(p); return identity(env, p->object); }
    case 31: copyPayloadData(source(env, get(env, input, "source")), offset(env, get(env, input, "ordinal")), payload(env, get(env, input, "payload")), offset(env, get(env, input, "length")), string(env, get(env, input, "sha256"))); return undefined(env);
    case 32: createPayloadAlias(payload(env, get(env, input, "leader")), payload(env, get(env, input, "parent")), name(env, get(env, input, "name"))); return undefined(env);
    case 33: {
      const auto replay = metadataReplay(env, get(env, input, "replay"));
      auto values = restorePayloadMetadata(source(env, get(env, input, "source")), offset(env, get(env, input, "ordinal")), payload(env, get(env, input, "payload")), identity(env, get(env, input, "before")), identity(env, get(env, input, "after")), replay);
      napi_value result; check(napi_create_array_with_length(env, values.size(), &result));
      for (size_t i = 0; i < values.size(); ++i) {
        auto row = object(env); put(env, row, "operation", text(env, values[i].operation));
        napi_value rc; check(napi_create_int32(env, values[i].returnCode, &rc)); put(env, row, "returnCode", rc);
        put(env, row, "nativeErrno", number(env, values[i].nativeErrno)); put(env, row, "observedIdentity", identity(env, values[i].object));
        put(env, row, "readbackDigest", text(env, values[i].readbackDigest)); check(napi_set_element(env, result, i, row));
      }
      return result;
    }
    case 34: {
      auto cap = get(env, input, "capability"); bool isSource = false, isPayload = false;
      check(napi_check_object_type_tag(env, cap, &sourceTag, &isSource)); check(napi_check_object_type_tag(env, cap, &payloadTag, &isPayload));
      std::shared_ptr<Scan> scan;
      if (isSource) scan = beginSourceScan(source(env, cap));
      else if (isPayload) scan = beginPayloadScan(payload(env, cap));
      else { auto admitted = unwrap<AdmittedRead>(env, cap, admittedTag); scan = beginAdmittedScan(admitted->envelope, admitted->root); }
      return wrap(env, scan, scanTag);
    }
    case 35: {
      auto scan = unwrap<Scan>(env, get(env, input, "cursor"), scanTag);
      auto data = scanWindow(scan, offset(env, get(env, input, "maximumBytes")));
      auto result = object(env);
      if (!data.empty()) { put(env, result, "kind", text(env, "window")); put(env, result, "bytes", byteArray(env, data)); }
      else {
        put(env, result, "kind", text(env, "complete")); put(env, result, "byteLength", text(env, std::to_string(scan->totalBytes)));
        auto hash = scan->totalHash; unsigned char digest[32]; CC_SHA256_Final(digest, &hash); const char* hex = "0123456789abcdef"; std::string value; for (auto b : digest) { value += hex[b >> 4]; value += hex[b & 15]; }
        put(env, result, "sha256", text(env, value));
      }
      return result;
    }
    case 36: closeScan(unwrap<Scan>(env, get(env, input, "cursor"), scanTag)); return undefined(env);
    case 37: closeSource(source(env, input)); return undefined(env);
    case 38: closePayload(payload(env, input)); return undefined(env);
    case 39: payloadBarrier(payload(env, get(env, input, "payload")), string(env, get(env, input, "side")) == "parent"); return undefined(env);
    case 40: {
      auto envelope = directory(env, get(env, input, "envelope")); auto root = identity(env, get(env, input, "root"));
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
      if (!enrolledAcquisitionDescendant(envelope)) fail("unsafe-ancestry");
#endif
      auto scan = beginAdmittedScan(envelope, root); closeScan(scan);
      auto value = std::make_shared<AdmittedRead>(); value->envelope = envelope; value->root = root;
      return wrap(env, value, admittedTag);
    }
    case 41: expireReadOwner(anchor(env,input)); return undefined(env);
    case 42: {
      const auto result = acquisitionHeadroom(
        anchor(env, get(env, input, "owner")),
        directory(env, get(env, input, "destination")),
        regular(env, get(env, input, "ledger")),
        offset(env, get(env, input, "additionalDescriptors")),
        capacityBytes(env, get(env, input, "destinationBytes")),
        capacityBytes(env, get(env, input, "ledgerBytes")));
      if (result == AcquisitionHeadroom::descriptors) return text(env, "descriptors");
      if (result == AcquisitionHeadroom::space) return text(env, "space");
      return text(env, "available");
    }
    case 43: {
      const auto parent = directory(env, get(env, input, "parent"));
      const auto entries = get(env, input, "members");
      uint32_t count;
      check(napi_get_array_length(env, entries, &count));
      if (count > maximumExactDirectoryMembers) fail("capacity-exhausted");
      std::vector<std::shared_ptr<Handle>> members;
      for (uint32_t index = 0; index < count; ++index) {
        napi_value entry;
        check(napi_get_element(env, entries, index, &entry));
        members.push_back(handle(env, entry));
      }
      requireExactDirectoryMembers(parent, members);
      return undefined(env);
    }
    case 44: {
      return namedPlacementObservation(env, observeNamedPlacementFile(regular(env, input)));
    }
    case 45: {
      setNamedPlacementTime(interval(env, input), regular(env, get(env, input, "file")),
          identity(env, get(env, input, "expectedObject")),
          namedPlacementTime(env, input));
      return undefined(env);
    }
    case 46: {
      requireNamedPlacementHash(regular(env, get(env, input, "file")),
          offset(env, get(env, input, "length")), string(env, get(env, input, "sha256")));
      return undefined(env);
    }
    case 47: {
      copyNamedPlacementData(interval(env, input),
          namedPlacementDonor(env, get(env, input, "source")),
          regular(env, get(env, input, "file")),
          identity(env, get(env, input, "expectedObject")), offset(env, get(env, input, "length")),
          string(env, get(env, input, "sha256")));
      return undefined(env);
    }
    case 48: {
      const auto parent = directory(env, get(env, input, "parent"));
      const auto entries = get(env, input, "children");
      uint32_t count;
      check(napi_get_array_length(env, entries, &count));
      if (count > maximumNamedPlacementChildren) fail("capacity-exhausted");
      std::vector<std::pair<std::string, Identity>> children;
      children.reserve(count);
      for (uint32_t index = 0; index < count; ++index) {
        napi_value entry;
        check(napi_get_element(env, entries, index, &entry));
        children.emplace_back(name(env, get(env, entry, "name")),
                              identity(env, get(env, entry, "object")));
      }
      requireNamedPlacementChildren(parent, children);
      return undefined(env);
    }
    case 49: {
      return namedPlacementObservation(env, observePairedNamedPlacementFile(
          regular(env, get(env, input, "file")), identity(env, get(env, input, "expectedObject")),
          offset(env, get(env, input, "length")), string(env, get(env, input, "sha256")),
          string(env, get(env, input, "modifiedNs")),
          namedPlacementAttribute(env, input, "quarantine"),
          namedPlacementAttribute(env, input, "lastUse")));
    }
    case 50: {
      return number(env, stagePairedNamedPlacementFile(
          interval(env, input), namedPlacementDonor(env, get(env, input, "source")),
          regular(env, get(env, input, "file")), identity(env, get(env, input, "expectedObject")),
          offset(env, get(env, input, "length")), string(env, get(env, input, "sha256")),
          namedPlacementTime(env, input), offset(env, get(env, input, "targetGid")),
          namedPlacementAttribute(env, input, "quarantine"),
          namedPlacementAttribute(env, input, "lastUse")));
    }
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
    case 51: {
      return number(env, preserveFixtureNamedPlacementMetadata(
          interval(env, input), namedPlacementDonor(env, get(env, input, "source")),
          regular(env, get(env, input, "file")), identity(env, get(env, input, "expectedObject")),
          offset(env, get(env, input, "length")), string(env, get(env, input, "sha256")),
          string(env, get(env, input, "modifiedNs")), offset(env, get(env, input, "targetGid")),
          namedPlacementAttribute(env, input, "quarantine"),
          namedPlacementAttribute(env, input, "lastUse")));
    }
#endif
    default: fail("io");
  }
}
napi_value dispatch(napi_env env, napi_callback_info info) {
  size_t argc = 3; napi_value args[3]; void* data;
  napi_get_cb_info(env, info, &argc, args, nullptr, &data);
  size_t operation = reinterpret_cast<uintptr_t>(data);
  try {
    ActiveCall active;
    const size_t arities[] = {0,1,1,2,1,2,3,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
      1,
#endif
    };
    static_assert(sizeof arities / sizeof *arities == sizeof operations / sizeof *operations);
    if (argc != arities[operation]) fail("unsafe-ancestry");
    napi_value value = invoke(env, operation, argc, args);
    if (operation == 2) return value;
    napi_value result = object(env); put(env, result, "kind", text(env, "ok")); put(env, result, "value", value); return result;
  } catch (const std::exception& error) {
    bool pending = false; napi_is_exception_pending(env, &pending);
    if (pending) { napi_value ignored; napi_get_and_clear_last_exception(env, &ignored); }
    if (operation == 2) { napi_throw_type_error(env, nullptr, "Invalid native raw component"); return nullptr; }
    auto* failure = dynamic_cast<const Failure*>(&error);
    napi_value result = object(env); put(env, result, "kind", text(env, "native-failure")); put(env, result, "code", text(env, failure ? failure->code : "io")); put(env, result, "operation", text(env, operations[operation])); return result;
  }
}
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
thread_local napi_ref fixtureHookReference = nullptr;
napi_value setFixtureCheckpoint(napi_env env, napi_callback_info info) {
  size_t argc = 1; napi_value callback;
  check(napi_get_cb_info(env, info, &argc, &callback, nullptr, nullptr));
  if (fixtureHookReference) { check(napi_delete_reference(env, fixtureHookReference)); fixtureHookReference = nullptr; }
  checkpointHook = {};
  napi_valuetype type; check(napi_typeof(env, callback, &type));
  if (type == napi_function) {
    check(napi_create_reference(env, callback, 1, &fixtureHookReference));
    checkpointHook = [env](const char* edge) {
      napi_value callback, ignored;
      check(napi_get_reference_value(env, fixtureHookReference, &callback));
      napi_value argument = text(env, edge);
      if (napi_call_function(env, undefined(env), callback, 1, &argument, &ignored) != napi_ok) fail("io");
    };
  }
  return undefined(env);
}
#endif
#if defined(AOS_PUBLICATION_CATALOG_PROBE) && !defined(AOS_PUBLICATION_CATALOG_LOCK)
napi_value externalCatalogProbe(napi_env env, napi_callback_info info) {
  try {
    size_t count = 1;
    napi_value argument;
    check(napi_get_cb_info(env, info, &count, &argument, nullptr, nullptr));
    if (count) fail("unsafe-ancestry");
    ActiveCall active;
    probeExternalCatalog();
    return text(env, "empty");
  } catch (const Failure& error) {
    napi_throw_error(env, nullptr, error.what());
    return nullptr;
  } catch (...) {
    napi_throw_error(env, nullptr, "external catalog observation failed");
    return nullptr;
  }
}
#endif
#ifdef AOS_PUBLICATION_CATALOG_LOCK
const napi_type_tag externalCatalogLockTag = {0x0f98539568b0340b, 0x5bc55a97e94e371a};
napi_value externalCatalogLock(napi_env env, napi_callback_info info) {
  try {
    size_t count = 1;
    napi_value argument;
    void* release;
    check(napi_get_cb_info(env, info, &count, &argument, nullptr, &release));
    ActiveCall active;
    if (release) {
      if (count != 1) fail("unsafe-ancestry");
      releaseExternalCatalogLock(unwrap<ExternalCatalogLock>(env, argument, externalCatalogLockTag));
      return undefined(env);
    }
    if (count) fail("unsafe-ancestry");
    return wrap(env, acquireExternalCatalogLock(), externalCatalogLockTag);
  } catch (const Failure& error) {
    napi_throw_error(env, nullptr, error.what());
    return nullptr;
  } catch (...) {
    napi_throw_error(env, nullptr, "external-lock-unavailable");
    return nullptr;
  }
}
#endif
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
napi_value externalBootstrapClaim(napi_env env, const std::shared_ptr<Handle>& parent,
                                 const std::shared_ptr<Handle>& handle, const char* name) {
  auto result = observation(env, guard(handle));
  auto location = object(env);
  put(env, location, "parent", identity(env, guard(parent).object));
  put(env, location, "rawNameBase64", text(env, base64(name, std::strlen(name))));
  put(env, result, "location", location);
  return result;
}
napi_value externalBootstrapOperation(napi_env env, napi_callback_info info) {
  try {
    size_t count = 3;
    napi_value arguments[3];
    void* advance;
    check(napi_get_cb_info(env, info, &count, arguments, nullptr, &advance));
    if (count != (advance ? 3 : 1)) fail("unsafe-ancestry");
    ActiveCall active;
    const auto lock = unwrap<ExternalCatalogLock>(env, arguments[0], externalCatalogLockTag);
    if (advance) {
#ifdef AOS_PUBLICATION_CATALOG_STARTER_SHA256
      bool complete;
      check(napi_get_value_bool(env, arguments[2], &complete));
      advanceExternalCatalogBootstrap(lock, bytes(env, arguments[1], 512 * 1024), complete);
      return undefined(env);
#else
      fail("unsupported-host");
#endif
    }
    const auto anchor = observeExternalBootstrapAnchor(lock);
    const auto layout = enrolledBootstrapLayout(anchor, false);
    auto result = object(env);
    put(env, result, "anchor", anchorValue(env, anchor));
    put(env, result, "ledger", externalBootstrapClaim(env, anchor->directory, layout.ledger, bootstrapLedgerName));
    put(env, result, "namespace", externalBootstrapClaim(env, anchor->directory, layout.nameSpace, bootstrapNamespaceName));
    put(env, result, "metadataSha256", text(env, bootstrapMetadataSeal(layout)));
    return result;
  } catch (const Failure& error) {
    napi_throw_error(env, nullptr, error.what());
    return nullptr;
  } catch (...) {
    napi_throw_error(env, nullptr, "external-lock-unavailable");
    return nullptr;
  }
}
#endif
#if defined(AOS_PUBLICATION_CATALOG_POLICY_ACTIVE) || defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE) || defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT) || defined(AOS_PUBLICATION_CATALOG_PUBLICATION)
napi_value externalPolicyInterval(napi_env env, napi_callback_info info) {
  try {
    size_t count = 3;
    napi_value args[3];
    check(napi_get_cb_info(env, info, &count, args, nullptr, nullptr));
#if defined(AOS_PUBLICATION_CATALOG_GENESIS) || defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
    if (count != 3) fail("unsafe-ancestry");
#else
    if (count != 2) fail("unsafe-ancestry");
#endif
    ActiveCall active;
    const auto lease = unwrap<ExternalCatalogLock>(env, args[0], externalCatalogLockTag);
#if defined(AOS_PUBLICATION_CATALOG_GENESIS)
    return wrap(env, beginExternalCatalogGenesisInterval(lease, anchor(env, args[1]), string(env, args[2])), intervalTag);
#elif defined(AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT)
    return wrap(env, beginExternalCatalogNamedPlacementInterval(lease, anchor(env, args[1]), string(env, args[2])), intervalTag);
#elif defined(AOS_PUBLICATION_CATALOG_PUBLICATION)
    return wrap(env, beginExternalPublicationInterval(lease, anchor(env, args[1])), intervalTag);
#elif defined(AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE)
    return wrap(env, beginExternalCatalogAcquisitionInterval(lease, anchor(env, args[1])), intervalTag);
#else
    return wrap(env, beginExternalCatalogPolicyInterval(lease, anchor(env, args[1])), intervalTag);
#endif
  } catch (const Failure& error) {
    napi_throw_error(env, nullptr, error.what());
    return nullptr;
  } catch (...) {
    napi_throw_error(env, nullptr, "external-lock-unavailable");
    return nullptr;
  }
}
#endif
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
napi_value externalPublicationPlan(napi_env env, napi_callback_info info) {
  try {
    size_t count = 2;
    napi_value args[2];
    check(napi_get_cb_info(env, info, &count, args, nullptr, nullptr));
    if (count != 2) fail("unsafe-ancestry");
    ActiveCall active;
    const auto token = unwrap<Interval>(env, args[0], intervalTag);
    const auto value = args[1];
    EnrolledPublicationPlan plan;
    plan.generation = string(env, get(env, value, "generation"));
    plan.receipt = string(env, get(env, value, "receipt"));
    plan.headSha256 = string(env, get(env, value, "headSha256"));
    plan.receiptSha256 = string(env, get(env, value, "receiptSha256"));
    const auto files = get(env, value, "controls");
    uint32_t length = 0;
    check(napi_get_array_length(env, files, &length));
    if (length < 1 || length > 64) fail("unsafe-ancestry");
    for (uint32_t i = 0; i < length; ++i) {
      napi_value item;
      check(napi_get_element(env, files, i, &item));
      const auto path = get(env, item, "path");
      uint32_t depth = 0;
      check(napi_get_array_length(env, path, &depth));
      if (depth < 1 || depth > 5) fail("unsafe-ancestry");
      std::vector<std::string> components;
      for (uint32_t j = 0; j < depth; ++j) {
        napi_value entry;
        check(napi_get_element(env, path, j, &entry));
        auto part = string(env, entry);
        component(part);
        components.push_back(std::move(part));
      }
      if (!plan.controls.emplace(std::move(components),
          string(env, get(env, item, "sha256"))).second)
        fail("unsafe-ancestry");
    }
    bindEnrolledPublicationPlan(token, std::move(plan));
    return undefined(env);
  } catch (const Failure& error) {
    napi_throw_error(env, nullptr, error.what());
    return nullptr;
  } catch (...) {
    napi_throw_error(env, nullptr, "external-lock-unavailable");
    return nullptr;
  }
}
#endif
napi_value initialize(napi_env env, napi_value exports) {
  put(env, exports, "nativeBoundaryVersion", number(env, 1));
  put(env, exports, "maximumFileOffset", number(env, maximumFileOffset()));
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
  put(env, exports, "buildKind", text(env, "fixture"));
#else
  put(env, exports, "buildKind", text(env, "production"));
#endif
  for (size_t i = 0; i < sizeof operations / sizeof *operations; ++i) {
    napi_value method; check(napi_create_function(env, operations[i], NAPI_AUTO_LENGTH, dispatch, reinterpret_cast<void*>(i), &method));
    put(env, exports, operations[i], method);
  }
#ifdef AOS_PUBLICATION_FIXTURE_ANCHOR
  napi_value setter;
  check(napi_create_function(env, "setFixtureCheckpoint", NAPI_AUTO_LENGTH, setFixtureCheckpoint, nullptr, &setter));
  put(env, exports, "setFixtureCheckpoint", setter);
  check(napi_add_env_cleanup_hook(env, [](void*) { checkpointHook = {}; fixtureHookReference = nullptr; }, nullptr));
#endif
#ifdef AOS_PUBLICATION_CATALOG_PROBE
  put(env, exports, "externalCatalogEnrollment", text(env, AOS_PUBLICATION_CATALOG_ENROLLMENT));
#ifndef AOS_PUBLICATION_CATALOG_LOCK
  napi_value probe;
  check(napi_create_function(env, "probeExternalCatalog", NAPI_AUTO_LENGTH, externalCatalogProbe, nullptr, &probe));
  put(env, exports, "probeExternalCatalog", probe);
#endif
#endif
#ifdef AOS_PUBLICATION_CATALOG_LOCK
  napi_value acquire, release;
  check(napi_create_function(env, "acquireExternalCatalogLock", NAPI_AUTO_LENGTH, externalCatalogLock, nullptr, &acquire));
  check(napi_create_function(env, "releaseExternalCatalogLock", NAPI_AUTO_LENGTH, externalCatalogLock, reinterpret_cast<void*>(1), &release));
  put(env, exports, "acquireExternalCatalogLock", acquire);
  put(env, exports, "releaseExternalCatalogLock", release);
#endif
#ifdef AOS_PUBLICATION_CATALOG_BOOTSTRAP
  napi_value observeBootstrap;
  check(napi_create_function(env, "observeExternalCatalogBootstrap", NAPI_AUTO_LENGTH, externalBootstrapOperation, nullptr, &observeBootstrap));
  put(env, exports, "observeExternalCatalogBootstrap", observeBootstrap);
#ifdef AOS_PUBLICATION_CATALOG_STARTER_SHA256
  napi_value advanceBootstrap;
  check(napi_create_function(env, "advanceExternalCatalogBootstrap", NAPI_AUTO_LENGTH, externalBootstrapOperation, reinterpret_cast<void*>(1), &advanceBootstrap));
  put(env, exports, "advanceExternalCatalogBootstrap", advanceBootstrap);
#endif
#endif
#ifdef AOS_PUBLICATION_CATALOG_POLICY_ACTIVE
  napi_value policy;
  check(napi_create_function(env, "beginExternalCatalogPolicyInterval", NAPI_AUTO_LENGTH, externalPolicyInterval, nullptr, &policy));
  put(env, exports, "beginExternalCatalogPolicyInterval", policy);
#endif
#ifdef AOS_PUBLICATION_CATALOG_ACQUISITION_WRITE
  napi_value acquisition;
  check(napi_create_function(env, "beginExternalCatalogAcquisitionInterval", NAPI_AUTO_LENGTH, externalPolicyInterval, nullptr, &acquisition));
  put(env, exports, "beginExternalCatalogAcquisitionInterval", acquisition);
#endif
#ifdef AOS_PUBLICATION_CATALOG_GENESIS
  napi_value genesis;
  check(napi_create_function(env, "beginExternalCatalogGenesisInterval", NAPI_AUTO_LENGTH, externalPolicyInterval, nullptr, &genesis));
  put(env, exports, "beginExternalCatalogGenesisInterval", genesis);
#endif
#ifdef AOS_PUBLICATION_CATALOG_NAMED_PLACEMENT
  napi_value named;
  check(napi_create_function(env, "beginExternalCatalogNamedPlacementInterval", NAPI_AUTO_LENGTH, externalPolicyInterval, nullptr, &named));
  put(env, exports, "beginExternalCatalogNamedPlacementInterval", named);
#endif
#ifdef AOS_PUBLICATION_CATALOG_PUBLICATION
  napi_value publicationInterval, publicationPlan;
  check(napi_create_function(env, "beginExternalPublicationInterval", NAPI_AUTO_LENGTH, externalPolicyInterval, nullptr, &publicationInterval));
  check(napi_create_function(env, "bindEnrolledPublicationPlan", NAPI_AUTO_LENGTH, externalPublicationPlan, nullptr, &publicationPlan));
  put(env, exports, "beginExternalPublicationInterval", publicationInterval);
  put(env, exports, "bindEnrolledPublicationPlan", publicationPlan);
#endif
  check(napi_object_freeze(env, exports));
  return exports;
}
}
NAPI_MODULE(NODE_GYP_MODULE_NAME, initialize)
