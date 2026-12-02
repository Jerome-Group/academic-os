import {
  historyName,
  requireNativeBlobLocation,
} from "./native-blob-history.js";
import { validateAcquisitionHistory } from "./native-source-plan.js";
import { digest, encodePublication, sha256 } from "./codec.js";
import { recover, refuse } from "./failure.js";
import type {
  AttemptScope,
  Binding,
  HostRegistrationIntent,
  OwnedBlob,
  PolicyInstallIntent,
} from "./generated/native-source-contract-1.js";
import type { MixedRecord } from "./schema.js";
import { type PublicationStore, sameLocation, sameObject } from "./store.js";
import { validateNamedPlacementHistory } from "./native-named-placement-history.js";

export type RequestKind =
  | "candidate-reserved"
  | "publication-plan"
  | "native-named-placement-intent"
  | "native-copy-intent"
  | "native-host-deployment-intent"
  | "native-source-policy-install-intent";
export function requestIdentity(
  record: MixedRecord,
): { requestId: string; kind: RequestKind } | undefined {
  switch (record.kind) {
    case "candidate-reserved":
    case "publication-plan":
    case "native-named-placement-intent":
      return { requestId: record.binding.requestId, kind: record.kind };
    case "native-host-deployment-intent":
      return { requestId: record.request.requestId, kind: record.kind };
    case "native-source-policy-install-intent":
    case "native-copy-intent":
      return { requestId: record.scope.requestId, kind: record.kind };
    default:
      return undefined;
  }
}
export function requireRequestOwnership(
  store: Pick<PublicationStore, "mixedRecords">,
  requestId: string,
  kind: RequestKind,
): void {
  const records = store.mixedRecords();
  const priorRecord = records.find(
    (record) => requestIdentity(record)?.requestId === requestId,
  );
  const prior = priorRecord && requestIdentity(priorRecord);
  if (prior) {
    if (prior.kind !== kind)
      refuse(
        "request-conflict",
        "Request identity belongs to another generated or native operation.",
      );
    return;
  }
  const bridge = records.some((record) =>
    record.kind === "native-host-deployment-intent"
      ? requestId === `n${digest(record)}`
      : record.kind === "native-source-policy-install-intent" ||
          record.kind === "native-copy-intent"
        ? requestId === `n${record.scope.intentDigest}`
        : false,
  );
  if (
    bridge ||
    records.some(
      (record) =>
        "requestId" in record &&
        record.requestId === requestId &&
        !(
          record.kind === "directory-claimed" &&
          record.requestId === "bootstrap" &&
          record.attemptId === "bootstrap"
        ),
    )
  )
    refuse(
      "request-conflict",
      "Request identity belongs to retained internal work.",
    );
  if (
    kind.startsWith("native-") &&
    records.filter(
      (record) =>
        record.kind === "native-host-deployment-intent" ||
        record.kind === "native-source-policy-install-intent" ||
        record.kind === "native-copy-intent",
    ).length >= 4096
  )
    refuse("invalid-controls", "Native request catalog exceeds 4096 requests.");
}
export function requireNativeBridge(
  store: Pick<PublicationStore, "mixedRecords">,
  intentDigest: string,
): void {
  const bridge = `n${intentDigest}`;
  if (
    store
      .mixedRecords()
      .some(
        (record) =>
          requestIdentity(record)?.requestId === bridge ||
          ("requestId" in record && record.requestId === bridge),
      )
  )
    refuse(
      "request-conflict",
      "Native bridge identity collides with retained request ownership.",
    );
}
export function requireRecordAdmission(
  store: Pick<PublicationStore, "mixedRecords">,
  record: MixedRecord,
): void {
  const identity = requestIdentity(record);
  if (!identity) return;
  requireRequestOwnership(store, identity.requestId, identity.kind);
  if (
    store
      .mixedRecords()
      .some((row) => requestIdentity(row)?.requestId === identity.requestId)
  )
    refuse("request-conflict", "Request already has a durable intent.");
  if (record.kind === "native-host-deployment-intent")
    requireNativeBridge(store, digest(record));
  if (
    record.kind === "native-source-policy-install-intent" ||
    record.kind === "native-copy-intent"
  )
    requireNativeBridge(store, record.scope.intentDigest);
}

function requireFact(value: unknown, message: string): asserts value {
  if (!value) recover("journal-recovery-required", message);
}
export function attemptScope(
  intent: PolicyInstallIntent | HostRegistrationIntent,
  attemptNumber: number,
): AttemptScope {
  const intentDigest =
    "scope" in intent ? intent.scope.intentDigest : digest(intent);
  return {
    requestId:
      "scope" in intent ? intent.scope.requestId : intent.request.requestId,
    intentDigest,
    candidateId:
      "scope" in intent
        ? intent.scope.candidateId
        : `deployment:${digest(intent.registration)}`,
    attemptNumber,
    attemptId: digest({ intentDigest, attemptNumber }),
  };
}
export function operationBinding(
  scope: AttemptScope,
  effect: Binding["effect"],
  location: Binding["location"],
  plannedEffectDigest: string,
  claimId = digest({ scope, effect, location }),
): Binding {
  return {
    operationId: digest({ scope, effect, location, plannedEffectDigest }),
    effect,
    claimId,
    location,
    plannedEffectDigest,
  };
}

export function validateMixedHistory(store: PublicationStore): void {
  const acquisition = validateAcquisitionHistory(store);
  const events = new Map<string, MixedRecord>();
  const intents = new Map<
    string,
    PolicyInstallIntent | HostRegistrationIntent
  >();
  const rows = new Map<string, string>();
  const attempts = new Set<string>();
  const requestOwners = new Map<string, string>();
  const installationPredecessors = new Map<
    string,
    { prior: OwnedBlob | null; priorGeneration: OwnedBlob | null }
  >();
  let selected: { selector: OwnedBlob; generation: OwnedBlob } | undefined;
  let registration: OwnedBlob | null = null;
  let count = 0;
  let hasNamedPlacement = false;
  const same = (a: unknown, b: unknown) => digest(a) === digest(b);
  const knownBlobs = new Map<string, OwnedBlob>();
  const physicalClaims = new Map<string, string>();
  const owned = (blob: OwnedBlob) => {
    const known = knownBlobs.get(blob.claim.claimId);
    requireNativeBlobLocation(
      store,
      blob,
      { current: known === undefined },
      events.values(),
    );
    requireFact(
      !known || same(known, blob),
      "Native physical claim was rebound.",
    );
    const physicalKey = digest(blob.claim.object);
    const priorClaim = physicalClaims.get(physicalKey);
    requireFact(
      !priorClaim || priorClaim === blob.claim.claimId,
      "One native physical object has multiple full claim identifiers.",
    );
    knownBlobs.set(blob.claim.claimId, blob);
    physicalClaims.set(physicalKey, blob.claim.claimId);
  };
  for (const record of store.mixedRecords()) {
    const recordDigest = store.recordDigest(record);
    const requestId = requestIdentity(record)?.requestId;
    if (requestId !== undefined) {
      requireFact(
        !requestOwners.has(requestId),
        "A request identity has multiple generated or native owners.",
      );
      requestOwners.set(requestId, record.kind);
    }
    if (record.schemaVersion === 1) {
      events.set(recordDigest, record);
      continue;
    }
    if (record.schemaVersion === 3) {
      hasNamedPlacement = true;
      continue;
    }
    if (acquisition.has(recordDigest)) {
      if (record.kind === "native-copy-intent")
        requireFact(
          ++count <= 4096,
          "Native request catalog exceeds 4096 requests.",
        );
      continue;
    }
    if (
      record.kind === "native-host-deployment-intent" ||
      record.kind === "native-source-policy-install-intent"
    ) {
      requireFact(
        ++count <= 4096,
        "Native request catalog exceeds 4096 requests.",
      );
      const key =
        record.kind === "native-host-deployment-intent"
          ? recordDigest
          : record.scope.intentDigest;
      requireFact(!intents.has(key), "Native intent identity is duplicated.");
      requireFact(
        record.reservation.maximumAttempts === 3,
        "Native request does not reserve three attempts.",
      );
      if (record.kind === "native-host-deployment-intent") {
        requireFact(
          same(record.expectedPriorRegistration, registration) &&
            record.request.expectedPriorRegistration ===
              (registration?.sha256 ?? null),
          "Host registration expected predecessor differs from retained history.",
        );
        requireFact(
          record.request.namedPlacementApprovalSpkiHex ===
            record.registration.namedPlacementApprovalSpkiHex,
          "Host registration approval pin differs from its retained request.",
        );
      } else
        requireFact(
          record.planned.sha256 === digest(record.policy) &&
            record.planned.byteLength ===
              String(encodePublication(record.policy).byteLength) &&
            record.policy.releaseDigest === record.releaseDigest,
          "Policy intent bytes or release binding differs.",
        );
      intents.set(key, record);
    } else if (record.kind === "native-host-deployment-settled") {
      const prior = events.get(record.intentDigest);
      requireFact(
        prior?.kind === "native-host-deployment-intent",
        "Host registration settlement has no intent.",
      );
      requireFact(
        record.registration.sha256 === digest(prior.registration),
        "Host registration bytes differ from intent.",
      );
      owned(record.registration);
      registration = record.registration;
    } else if ("scope" in record && record.kind !== "native-copy-intent") {
      const intent = intents.get(record.scope.intentDigest);
      requireFact(intent, "Native record has no preceding intent.");
      requireFact(
        same(record.scope, attemptScope(intent, record.scope.attemptNumber)),
        "Native attempt or intent scope differs.",
      );
      if (record.kind === "native-stage-reserved") {
        requireFact(
          !attempts.has(record.scope.attemptId),
          "Native attempt reservation is duplicated.",
        );
        attempts.add(record.scope.attemptId);
      } else
        requireFact(
          attempts.has(record.scope.attemptId),
          "Native operation lacks an attempt reservation.",
        );
      if ("binding" in record) {
        const expected = operationBinding(
          record.scope,
          record.binding.effect,
          record.binding.location,
          record.binding.plannedEffectDigest,
          record.binding.claimId,
        );
        requireFact(
          same(expected, record.binding),
          "Native operation binding differs from its frozen scope.",
        );
        const key = `${record.scope.attemptId}:${record.binding.operationId}:${record.kind}`;
        requireFact(!rows.has(key), "Native logical operation is duplicated.");
        rows.set(key, recordDigest);
      }
      switch (record.kind) {
        case "native-stage-reserved":
        case "native-attempt-retained":
          break;
        case "native-selector-move-intent": {
          const source = events.get(record.generatedClaimRecordDigest);
          const parent = events.get(record.binding.location.parentClaimId);
          const selector = [...events.values()].find(
            (value) =>
              value.kind === "native-source-policy-selector-intent" &&
              same(value.scope, record.scope),
          );
          const prior =
            intent.kind === "native-host-deployment-intent"
              ? intent.expectedPriorRegistration
              : selector?.kind === "native-source-policy-selector-intent"
                ? selector.prior
                : undefined;
          const name =
            intent.kind === "native-host-deployment-intent"
              ? "host-deployment.json"
              : "native-source-policy.json";
          requireFact(
            source?.kind === "file-claimed" &&
              parent?.kind === "namespace-claimed",
            "Native selector move lacks its exact generated source and namespace claim.",
          );
          const bytes = encodePublication(
            intent.kind === "native-host-deployment-intent"
              ? intent.registration
              : selector?.kind === "native-source-policy-selector-intent"
                ? {
                    schema: "native-source-policy-selector/1",
                    generation: selector.generation,
                    hostAccountDigest: intent.policy.hostAccountDigest,
                  }
                : null,
          );
          requireFact(
            prior !== undefined &&
              same(prior, record.expectedPrior) &&
              source.requestId === `n${record.scope.intentDigest}` &&
              source.attemptId === `a${record.scope.attemptId}` &&
              source.file.location.rawNameBase64 ===
                Buffer.from(`selector-${record.scope.attemptId}`).toString(
                  "base64",
                ) &&
              sameObject(
                source.file.location.parent,
                parent.namespace.object,
              ) &&
              record.binding.location.rawNameBase64 ===
                Buffer.from(name).toString("base64") &&
              record.binding.effect === "policy-selector" &&
              record.binding.plannedEffectDigest ===
                digest({
                  generatedClaimRecordDigest: record.generatedClaimRecordDigest,
                  expectedPrior: record.expectedPrior,
                }) &&
              source.planned.byteSha256 === sha256(bytes) &&
              source.planned.byteLength === bytes.byteLength,
            "Native selector move source, target, expected predecessor or planned bytes differ.",
          );
          if (record.expectedPrior) owned(record.expectedPrior);
          break;
        }
        case "native-selector-move-observed": {
          const move = events.get(record.moveIntentDigest);
          requireFact(
            move?.kind === "native-selector-move-intent" &&
              same(move.scope, record.scope) &&
              same(move.binding, record.binding),
            "Native selector move observation lacks its exact preceding intent.",
          );
          const source = events.get(move.generatedClaimRecordDigest);
          requireFact(
            source?.kind === "file-claimed" &&
              sameObject(source.file.object, record.object),
            "Native selector move observation differs from its complete source object.",
          );
          if (move.expectedPrior) {
            const archive = {
              parent: source.file.location.parent,
              rawNameBase64: Buffer.from(
                historyName(
                  Buffer.from(
                    move.binding.location.rawNameBase64,
                    "base64",
                  ).toString("utf8"),
                  move.expectedPrior,
                ),
              ).toString("base64"),
            };
            let observed = false;
            for (const event of events.values())
              if (
                event.kind === "promotion-observed" &&
                event.requestId === `n${move.scope.intentDigest}` &&
                event.attemptId === `a${move.scope.attemptId}` &&
                sameObject(event.object, move.expectedPrior.claim.object) &&
                sameLocation(event.from, {
                  parent: source.file.location.parent,
                  rawNameBase64: move.binding.location.rawNameBase64,
                }) &&
                sameLocation(event.to, archive)
              ) {
                observed = true;
                break;
              }
            requireFact(
              observed,
              "Native selector move completed before its exact predecessor archive observation.",
            );
            requireNativeBlobLocation(
              store,
              move.expectedPrior,
              { target: archive },
              events.values(),
            );
          }
          break;
        }
        case "native-source-policy-generation-settled":
          requireFact(
            intent.kind === "native-source-policy-install-intent" &&
              record.policyIntentDigest === digest(intent) &&
              record.blob.sha256 === intent.planned.sha256 &&
              record.blob.byteLength === intent.planned.byteLength &&
              record.blob.evidenceId === intent.planned.evidenceId,
            "Policy generation differs from its intent.",
          );
          requireFact(
            record.blob.claim.claimId === record.binding.claimId &&
              same(record.blob.claim.location, record.binding.location),
            "Policy generation operation claim differs.",
          );
          owned(record.blob);
          break;
        case "native-source-policy-selector-intent": {
          requireFact(
            intent.kind === "native-source-policy-install-intent" &&
              record.policyIntentDigest === digest(intent),
            "Policy selector belongs to another intent.",
          );
          requireFact(
            intent.expectedPriorGeneration ===
              (record.priorGeneration?.sha256 ?? null),
            "Policy selector expected prior generation differs.",
          );
          const original = installationPredecessors.get(
            record.scope.intentDigest,
          ) ?? {
            prior: selected?.selector ?? null,
            priorGeneration: selected?.generation ?? null,
          };
          requireFact(
            same(record.prior, original.prior) &&
              same(record.priorGeneration, original.priorGeneration),
            "Policy selector predecessor physical ownership differs.",
          );
          installationPredecessors.set(record.scope.intentDigest, original);
          const generation = [...events.values()].find(
            (event) =>
              event.kind === "native-source-policy-generation-settled" &&
              same(event.scope, record.scope) &&
              same(event.blob, record.generation),
          );
          requireFact(
            generation,
            "Policy selector has no same-attempt generation settlement.",
          );
          owned(record.generation);
          if (record.prior) owned(record.prior);
          if (record.priorGeneration) owned(record.priorGeneration);
          break;
        }
        case "native-source-policy-selector-settled": {
          const prior = events.get(record.selectorIntentDigest);
          requireFact(
            prior?.kind === "native-source-policy-selector-intent" &&
              same(prior.scope, record.scope) &&
              same(prior.binding, record.binding) &&
              same(prior.generation, record.generation),
            "Policy selector settlement belongs to another attempt or intent.",
          );
          requireFact(
            record.selector.claim.claimId === record.binding.claimId &&
              same(record.selector.claim.location, record.binding.location),
            "Policy selector operation claim differs.",
          );
          owned(record.selector);
          selected = {
            selector: record.selector,
            generation: record.generation,
          };
          break;
        }
        case "native-source-policy-receipt-intent": {
          const prior = events.get(record.selectorSettledDigest);
          requireFact(
            intent.kind === "native-source-policy-install-intent" &&
              prior?.kind === "native-source-policy-selector-settled" &&
              same(prior.scope, record.scope) &&
              same(record.body.scope, record.scope) &&
              same(record.body.generation, prior.generation) &&
              same(record.body.selector, prior.selector) &&
              record.body.policyIntentDigest === digest(intent) &&
              record.body.deploymentDigest ===
                intent.policy.deploymentRegistrationDigest &&
              record.body.releaseDigest === intent.releaseDigest &&
              record.planned.sha256 === digest(record.body) &&
              record.planned.byteLength ===
                String(encodePublication(record.body).byteLength),
            "Policy installation receipt graph differs.",
          );
          break;
        }
        case "native-source-policy-receipt-settled": {
          const prior = events.get(record.receiptIntentDigest);
          requireFact(
            prior?.kind === "native-source-policy-receipt-intent" &&
              same(prior.scope, record.scope) &&
              same(prior.binding, record.binding) &&
              record.blob.sha256 === prior.planned.sha256 &&
              record.blob.byteLength === prior.planned.byteLength,
            "Policy receipt settlement differs.",
          );
          requireFact(
            record.blob.claim.claimId === record.binding.claimId &&
              same(record.blob.claim.location, record.binding.location),
            "Policy receipt operation claim differs.",
          );
          owned(record.blob);
          break;
        }
        default:
          recover(
            "journal-recovery-required",
            "Native record family is not implemented by this release.",
          );
      }
    } else
      recover("journal-recovery-required", "Unsupported native record family.");
    events.set(recordDigest, record);
  }
  for (const blob of knownBlobs.values())
    requireNativeBlobLocation(store, blob);
  if (hasNamedPlacement) validateNamedPlacementHistory(store);
}

export function requirePendingOrder(
  store: PublicationStore,
  input: {
    requestId?: string;
    family?:
      | "host-deployment"
      | "native-policy"
      | "native-copy"
      | "named-placement";
  },
): void {
  validateMixedHistory(store);
  const history = store.mixedRecords();
  const settled = new Set(
    history.flatMap((record) => {
      if (record.kind === "settled") return [`generated:${record.requestId}`];
      if (record.kind === "generated-candidate-admitted")
        return history.flatMap((reservation) =>
          reservation.kind === "candidate-reserved" &&
          digest(reservation.binding) === record.createBindingDigest
            ? [`generated:${reservation.binding.requestId}`]
            : [],
        );
      if (record.kind === "native-host-deployment-settled")
        return [`host-deployment:${record.intentDigest}`];
      if (record.kind === "native-source-policy-receipt-settled")
        return [`native-policy:${record.scope.intentDigest}`];
      if (record.kind === "native-source-admitted")
        return [`native-copy:${record.scope.intentDigest}`];
      if (record.kind === "native-named-placement-settled") {
        const ready = store.recordByDigest(record.readySha256);
        if (ready?.kind === "native-named-placement-ready")
          return [`named-placement:${ready.intentSha256}`];
      }
      return [];
    }),
  );
  const pending = history.flatMap((record) => {
    if (record.kind === "native-named-placement-intent")
      return settled.has(`named-placement:${digest(record)}`)
        ? []
        : [
            {
              family: "named-placement",
              requestId: record.binding.requestId,
              retainedPlanDigest: record.binding.planSha256,
            },
          ];
    if (
      record.kind === "candidate-reserved" ||
      record.kind === "publication-plan"
    )
      return settled.has(`generated:${record.binding.requestId}`)
        ? []
        : [
            {
              family: "generated",
              requestId: record.binding.requestId,
              retainedPlanDigest:
                record.kind === "publication-plan" ? digest(record) : null,
            },
          ];
    if (record.kind === "native-host-deployment-intent")
      return settled.has(`host-deployment:${digest(record)}`)
        ? []
        : [
            {
              family: "host-deployment",
              requestId: record.request.requestId,
              retainedPlanDigest: digest(record),
            },
          ];
    if (record.kind === "native-source-policy-install-intent")
      return settled.has(`native-policy:${record.scope.intentDigest}`)
        ? []
        : [
            {
              family: "native-policy",
              requestId: record.scope.requestId,
              retainedPlanDigest: record.scope.intentDigest,
            },
          ];
    if (record.kind === "native-copy-intent")
      return settled.has(`native-copy:${record.scope.intentDigest}`)
        ? []
        : [
            {
              family: "native-copy",
              requestId: record.scope.requestId,
              retainedPlanDigest: record.scope.intentDigest,
            },
          ];
    return [];
  });
  const first = pending[0];
  if (
    !first ||
    (!input.family && pending.every((record) => record.family === "generated"))
  )
    return;
  if (first.family === input.family && first.requestId === input.requestId)
    return;
  recover(
    "uncertain-publication",
    "Earlier pending work must settle under its original request before this mutation.",
    first.requestId,
    first.retainedPlanDigest,
  );
}
