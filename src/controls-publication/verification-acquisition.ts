import {
  moduleHeadPath,
  recordSelectorPath,
} from "../controls/authority-paths.js";
import { safeRelativePath } from "../controls/safe-relative-path.js";
import type { PublicationContract_1_ByteBinding as Binding } from "../controls/generated/module-verification-1.js";
import { readModuleHead } from "../controls/module-head.js";
import { collisionKey } from "../naming/unicode.js";
import { openCandidate } from "./candidate.js";
import { digest, encodePublication, sha256, thawBytes } from "./codec.js";
import { recover, refuse } from "./failure.js";
import { readSettledPlacementMembers } from "./native-named-placement.js";
import { nativeIntent, readVerifiedAdmission } from "./native-source-reader.js";
import { PlanningAllocation } from "./native-source-framing.js";
import { withPublicationOwner } from "./owner.js";
import { pendingIntents } from "./publication.js";
import {
  completedReceipt,
  currentHead,
  planFor,
} from "./publication-reader.js";
import { validateInspectInput, validateNativeInspectInput } from "./schema.js";
import { nativeValue, type PublicationStore } from "./store.js";

export type VerificationAcquisitionOwner = typeof withPublicationOwner;

type Acquisition = {
  readonly owner: "module-acquisition" | "controls-publication";
  readonly handle: string;
  readonly receipt: Binding;
  readonly manifest: Binding;
  readonly files: ReadonlyMap<string, Binding>;
};

type Qualification =
  | { readonly kind: "verified-acquisition"; readonly publicationRoot: string }
  | {
      readonly kind: "stale-input";
      readonly subject: string;
      readonly expected: Binding;
      readonly observed: Binding;
    };

function binding(byteLength: string, byteSha256: string): Binding {
  const length = Number(byteLength);
  if (!Number.isSafeInteger(length) || length < 0)
    refuse(
      "unsupported-effect",
      "Acquisition binding exceeds the Verification wire range.",
    );
  return { byteLength: length, byteSha256 };
}

function differs(
  subject: string,
  expected: Binding,
  observed: Binding,
): Qualification | undefined {
  if (
    expected.byteLength !== observed.byteLength ||
    expected.byteSha256 !== observed.byteSha256
  )
    return {
      kind: "stale-input",
      subject,
      expected: {
        byteLength: expected.byteLength,
        byteSha256: expected.byteSha256,
      },
      observed: {
        byteLength: observed.byteLength,
        byteSha256: observed.byteSha256,
      },
    };
}

function rawKey(path: string): string {
  return JSON.stringify(
    path
      .split("/")
      .map((component) => Buffer.from(component).toString("base64")),
  );
}

function qualifyNative(
  store: PublicationStore,
  input: Acquisition,
): Qualification {
  const intent = nativeIntent(store, { candidateId: input.handle });
  const verified =
    intent && readVerifiedAdmission(store, intent, new PlanningAllocation());
  if (!verified)
    refuse(
      "unknown-candidate",
      "This owner has no admitted immutable acquisition for the supplied handle.",
    );
  const { admission, destination: manifest } = verified;
  const changedReceipt = differs(
    "acquisition-receipt",
    input.receipt,
    binding(admission.receipt.byteLength, admission.receipt.sha256),
  );
  if (changedReceipt) return changedReceipt;
  const changedManifest = differs(
    "acquisition-manifest",
    input.manifest,
    binding(manifest.planned.byteLength, manifest.planned.sha256),
  );
  if (changedManifest) return changedManifest;
  const requested = new Map(
    [...input.files].map(([path, expected]) => [
      rawKey(path),
      { path, expected },
    ]),
  );
  const competing = collisionKey(recordSelectorPath);
  for (const [ordinal, rawPath] of manifest.paths.entries()) {
    const key = JSON.stringify(rawPath);
    if (
      collisionKey(
        rawPath
          .map((component) => Buffer.from(component, "base64").toString("utf8"))
          .join("/"),
      ) === competing
    )
      refuse(
        "invalid-controls",
        "The acquired Module contains a competing Module Records selector.",
      );
    const file = requested.get(key);
    if (!file) continue;
    const entry = manifest.entries[ordinal];
    if (entry?.object.kind !== "regular")
      refuse(
        "invalid-controls",
        "A requested Verification input is not an acquired regular file.",
      );
    const changed = differs(
      file.path,
      file.expected,
      binding(entry.data.byteLength, entry.data.sha256),
    );
    if (changed) return changed;
    requested.delete(key);
  }
  if (requested.size)
    refuse(
      "evidence-mismatch",
      "A requested Verification input is absent from the admitted native manifest.",
    );
  store.guard();
  return {
    kind: "verified-acquisition",
    publicationRoot: store.anchor.canonicalAnchorPath,
  };
}

function qualifyGenerated(
  store: PublicationStore,
  input: Acquisition,
): Qualification {
  if (pendingIntents(store).length)
    recover(
      "uncertain-publication",
      "A pending publication must settle before inspection.",
    );
  const candidate = openCandidate(store, input.handle);
  const selector = recordSelectorPath.split("/").at(-1) ?? "";
  if (
    nativeValue(store.native.observeAt(candidate.admin, store.name(selector)))
      .kind !== "absent"
  )
    refuse(
      "invalid-controls",
      "The generated Module contains a competing Module Records selector.",
    );
  const selection = currentHead(store, candidate);
  if (selection.kind !== "selected")
    refuse(
      "unknown-candidate",
      "The generated candidate has no selected generation.",
    );
  const head = readModuleHead({
    kind: "file",
    path: moduleHeadPath,
    bytes: thawBytes(selection.head),
  });
  if (head.kind !== "read" || head.value.contractVersion !== 9)
    refuse(
      "invalid-controls",
      "Verification requires a selected Contract 9 generation.",
    );
  const intent = store
    .records()
    .find(
      (record) =>
        record.kind === "publication-intent" &&
        record.receipt.candidateId === input.handle &&
        record.receipt.selectedHead.generationId === selection.generationId,
    );
  if (intent?.kind !== "publication-intent")
    refuse(
      "unowned-output",
      "The selected generation lacks a publication receipt.",
    );
  const plan = planFor(store, intent.requestId);
  const receipt = completedReceipt(store, plan);
  const manifest = plan.files.find(
    (file) =>
      file.kind === "generation" && file.path === head.value.generation.file,
  );
  if (
    !receipt ||
    !manifest ||
    digest(receipt.selectedHead) !== digest(selection) ||
    receipt.planDigest !== digest(plan) ||
    digest(receipt.manifest) !== digest(plan.files)
  )
    refuse(
      "unowned-output",
      "Selected generation and completed publication receipt differ.",
    );
  const receiptBytes = encodePublication(receipt);
  const changedReceipt = differs(
    "generated-publication-receipt",
    input.receipt,
    {
      byteLength: receiptBytes.byteLength,
      byteSha256: sha256(receiptBytes),
    },
  );
  if (changedReceipt) return changedReceipt;
  const changedManifest = differs(
    "selected-generation-manifest",
    input.manifest,
    manifest.bytes,
  );
  if (changedManifest) return changedManifest;

  const files = new Map<string, Binding>(
    plan.files.map(({ path, bytes }) => [path, bytes]),
  );
  // The selected generation also binds its separate, owner-verified terminal files.
  for (const { requestId, settlementSha256 } of plan.namedArtifactPlacements ??
    []) {
    const settled = readSettledPlacementMembers(store, {
      requestId,
      expectedSettlementSha256: settlementSha256,
    });
    if (settled.candidateId !== input.handle)
      refuse("evidence-mismatch", "A selected named placement is foreign.");
    for (const { file } of settled.members) {
      const path = file.path.join("/");
      if (files.has(path))
        refuse(
          "evidence-mismatch",
          "A selected named placement duplicates a publication file.",
        );
      files.set(path, file.body);
    }
  }
  for (const [path, expected] of input.files) {
    const observed = files.get(path);
    if (!observed)
      refuse(
        "evidence-mismatch",
        "A requested Verification input is absent from the current selected publication.",
      );
    const changed = differs(path, expected, observed);
    if (changed) return changed;
  }
  store.guard();
  return {
    kind: "verified-acquisition",
    publicationRoot: store.anchor.canonicalAnchorPath,
  };
}

export async function qualifyVerificationAcquisition(
  input: Acquisition,
  owner: VerificationAcquisitionOwner = withPublicationOwner,
) {
  const validSelector =
    input.owner === "controls-publication"
      ? validateInspectInput({
          candidateId: input.handle,
          selection: { kind: "current" },
        })
      : validateNativeInspectInput({
          kind: "candidate",
          candidateId: input.handle,
        });
  if (
    !validSelector ||
    [...input.files.keys()].some(
      (path) => !path.isWellFormed() || !safeRelativePath(path),
    )
  )
    refuse(
      "invalid-controls",
      "Acquisition selectors and inputs require safe owner identities and raw relative paths.",
    );
  return owner({
    mutate: false,
    existingOnly: true,
    context: { exclusionPaths: [] },
    run: (store) => {
      store.guard();
      return input.owner === "controls-publication"
        ? qualifyGenerated(store, input)
        : qualifyNative(store, input);
    },
  });
}
