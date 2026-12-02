import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { isRecord } from "../conformance/value-shape.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { digest, sha256 } from "./codec.js";
import { PublicationFailure, recover, refuse } from "./failure.js";
import type {
  RecoveryRequired,
  Refused,
} from "./generated/publication-contract-1.js";
import { loadPublicationNative } from "./native/index.js";
import type {
  ExclusionObservation,
  ExternalCatalogLock,
  PublicationNative,
  ValidatedAccountAnchor,
} from "./native-contract.js";
import {
  type RequestKind,
  requirePendingOrder,
  requireRequestOwnership,
  validateMixedHistory,
} from "./native-policy-history.js";
import { publicationRelease, runtimeDirectory } from "./release.js";
import { validatePublicationRecoveryRequestId } from "./schema.js";
import {
  ledgerName,
  namespaceName,
  nativeValue,
  openStore,
  PublicationStore,
} from "./store.js";

export type RuntimeContext = { readonly exclusionPaths: readonly string[] };

async function existingGate(anchorPath: string): Promise<boolean> {
  const journalPath = join(anchorPath, ledgerName);
  const key = createHash("sha256")
    .update(join(anchorPath, ledgerName.toLowerCase()))
    .digest("hex");
  try {
    const ownership = await lstat(join(anchorPath, "journal-ownership"));
    const sidecar = await lstat(
      join(anchorPath, "journal-ownership", `${key}.sqlite`),
    );
    const ledger = await lstat(journalPath);
    const namespace = await lstat(join(anchorPath, namespaceName));
    return (
      ownership.isDirectory() &&
      sidecar.isFile() &&
      ledger.isFile() &&
      namespace.isDirectory()
    );
  } catch {
    return false;
  }
}

type OwnerInput<T> = {
  mutate: boolean;
  bootstrap?: true;
  existingOnly?: true;
  requestId?: string;
  family?:
    | "host-deployment"
    | "native-policy"
    | "native-copy"
    | "named-placement";
  requestKind?: RequestKind;
  completed?: (store: PublicationStore, releaseDigest: string) => T | undefined;
  prepare?: (
    native: PublicationNative,
    anchor: ValidatedAccountAnchor,
    releaseDigest: string,
  ) => ExclusionObservation;
  validateBeforeSync?: (
    store: PublicationStore,
    releaseDigest: string,
  ) => void | false;
  context: RuntimeContext;
  run: (store: PublicationStore, releaseDigest: string) => T;
};

function synchronous<T>(value: T): T {
  if (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    "then" in value &&
    typeof value.then === "function"
  ) {
    if (value instanceof Promise) value.catch(() => undefined);
    recover(
      "uncertain-publication",
      "Owner callbacks must return synchronously.",
    );
  }
  return value;
}

export function withPublicationOwner<T>(input: OwnerInput<T>) {
  return ownerResult(() => runPublicationOwner(input));
}

async function ownerResult<T>(
  run: () => T | Promise<T>,
): Promise<T | Refused | RecoveryRequired> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof PublicationFailure) {
      const result = error.result;
      if (
        result.kind === "recovery-required" &&
        !validatePublicationRecoveryRequestId(result.requestId)
      )
        return {
          ...result,
          requestId: null,
          evidence: [
            ...result.evidence,
            `Request identity outside the publication identifier grammar: ${JSON.stringify(result.requestId)}`,
          ],
        };
      return result;
    }
    return {
      kind: "recovery-required",
      code: "uncertain-publication",
      requestId: null,
      retainedPlanDigest: null,
      evidence: [
        error instanceof Error && error.message.trim()
          ? error.message
          : "Publication failed.",
      ],
    };
  }
}

async function runPublicationOwner<T>(input: OwnerInput<T>): Promise<T> {
  let native: PublicationNative | undefined;
  let anchor: ReturnType<PublicationNative["resolveAccountAnchor"]> | undefined;
  let entered = false;
  try {
    const binding: PublicationNative = nativeValue(loadPublicationNative());
    native = binding;
    const releaseDigest = await publicationRelease();
    anchor = binding.resolveAccountAnchor();
    const observed = nativeValue(anchor);
    let exclusions = nativeValue(
      binding.observeExclusionRoots({
        anchor: observed,
        requiredRepositoryAndSourcePaths: [
          runtimeDirectory,
          ...input.context.exclusionPaths,
        ].map((path) => Buffer.from(path)),
      }),
    );
    if (input.prepare)
      exclusions = input.prepare(binding, observed, releaseDigest);
    if (!input.bootstrap && !(await existingGate(observed.canonicalAnchorPath)))
      refuse(
        "unknown-candidate",
        "This operation requires an existing publication catalog and gate.",
      );
    const result = await withJournalMutationOwner(
      {
        stateRoot: observed.canonicalAnchorPath,
        journalPath: join(observed.canonicalAnchorPath, ledgerName),
        existingOnly: input.existingOnly ?? !input.mutate,
      },
      async () => {
        if (input.prepare)
          exclusions = input.prepare(binding, observed, releaseDigest);
        const interval = input.mutate
          ? nativeValue(binding.beginIntervalUnderHeldGate(observed))
          : null;
        const store = new PublicationStore(
          binding,
          observed,
          exclusions,
          interval,
        );
        entered = true;
        return runHeldStore(
          input,
          store,
          releaseDigest,
          input.bootstrap === true,
        );
      },
    );
    if (result.kind === "refused")
      refuse(
        result.reason === "busy" ? "busy" : "unsafe-namespace",
        result.evidence,
      );
    return result.value.value;
  } finally {
    if (!entered && native && anchor?.kind === "ok")
      nativeValue(native.close(anchor.value.directory));
  }
}

function runHeldStore<T>(
  input: OwnerInput<T>,
  store: PublicationStore,
  releaseDigest: string,
  bootstrap: boolean,
  validateScope?: (store: PublicationStore) => void,
) {
  let completed: { value: T } | undefined;
  try {
    try {
      openStore(
        store,
        bootstrap,
        (loaded) => {
          validateMixedHistory(loaded);
          validateScope?.(loaded);
        },
        (loaded) => {
          const kind =
            input.requestKind ??
            (input.family === "host-deployment"
              ? "native-host-deployment-intent"
              : input.family === "native-policy"
                ? "native-source-policy-install-intent"
                : input.family === "native-copy"
                  ? "native-copy-intent"
                  : input.family === "named-placement"
                    ? "native-named-placement-intent"
                    : undefined);
          if (kind && input.requestId)
            requireRequestOwnership(loaded, input.requestId, kind);
          const value = synchronous(input.completed?.(loaded, releaseDigest));
          if (value !== undefined) {
            completed = { value };
            return false;
          }
          if (input.mutate) requirePendingOrder(loaded, input);
          if (input.validateBeforeSync?.(loaded, releaseDigest) === false)
            return false;
        },
      );
      return {
        kind: "callback-result" as const,
        value: completed
          ? completed.value
          : synchronous(input.run(store, releaseDigest)),
      };
    } finally {
      store.close();
    }
  } catch (error) {
    if (
      error instanceof PublicationFailure &&
      error.result.kind === "recovery-required"
    ) {
      const plan = store
        .records()
        .find(
          (record) =>
            record.kind === "publication-plan" &&
            record.binding.requestId === input.requestId,
        );
      throw new PublicationFailure({
        ...error.result,
        requestId: error.result.requestId ?? input.requestId ?? null,
        retainedPlanDigest:
          error.result.retainedPlanDigest ??
          (plan === undefined ? null : digest(plan)),
      });
    }
    throw error;
  }
}

export interface EnrolledPolicyOwner {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  releaseDigest: string;
  starterSha256: string;
  starterBytes: number;
  registrationRequestId: string;
  policyRequestId: string;
  registrationSeal: string;
  registrationDigest: string;
  slotSeal: string;
  prepare(
    binding: PublicationNative,
    anchor: ValidatedAccountAnchor,
  ): ExclusionObservation;
}

type EnrolledPolicyAction =
  | "registration"
  | "registered-deployment"
  | "source-policy"
  | "signer";

export function enrolledPolicyOwner(
  owner: EnrolledPolicyOwner | undefined,
  action: EnrolledPolicyAction,
): typeof withPublicationOwner {
  return owner
    ? <T>(input: OwnerInput<T>) =>
        ownerResult(() => runEnrolledPolicyOwner(input, owner, action))
    : withPublicationOwner;
}

function runEnrolledPolicyOwner<T>(
  input: OwnerInput<T>,
  authority: EnrolledPolicyOwner,
  action: EnrolledPolicyAction,
): T {
  const { binding, lease, releaseDigest } = authority;
  const raw =
    "externalCatalogEnrollment" in binding
      ? binding.externalCatalogEnrollment
      : undefined;
  const enrollment: unknown =
    typeof raw === "string" ? JSON.parse(raw) : undefined;
  if (
    !isRecord(enrollment) ||
    enrollment.role !== "policy" ||
    enrollment.runtime !== runtimeDirectory ||
    enrollment.starterSha256 !== authority.starterSha256 ||
    enrollment.starterBytes !== authority.starterBytes ||
    enrollment.registrationSeal !== authority.registrationSeal ||
    enrollment.registrationDigest !== authority.registrationDigest ||
    enrollment.slotSeal !== authority.slotSeal ||
    !isRecord(enrollment.recipe) ||
    !isRecord(enrollment.recipe.registration) ||
    !isRecord(enrollment.recipe.policy) ||
    enrollment.recipe.registration.requestId !==
      authority.registrationRequestId ||
    enrollment.recipe.policy.requestId !== authority.policyRequestId
  )
    refuse("unsafe-namespace", "The exact installed policy binding differs.");
  const writeFamily =
    action === "registration"
      ? "host-deployment"
      : action === "source-policy"
        ? "native-policy"
        : undefined;
  const requestId =
    writeFamily === "host-deployment"
      ? authority.registrationRequestId
      : writeFamily === "native-policy"
        ? authority.policyRequestId
        : undefined;
  if (
    binding !== nativeValue(loadPublicationNative()) ||
    !binding.observeExternalCatalogBootstrap ||
    !binding.beginExternalCatalogPolicyInterval ||
    input.context.exclusionPaths.length !== 0 ||
    input.mutate !== (writeFamily !== undefined) ||
    input.family !== writeFamily ||
    input.requestId !== requestId
  )
    refuse(
      "unsafe-namespace",
      "An exact installed external policy action is required.",
    );
  const { anchor } = binding.observeExternalCatalogBootstrap(lease);
  let store: PublicationStore | undefined;
  try {
    const ledger = nativeValue(
      binding.openRegularNoFollow(
        anchor.directory,
        nativeValue(binding.component(Buffer.from(ledgerName))),
        "read",
      ),
    );
    try {
      const prefix = nativeValue(
        binding.readLedger({
          kind: "slice",
          file: ledger,
          offset: 0,
          length: authority.starterBytes,
        }),
      );
      if (sha256(prefix.bytes) !== authority.starterSha256)
        refuse("unsafe-namespace", "Enrolled bootstrap ledger prefix differs.");
    } finally {
      nativeValue(binding.close(ledger));
    }
    let exclusions = authority.prepare(binding, anchor);
    if (input.prepare)
      exclusions = input.prepare(binding, anchor, releaseDigest);
    const interval = input.mutate
      ? binding.beginExternalCatalogPolicyInterval(lease, anchor)
      : null;
    store = new PublicationStore(binding, anchor, exclusions, interval);
    return runHeldStore(input, store, releaseDigest, false, (loaded) => {
      const bridges = new Set<string>();
      for (const record of loaded.mixedRecords()) {
        if (record.kind === "native-host-deployment-intent") {
          if (record.request.requestId !== authority.registrationRequestId)
            refuse(
              "unsafe-namespace",
              "The retained registration request differs.",
            );
          bridges.add(`n${digest(record)}`);
        } else if (record.kind === "native-source-policy-install-intent") {
          if (record.scope.requestId !== authority.policyRequestId)
            refuse(
              "unsafe-namespace",
              "The retained source policy request differs.",
            );
          bridges.add(`n${record.scope.intentDigest}`);
        } else if (record.schemaVersion === 1) {
          if (
            record.kind === "namespace-reserved" ||
            record.kind === "namespace-claimed"
          )
            continue;
          if (
            ![
              "directory-claimed",
              "file-reserved",
              "file-claimed",
              "promotion-intent",
              "promotion-observed",
            ].includes(record.kind) ||
            !("requestId" in record) ||
            !bridges.has(record.requestId)
          )
            refuse(
              "unsafe-namespace",
              "Enrolled policy ledger carries unrelated publication effects.",
            );
        } else if (
          ("scope" in record &&
            record.scope.requestId !== authority.registrationRequestId &&
            record.scope.requestId !== authority.policyRequestId) ||
          (record.kind !== "native-stage-reserved" &&
            !/^native-(host-deployment-|source-policy-|selector-move-)/u.test(
              record.kind,
            ))
        ) {
          refuse(
            "unsafe-namespace",
            "Enrolled policy ledger carries an unrelated owner request.",
          );
        }
      }
    }).value;
  } finally {
    if (!store) nativeValue(binding.close(anchor.directory));
  }
}

export interface EnrolledAcquisitionOwner {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  releaseDigest: string;
  requestId: string;
  policyLedgerBytes: number;
  policyLedgerSha256: string;
  registrationDigest: string;
  policyGenerationSha256: string;
  sourceRepresentationSeal: string;
}

export function enrolledAcquisitionOwner(
  authority: EnrolledAcquisitionOwner,
): typeof withPublicationOwner {
  return <T>(input: OwnerInput<T>) =>
    ownerResult(() => runEnrolledAcquisitionOwner(input, authority));
}

export function withEnrolledGenesisOwner<T>(
  input: OwnerInput<T>,
  scope: {
    binding: PublicationNative;
    lease: ExternalCatalogLock;
    enrollment: Record<string, unknown>;
    releaseDigest: string;
    validateScope(store: PublicationStore): void;
  },
) {
  return ownerResult(() => {
    const { binding, lease, enrollment, releaseDigest } = scope;
    if (
      binding !== nativeValue(loadPublicationNative()) ||
      !("externalCatalogEnrollment" in binding) ||
      typeof binding.externalCatalogEnrollment !== "string" ||
      digest(JSON.parse(binding.externalCatalogEnrollment)) !==
        digest(enrollment) ||
      enrollment.runtime !== runtimeDirectory ||
      enrollment.role !== "genesis" ||
      !isRecord(enrollment.genesis) ||
      enrollment.genesis.requestId !== input.requestId ||
      input.context.exclusionPaths.length ||
      input.bootstrap ||
      input.family ||
      input.prepare ||
      input.requestKind !== "candidate-reserved" ||
      !binding.observeExternalCatalogBootstrap ||
      !binding.beginExternalCatalogGenesisInterval ||
      binding.beginExternalCatalogAcquisitionInterval ||
      binding.beginExternalCatalogPolicyInterval ||
      binding.advanceExternalCatalogBootstrap
    )
      refuse(
        "unsafe-namespace",
        "The exact installed generated scope differs.",
      );
    const { anchor } = binding.observeExternalCatalogBootstrap(lease);
    let store: PublicationStore | undefined;
    try {
      const exclusions = nativeValue(
        binding.observeExclusionRoots({
          anchor,
          requiredRepositoryAndSourcePaths: [Buffer.from(runtimeDirectory)],
        }),
      );
      const interval = input.mutate
        ? binding.beginExternalCatalogGenesisInterval(
            lease,
            anchor,
            releaseDigest,
          )
        : null;
      store = new PublicationStore(binding, anchor, exclusions, interval);
      return runHeldStore(
        input,
        store,
        releaseDigest,
        false,
        scope.validateScope,
      ).value;
    } finally {
      if (!store) nativeValue(binding.close(anchor.directory));
    }
  });
}

function runEnrolledAcquisitionOwner<T>(
  input: OwnerInput<T>,
  authority: EnrolledAcquisitionOwner,
): T {
  const { binding, lease, releaseDigest } = authority;
  const raw =
    "externalCatalogEnrollment" in binding
      ? binding.externalCatalogEnrollment
      : undefined;
  const enrollment: unknown =
    typeof raw === "string" ? JSON.parse(raw) : undefined;
  if (
    !isRecord(enrollment) ||
    enrollment.role !== "acquisition" ||
    enrollment.runtime !== runtimeDirectory ||
    !isRecord(enrollment.recipe) ||
    !isRecord(enrollment.recipe.acquisition) ||
    enrollment.recipe.acquisition.requestId !== authority.requestId ||
    enrollment.policyLedgerSha256 !== authority.policyLedgerSha256 ||
    enrollment.policyLedgerBytes !== authority.policyLedgerBytes ||
    enrollment.registrationDigest !== authority.registrationDigest ||
    enrollment.policyGenerationSha256 !== authority.policyGenerationSha256 ||
    enrollment.sourceRepresentationSeal !==
      authority.sourceRepresentationSeal ||
    binding !== nativeValue(loadPublicationNative()) ||
    !binding.observeExternalCatalogBootstrap ||
    !binding.beginExternalCatalogAcquisitionInterval ||
    input.requestId !== authority.requestId ||
    input.context.exclusionPaths.length !== 0 ||
    input.family !== (input.mutate ? "native-copy" : undefined)
  )
    refuse(
      "unsafe-namespace",
      "The exact installed acquisition scope differs.",
    );
  const { anchor } = binding.observeExternalCatalogBootstrap(lease);
  let store: PublicationStore | undefined;
  try {
    let policyEventCount = 0;
    const ledger = nativeValue(
      binding.openRegularNoFollow(
        anchor.directory,
        nativeValue(binding.component(Buffer.from(ledgerName))),
        "read",
      ),
    );
    try {
      const prefix = nativeValue(
        binding.readLedger({
          kind: "slice",
          file: ledger,
          offset: 0,
          length: authority.policyLedgerBytes,
        }),
      );
      if (sha256(prefix.bytes) !== authority.policyLedgerSha256)
        refuse(
          "unsafe-namespace",
          "The complete enrolled source policy prefix differs.",
        );
      for (const byte of prefix.bytes) {
        if (byte === 0x0a) policyEventCount++;
      }
    } finally {
      nativeValue(binding.close(ledger));
    }
    const exclusions = nativeValue(
      binding.observeExclusionRoots({
        anchor,
        requiredRepositoryAndSourcePaths: [Buffer.from(runtimeDirectory)],
      }),
    );
    const interval = input.mutate
      ? binding.beginExternalCatalogAcquisitionInterval(lease, anchor)
      : null;
    store = new PublicationStore(binding, anchor, exclusions, interval);
    return runHeldStore(input, store, releaseDigest, false, (loaded) => {
      let index = 0;
      let intentBridge: string | undefined;
      for (const record of loaded.mixedRecords()) {
        if (index++ < policyEventCount) continue;
        if (record.kind === "native-copy-intent") {
          if (intentBridge || record.scope.requestId !== authority.requestId)
            refuse(
              "unsafe-namespace",
              "The retained native acquisition request differs.",
            );
          intentBridge = `n${record.scope.intentDigest}`;
        } else if (
          !intentBridge ||
          (record.schemaVersion === 1
            ? !("requestId" in record) || record.requestId !== intentBridge
            : !("scope" in record) ||
              record.scope.requestId !== authority.requestId)
        ) {
          refuse(
            "unsafe-namespace",
            "The acquisition ledger carries another owner effect.",
          );
        }
      }
    }).value;
  } finally {
    if (!store) nativeValue(binding.close(anchor.directory));
  }
}

export function enrolledNamedPlacementOwner(scope: {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  enrollment: Record<string, unknown>;
  releaseDigest: string;
  requestId: string;
  exclusionPaths: readonly string[];
  validateScope(store: PublicationStore): void;
}): typeof withPublicationOwner {
  return <T>(input: OwnerInput<T>) =>
    ownerResult(() => {
      const { binding, enrollment, lease, releaseDigest, requestId } = scope;
      if (
        binding !== nativeValue(loadPublicationNative()) ||
        !("externalCatalogEnrollment" in binding) ||
        typeof binding.externalCatalogEnrollment !== "string" ||
        digest(JSON.parse(binding.externalCatalogEnrollment)) !==
          digest(enrollment) ||
        enrollment.runtime !== runtimeDirectory ||
        enrollment.role !== "named-placement" ||
        digest(scope.exclusionPaths) !== digest(input.context.exclusionPaths) ||
        input.bootstrap ||
        input.prepare ||
        input.requestKind ||
        (input.mutate
          ? input.family !== "named-placement" ||
            input.requestId !== requestId ||
            !input.existingOnly
          : input.family || input.requestId) ||
        !binding.observeExternalCatalogBootstrap ||
        !binding.beginExternalCatalogNamedPlacementInterval ||
        binding.beginExternalCatalogAcquisitionInterval ||
        binding.beginExternalCatalogGenesisInterval ||
        binding.beginExternalCatalogPolicyInterval ||
        binding.advanceExternalCatalogBootstrap
      )
        refuse(
          "unsafe-namespace",
          "The exact installed named placement scope differs.",
        );
      const { anchor } = binding.observeExternalCatalogBootstrap(lease);
      let store: PublicationStore | undefined;
      try {
        const exclusions = nativeValue(
          binding.observeExclusionRoots({
            anchor,
            requiredRepositoryAndSourcePaths: [
              runtimeDirectory,
              ...scope.exclusionPaths,
            ].map((path) => Buffer.from(path)),
          }),
        );
        const interval = input.mutate
          ? binding.beginExternalCatalogNamedPlacementInterval(
              lease,
              anchor,
              requestId,
            )
          : null;
        store = new PublicationStore(binding, anchor, exclusions, interval);
        return runHeldStore(
          input,
          store,
          releaseDigest,
          false,
          scope.validateScope,
        ).value;
      } finally {
        if (!store) nativeValue(binding.close(anchor.directory));
      }
    });
}

export function enrolledPublicationOwner(scope: {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  enrollment: Record<string, unknown>;
  releaseDigest: string;
  requestId: string;
  bundleDirectory: string;
  validateScope(store: PublicationStore): void;
  bindPlan(store: PublicationStore): void;
}): typeof withPublicationOwner {
  return <T>(input: OwnerInput<T>) =>
    ownerResult(() => {
      const { binding, enrollment, lease, releaseDigest, requestId } = scope;
      if (
        binding !== nativeValue(loadPublicationNative()) ||
        !("externalCatalogEnrollment" in binding) ||
        typeof binding.externalCatalogEnrollment !== "string" ||
        digest(JSON.parse(binding.externalCatalogEnrollment)) !==
          digest(enrollment) ||
        enrollment.runtime !== runtimeDirectory ||
        enrollment.role !== "publication" ||
        input.context.exclusionPaths.length ||
        input.bootstrap ||
        input.family ||
        (input.mutate
          ? input.requestKind !== "publication-plan" ||
            input.requestId !== requestId
          : input.requestKind || input.requestId || input.prepare) ||
        !binding.observeExternalCatalogBootstrap ||
        !binding.beginExternalPublicationInterval ||
        !binding.bindEnrolledPublicationPlan ||
        binding.beginExternalCatalogAcquisitionInterval ||
        binding.beginExternalCatalogGenesisInterval ||
        binding.beginExternalCatalogPolicyInterval ||
        binding.beginExternalCatalogNamedPlacementInterval ||
        binding.advanceExternalCatalogBootstrap
      )
        refuse(
          "unsafe-namespace",
          "The exact installed publication scope differs.",
        );
      const { anchor } = binding.observeExternalCatalogBootstrap(lease);
      let store: PublicationStore | undefined;
      try {
        const exclusions = nativeValue(
          binding.observeExclusionRoots({
            anchor,
            requiredRepositoryAndSourcePaths: [
              Buffer.from(runtimeDirectory),
              Buffer.from(scope.bundleDirectory),
            ],
          }),
        );
        const interval = input.mutate
          ? binding.beginExternalPublicationInterval(lease, anchor)
          : null;
        const held = new PublicationStore(
          binding,
          anchor,
          exclusions,
          interval,
        );
        store = held;
        if (interval) held.beforeMutation(() => scope.bindPlan(held));
        return runHeldStore(
          input,
          held,
          releaseDigest,
          false,
          scope.validateScope,
        ).value;
      } finally {
        if (!store) nativeValue(binding.close(anchor.directory));
      }
    });
}

export function enrolledVerificationOwner(scope: {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  enrollment: Record<string, unknown>;
  releaseDigest: string;
  evidenceParent: string;
  validateScope(store: PublicationStore): void;
}): typeof withPublicationOwner {
  return <T>(input: OwnerInput<T>) =>
    ownerResult(() => {
      const { binding, enrollment, lease, releaseDigest } = scope;
      if (
        binding !== nativeValue(loadPublicationNative()) ||
        !("externalCatalogEnrollment" in binding) ||
        typeof binding.externalCatalogEnrollment !== "string" ||
        digest(JSON.parse(binding.externalCatalogEnrollment)) !==
          digest(enrollment) ||
        enrollment.runtime !== runtimeDirectory ||
        enrollment.role !== "verification" ||
        input.mutate ||
        input.existingOnly !== true ||
        input.context.exclusionPaths.length ||
        input.bootstrap ||
        input.family ||
        input.requestKind ||
        input.requestId ||
        input.completed ||
        input.prepare ||
        input.validateBeforeSync ||
        !binding.observeExternalCatalogBootstrap ||
        binding.beginExternalPublicationInterval ||
        binding.beginExternalCatalogAcquisitionInterval ||
        binding.beginExternalCatalogGenesisInterval ||
        binding.beginExternalCatalogPolicyInterval ||
        binding.beginExternalCatalogNamedPlacementInterval ||
        binding.advanceExternalCatalogBootstrap
      )
        refuse(
          "unsafe-namespace",
          "The read-only verification owner scope differs.",
        );
      const { anchor } = binding.observeExternalCatalogBootstrap(lease);
      let store: PublicationStore | undefined;
      try {
        const exclusions = nativeValue(
          binding.observeExclusionRoots({
            anchor,
            requiredRepositoryAndSourcePaths: [
              Buffer.from(runtimeDirectory),
              Buffer.from(scope.evidenceParent),
            ],
          }),
        );
        store = new PublicationStore(binding, anchor, exclusions, null);
        return runHeldStore(
          input,
          store,
          releaseDigest,
          false,
          scope.validateScope,
        ).value;
      } finally {
        if (!store) nativeValue(binding.close(anchor.directory));
      }
    });
}
