import { isRecord } from "../conformance/value-shape.js";
import type {
  LogicalFile,
  RunProof,
  SnapshotPacket,
} from "../controls/generated/module-verification-1.js";
import {
  binding,
  bytes,
  malformed,
  parseVerification,
  readJson,
  requireBinding,
  valueBinding,
} from "./packets.js";
import { VerificationRunOwner } from "./run-evidence.js";

interface RetainedRunInput {
  directory: string;
  claimSha256: string;
  proofSha256: string;
}

export async function inspectRetainedRun(input: RetainedRunInput) {
  return (await loadRetainedRunProof(input)).report;
}

export async function loadRetainedRunProof(input: RetainedRunInput) {
  const owner = await VerificationRunOwner.loadForRetained(input.directory);
  const run = await owner.openRetained(input.directory, input.claimSha256);
  const raw = await run.read("proof.json");
  const proofBinding = binding(raw);
  if (proofBinding.byteSha256 !== input.proofSha256)
    malformed("The retained run proof hash differs.");
  const proof = parseVerification<RunProof>(readJson(raw), "RunProof", false);
  requireBinding("canonical retained proof", valueBinding(proof), proofBinding);
  if (proof.cleanup.kind !== "retained")
    malformed("The retained run has no completed cleanup proof.");
  requireBinding("run proof claim", run.claim, proof.cleanup.claim);
  requireBinding("run proof kit", run.kit, proof.kit);
  requireBinding("run proof input", run.input, proof.inputManifest);
  requireBinding("run proof release", run.release, proof.runtimeRelease);

  const files = new Map(proof.evidenceFiles.map((file) => [file.path, file]));
  if (files.size !== proof.evidenceFiles.length)
    malformed("The retained run contains duplicate evidence paths.");
  for (const file of files.values())
    requireBinding(
      file.path,
      file.content,
      binding(await run.read(file.path)),
      "stale-input",
    );

  const retainedInput = requiredFile(files, "input.json").content;
  requireBinding("retained input", run.input, retainedInput);
  if (run.acquired) {
    const snapshot = parseVerification<SnapshotPacket>(
      readJson(bytes(retainedInput)),
      "SnapshotPacket",
    );
    if (snapshot.admission.kind !== "acquisition-handle/1")
      malformed("The retained run admission differs from its fixed owner.");
  }
  requireBinding(
    "retained results",
    valueBinding(proof.results),
    requiredFile(files, "results.json").content,
  );
  const teardownFile = requiredFile(files, "teardown.json");
  requireBinding(
    "retained teardown",
    proof.cleanup.teardown,
    teardownFile.content,
  );
  const teardown = readJson(bytes(teardownFile.content));
  if (
    !isRecord(teardown) ||
    Object.keys(teardown).length !== 4 ||
    teardown.protocol !== "module-verification-run-teardown/1" ||
    typeof teardown.scratchAllocated !== "boolean" ||
    typeof teardown.spawnedChildren !== "number" ||
    !Number.isSafeInteger(teardown.spawnedChildren) ||
    teardown.spawnedChildren < 0
  )
    malformed("Invalid recorded teardown.");
  requireBinding(
    "teardown claim",
    run.claim,
    parseVerification(teardown.claim, "ByteBinding"),
  );

  const readback = requiredFile(files, "readback.json");
  const indexed = proof.evidenceFiles.filter(
    ({ path }) => path !== readback.path,
  );
  requireBinding(
    "retained evidence index",
    proof.cleanup.evidenceReadback,
    readback.content,
  );
  requireBinding(
    "physical evidence index",
    valueBinding({
      claim: run.claim,
      files: indexed.map(({ path, content }) => ({
        path,
        binding: {
          byteLength: content.byteLength,
          byteSha256: content.byteSha256,
        },
      })),
    }),
    readback.content,
  );
  requireBinding(
    "retained run proof",
    proofBinding,
    binding(await run.read("proof.json")),
    "stale-input",
  );
  await run.requireCurrent();
  return {
    proof,
    files,
    requireCurrent: run.requireCurrent,
    report: {
      kind: "verified-run-evidence" as const,
      claim: run.claim,
      proof: proofBinding,
      kit: run.kit,
      inputManifest: run.input,
      runtimeRelease: run.release,
      evidenceFiles: files.size,
    },
  };
}

function requiredFile(files: ReadonlyMap<string, LogicalFile>, path: string) {
  const file = files.get(path);
  if (!file) malformed(`The retained run lacks ${path}.`);
  return file;
}
