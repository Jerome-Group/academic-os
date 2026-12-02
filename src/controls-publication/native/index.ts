import { createRequire } from "node:module";
import type { NativeResult, PublicationNative } from "../native-contract.js";

const methods = [
  "acquisitionHeadroomSync",
  "expireReadOwnerSync",
  "openAdmittedSourceSync",
  "bindSourceSync",
  "createPayloadExclusiveSync",
  "openPayloadSync",
  "observePayloadSync",
  "copyDataSync",
  "createAliasSync",
  "restoreMetadataEpochSync",
  "beginScanSync",
  "readScanWindowSync",
  "closeScanSync",
  "closeSourceSync",
  "closePayloadSync",
  "payloadBarrierSync",
  "resolveAccountAnchor",
  "component",
  "componentBytes",
  "observeAt",
  "observe",
  "openDirectoryNoFollow",
  "openRegularNoFollow",
  "requireLocation",
  "observeExclusionRoots",
  "requirePrivateLocalNonoverlap",
  "beginIntervalUnderHeldGate",
  "createDirectoryExclusive",
  "createRegularExclusive",
  "readBounded",
  "readLedger",
  "writeExact",
  "appendExact",
  "syncFile",
  "syncDirectory",
  "promoteExclusive",
  "replaceHeadGuarded",
  "expireAndDrain",
  "close",
  "readDeploymentFile",
  "observePolicySlots",
  "describeExclusionRoots",
  "replaceSelectorGuarded",
] satisfies readonly (keyof PublicationNative)[];

export function isPublicationNative(
  value: unknown,
): value is PublicationNative {
  return (
    typeof value === "object" &&
    value !== null &&
    "nativeBoundaryVersion" in value &&
    value.nativeBoundaryVersion === 1 &&
    "maximumFileOffset" in value &&
    typeof value.maximumFileOffset === "number" &&
    Number.isSafeInteger(value.maximumFileOffset) &&
    value.maximumFileOffset >= 0 &&
    methods.every(
      (method) =>
        method in value && typeof Reflect.get(value, method) === "function",
    )
  );
}

export function loadPublicationNative(): NativeResult<PublicationNative> {
  if (
    process.platform !== "darwin" ||
    Number(process.versions.node.split(".")[0]) < 24
  ) {
    return {
      kind: "native-failure",
      code: "unsupported-host",
      operation: "native-load",
    };
  }
  try {
    const addon: unknown = createRequire(import.meta.url)(
      "./publication-native.node",
    );
    if (
      isPublicationNative(addon) &&
      "buildKind" in addon &&
      addon.buildKind === "production"
    )
      return { kind: "ok", value: addon };
  } catch {
    return {
      kind: "native-failure",
      code: "unsupported-host",
      operation: "native-load",
    };
  }
  return {
    kind: "native-failure",
    code: "unsupported-host",
    operation: "native-load",
  };
}
