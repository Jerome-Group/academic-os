import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { digest } from "./codec.js";
import { PublicationFailure, recover, refuse } from "./failure.js";
import type {
  RecoveryRequired,
  Refused,
} from "./generated/publication-contract-1.js";
import { loadPublicationNative } from "./native/index.js";
import type {
  ExclusionObservation,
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

export async function withPublicationOwner<T>(
  input: OwnerInput<T>,
): Promise<T | Refused | RecoveryRequired> {
  try {
    return await runPublicationOwner(input);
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
        let completed: { value: T } | undefined;
        try {
          try {
            openStore(
              store,
              input.bootstrap === true,
              (loaded) => {
                validateMixedHistory(loaded);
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
                const value = synchronous(
                  input.completed?.(loaded, releaseDigest),
                );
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
