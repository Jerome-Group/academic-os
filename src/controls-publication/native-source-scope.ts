import { digest } from "./codec.js";
import type {
  AttemptScope,
  Binding,
  Record as NativeRecord,
  Scope,
} from "./generated/native-source-contract-1.js";
import type { Manifest } from "./native-source-framing.js";

export const mechanismDigest = digest({
  encoding: "native-acquisition-mechanism/1",
  dataWindow: 65536,
  scanWindow: 1048576,
  copy: "checked-pread-pwrite-exclusive",
  metadata: "darwin-fcopyfile-exact-acl-fd-epoch/1",
  policy: "darwin-native-provenance-accounted/1",
  sourceStability: "all-observations-except-atime/1",
});
export function copyAttempt(scope: Scope, attemptNumber: number): AttemptScope {
  return {
    ...scope,
    attemptNumber,
    attemptId: digest({ intentDigest: scope.intentDigest, attemptNumber }),
  };
}
export function sourceRowDigest(entry: Manifest["entries"][number]): string {
  const { atimeNs, ...observed } = entry;
  void atimeNs;
  return digest(observed);
}
export function commonClaim(namespace: string, name: string): string {
  return digest({ namespace, nativeDirectory: name });
}
export function payloadClaimId(scope: AttemptScope, ordinal: number): string {
  return digest({ scope, payloadOrdinal: ordinal });
}
export function envelopeClaimId(scope: AttemptScope): string {
  return digest({ scope, envelope: true });
}
export function evidenceClaimId(scope: AttemptScope): string {
  return digest({ scope, evidenceDirectory: true });
}
export const nativeReceiptName = "receipt.json";
export const nativeReceiptStagingNames = [
  "receipt-stage-1",
  "receipt-stage-2",
  "receipt-stage-3",
] as const;
export function bindingFor(
  scope: AttemptScope,
  effect: Binding["effect"],
  location: Binding["location"],
  input: unknown,
  claimId: string,
): Binding {
  const plannedEffectDigest = digest(input);
  return {
    operationId: digest({ scope, effect, location, plannedEffectDigest }),
    effect,
    claimId,
    location,
    plannedEffectDigest,
  };
}

export const acquisitionKinds = new Set<NativeRecord["kind"]>([
  "native-copy-intent",
  "native-stage-reserved",
  "native-strict-claim-bound",
  "native-stage-parent-durable",
  "payload-entry-intent",
  "payload-object-claimed",
  "payload-alias-claimed",
  "payload-entry-parent-durable",
  "payload-effect-intent",
  "payload-effect-durable",
  "payload-metadata-intent",
  "payload-metadata-durable",
  "native-evidence-intent",
  "native-evidence-claimed",
  "native-evidence-durable",
  "native-evidence-sealed",
  "native-preservation-durable",
  "native-promotion-intent",
  "native-promotion-observed",
  "native-promotion-parent-durable",
  "native-receipt-intent",
  "native-receipt-claimed",
  "native-receipt-settled",
  "native-source-admitted",
  "native-attempt-retained",
]);
