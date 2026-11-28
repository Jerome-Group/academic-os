import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { sha256 as sha256Text } from "../checksum.js";
import { resolveStateRoot } from "../config/resolve-state-root.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { validateTextbookRegister } from "../conformance/validate-textbook-register.js";
import {
  encodeCanonicalJson,
  moduleHeadPath,
  sha256,
} from "../controls/index.js";
import { recordSelectorPath } from "../controls/record-selection.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { OperationalError } from "../operational-error.js";
import { projectModuleRecord } from "./module-records.js";
import { verifyStageFiles, writeStageFile } from "./textbook-stage-files.js";

type Request = {
  root: string;
  module: string;
  stage: string;
  sourceSha256: string;
  candidateSha256: string;
};

const sourcePath = writtenControlPaths.textbookRegister;
const paths = [
  sourcePath,
  sourcePath.replace(/\.yaml$/u, ".json"),
  moduleHeadPath,
  recordSelectorPath,
];

export async function stageTextbookRegister(request: Request) {
  const source = await observeSource(request);
  const candidate = projectModuleRecord(
    "textbook-register",
    request.module,
    source,
  );
  if (candidate.outcome === "refused")
    throw failure(`Textbook Register projection refused (${candidate.code}).`);
  if (sha256(candidate.bytes) !== request.candidateSha256)
    throw failure("Textbook Register candidate differs from the preview.");
  const finding = validateTextbookRegister(
    Buffer.from(source).toString("utf8"),
    request.module,
  );
  if (finding.status !== "pass")
    throw failure("Textbook Register does not match the extraction contract.");

  const directory = await resolveStateRoot({
    driveMount: request.root,
    stateRoot: request.stage,
  });
  const info = await lstat(directory);
  if (
    resolve(request.stage) !== directory ||
    isContainedBy(directory, request.root) ||
    !info.isDirectory() ||
    (info.mode & 0o7777) !== 0o700 ||
    info.uid !== process.getuid?.()
  )
    throw failure(
      "Use a separate, canonical stage directory owned with mode 0700.",
    );
  async function confirmDirectory() {
    const current = await lstat(directory);
    if (
      (await realpath(directory)) !== directory ||
      !current.isDirectory() ||
      current.dev !== info.dev ||
      current.ino !== info.ino ||
      current.uid !== info.uid ||
      current.mode !== info.mode
    )
      throw failure("Textbook stage directory identity changed.");
  }

  const binding = {
    schemaVersion: 1,
    module: request.module,
    modulePathSha256: sha256Text(request.root),
    sourcePath,
    sourceSha256: request.sourceSha256,
    sourceBytes: source.byteLength,
    sourceHasComments: candidate.sourceHasComments,
    candidateSha256: request.candidateSha256,
    candidateBytes: candidate.bytes.byteLength,
  };
  const receipt = { ...binding, outcome: "staged" as const };
  const intent = join(directory, "intent.json");
  const artifacts = [
    { path: intent, bytes: jsonBytes(binding) },
    { path: join(directory, "original.yaml"), bytes: Buffer.from(source) },
    {
      path: join(directory, "candidate.json"),
      bytes: Buffer.from(candidate.bytes),
    },
    { path: join(directory, "receipt.json"), bytes: jsonBytes(receipt) },
  ];

  const result = await withJournalMutationOwner(
    { stateRoot: directory, journalPath: intent },
    async () => {
      await confirmDirectory();
      const root = await open(
        directory,
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
      );
      try {
        const pinned = await root.stat();
        if (pinned.ino !== info.ino || pinned.dev !== info.dev)
          throw failure("Textbook stage directory changed before opening.");
        await observeSource(request);
        const completed = await verifyStageFiles(artifacts);
        for (const [index, artifact] of artifacts.entries()) {
          if (index < completed) continue;
          if (index === artifacts.length - 1) await observeSource(request);
          await writeStageFile(artifact, confirmDirectory);
          await root.sync();
        }
        if ((await verifyStageFiles(artifacts)) !== artifacts.length)
          throw failure("Textbook stage readback is incomplete.");
        await confirmDirectory();
        await observeSource(request);
        await root.sync();
        return receipt;
      } finally {
        await root.close();
      }
    },
  );
  if (result.kind === "refused") throw failure(result.evidence);
  return result.value;
}

async function observeSource(request: Request) {
  const files = await observeControlFiles(request.root, paths);
  if (files.some((file) => file.path !== sourcePath))
    throw failure("Textbook Register has a competing JSON authority.");
  const source = files.find((file) => file.path === sourcePath);
  if (source?.kind !== "file" || sha256(source.bytes) !== request.sourceSha256)
    throw failure(
      "Textbook Register source is unreadable or differs from the preview.",
    );
  return source.bytes;
}

function jsonBytes(value: object): Buffer {
  return Buffer.concat([encodeCanonicalJson(value), Buffer.from("\n")]);
}

function failure(message: string): OperationalError {
  return new OperationalError("operational-failure", message);
}
