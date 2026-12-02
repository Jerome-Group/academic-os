import { recordSelectorPath } from "../controls/authority-paths.js";
import { safeRelativePath } from "../controls/safe-relative-path.js";
import type { PublicationContract_1_ByteBinding as Binding } from "../controls/generated/module-verification-1.js";
import { collisionKey } from "../naming/unicode.js";
import { refuse } from "./failure.js";
import { nativeIntent, readVerifiedAdmission } from "./native-source-reader.js";
import { PlanningAllocation } from "./native-source-framing.js";
import { withPublicationOwner } from "./owner.js";
import { validateNativeInspectInput } from "./schema.js";
import type { PublicationStore } from "./store.js";

type Acquisition = {
  readonly handle: string;
  readonly receipt: Binding;
  readonly manifest: Binding;
  readonly files: ReadonlyMap<string, Binding>;
};

type Qualification =
  | { readonly kind: "verified-acquisition" }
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
    return { kind: "stale-input", subject, expected, observed };
}

function rawKey(path: string): string {
  return JSON.stringify(
    path
      .split("/")
      .map((component) => Buffer.from(component).toString("base64")),
  );
}

function qualify(store: PublicationStore, input: Acquisition): Qualification {
  store.guard();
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
  return { kind: "verified-acquisition" };
}

export async function qualifyVerificationAcquisition(input: Acquisition) {
  if (
    !validateNativeInspectInput({
      kind: "candidate",
      candidateId: input.handle,
    }) ||
    [...input.files.keys()].some(
      (path) => !path.isWellFormed() || !safeRelativePath(path),
    )
  )
    refuse(
      "invalid-controls",
      "Acquisition selectors and inputs require safe owner identities and raw relative paths.",
    );
  return withPublicationOwner({
    mutate: false,
    context: { exclusionPaths: [] },
    run: (store) => qualify(store, input),
  });
}
