import { moduleHeadPath } from "../controls/authority-paths.js";
import type {
  CompileResult,
  SnapshotPacket,
} from "../controls/generated/module-verification-1.js";
import { compileModuleVerification } from "../controls/module-verification.js";
import { qualifyVerificationAcquisition } from "../controls-publication/verification-acquisition.js";
import { VerificationModule } from "../module-verification/module.js";
import {
  type Binding,
  malformed,
  parseVerification,
  requireBinding,
  valueBinding,
  VerificationFailure,
  verificationProblem,
} from "../module-verification/packets.js";
import {
  InstalledVerificationReleaseOwner,
  VerificationRelease,
} from "../module-verification/release.js";
import { orderedSnapshot } from "../module-verification/synthetic-fixtures.js";

function acquiredFiles(packet: SnapshotPacket): ReadonlyMap<string, Binding> {
  const files = new Map<string, Binding>();
  for (const { path, content } of [
    ...packet.selectedFiles,
    ...packet.procedurePreferences,
    ...packet.observations.map(({ file }) => file),
  ]) {
    const existing = files.get(path);
    if (existing) requireBinding(path, existing, content);
    else
      files.set(path, {
        byteLength: content.byteLength,
        byteSha256: content.byteSha256,
      });
  }
  return files;
}

function requireExactSelectedModule(module: VerificationModule) {
  const { head } = module.selected.shape;
  if (head.contractVersion !== 9)
    malformed(
      "Host acquisition compilation requires a selected Contract 9 generation.",
    );
  const selected = new Set([
    moduleHeadPath,
    head.generation.file,
    ...module.selected.controls.map(({ path }) => path),
  ]);
  if (
    selected.size !== module.packet.selectedFiles.length ||
    module.packet.selectedFiles.some(({ path }) => !selected.has(path))
  )
    malformed(
      "Snapshot selected files differ from the exact acquired generation.",
    );
  for (const { file, reference } of module.packet.observations) {
    if (reference.kind !== "evidence") continue;
    const locator = module.evidence(reference.id)?.locator;
    if (
      (locator?.kind !== "module-file" &&
        locator?.kind !== "retained-original") ||
      locator.path !== file.path
    )
      malformed(
        "Acquired Evidence requires its exact canonical Module-relative locator.",
      );
  }
}

export async function compileAcquiredVerificationSnapshot(
  input: unknown,
): Promise<CompileResult> {
  try {
    if (process.versions.node.split(".")[0] !== "24")
      malformed("Module verification requires Node 24.");
    const packet = orderedSnapshot(
      structuredClone(
        parseVerification<SnapshotPacket>(input, "SnapshotPacket"),
      ),
    );
    const { admission, scope, observations, acceptedDecisions } = packet;
    if (admission.kind !== "acquisition-handle/1")
      malformed("Expected a Module acquisition handle.");
    if (
      scope.kind !== "supplied-bytes" ||
      acceptedDecisions.length ||
      observations.some(
        ({ origin, reference }) =>
          origin.kind !== "direct" || reference.kind === "decision",
      )
    )
      throw new VerificationFailure({
        kind: "unsupported-admission",
        admission: "acquisition-handle/1",
      });

    const subject = valueBinding(packet);
    const files = acquiredFiles(packet);
    const qualified = await qualifyVerificationAcquisition({
      owner: admission.owner,
      handle: admission.handle,
      receipt: admission.receipt,
      manifest: admission.manifest,
      files,
    });
    if (qualified.kind === "stale-input")
      throw new VerificationFailure(qualified);
    if (qualified.kind !== "verified-acquisition")
      malformed(`Module acquisition owner refused: ${qualified.code}.`);

    const module = VerificationModule.fromQualifiedAcquisition({
      packet,
      qualifiedSnapshot: subject,
    });
    requireExactSelectedModule(module);
    const release = VerificationRelease.fromInstalledOwner({
      owner: InstalledVerificationReleaseOwner.loadFixed(),
    });
    return compileModuleVerification({ module, release });
  } catch (error) {
    return verificationProblem(error);
  }
}
