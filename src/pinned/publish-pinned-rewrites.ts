import { constants } from "node:fs";
import { lstat, mkdtemp, open, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

import { sha256 } from "../checksum.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import {
  type MountedRecoveryDirectory,
  mountedPublicationPaths,
} from "../mounted/replace-mounted-file.js";
import { compileNativeRename, identity } from "../native-rename.js";
import { backupPinnedCopy } from "./backup-pinned-copy.js";
import {
  type PinnedCopyBytes,
  type ProvenPinnedCopyTarget,
  writePinnedCopy,
} from "./pinned-copy-io.js";
import {
  openPinnedDocumentJournal,
  type PinnedDocumentJournalSubject,
  syncPinnedDirectories,
} from "./pinned-document-journal.js";

export interface ProvenPinnedRewrite {
  rewrite: PinnedCopyBytes;
  target: ProvenPinnedCopyTarget;
  original?: Uint8Array;
  subject: PinnedDocumentJournalSubject;
}

export async function publishPinnedRewrites(
  stateRoot: string,
  copies: ProvenPinnedRewrite[],
  recoveryRoot?: string,
): Promise<{
  outcome: "current" | "refused" | "partially-rewritten";
  rewritten: number;
  refusals: string[];
  journal?: string;
}> {
  let rewritten = 0;
  let unconfirmed = false;
  let journal:
    | Awaited<ReturnType<typeof openPinnedDocumentJournal>>
    | undefined;
  let runtime: string | undefined;
  let recovery: MountedRecoveryDirectory | undefined;
  try {
    const replacements = copies.filter(
      ({ rewrite }) => rewrite.observedSha256 !== null,
    );
    if (replacements.length > 0)
      recovery = await openPrivateRecovery(
        stateRoot,
        replacements,
        recoveryRoot,
      );
    runtime = await mkdtemp(join(tmpdir(), "pinned-refresh-"));
    const binary = await compileNativeRename(runtime);
    journal = await openPinnedDocumentJournal(stateRoot);
    const backups = new Map<ProvenPinnedRewrite, string>();
    for (const copy of copies) {
      const { rewrite, original, subject } = copy;
      if (original === undefined || rewrite.observedSha256 === null) continue;
      const backup = await backupPinnedCopy({
        stateRoot,
        runId: journal.runId,
        targetKind:
          subject.module === undefined ? "research-projects" : "modules",
        targetKey: subject.module ?? subject.researchProject,
        relativePath: subject.path,
        contents: original,
        expectedSha256: rewrite.observedSha256,
      });
      backups.set(copy, backup);
      await journal.append({
        ...subject,
        type: "backup",
        from: rewrite.observedSha256,
        backup,
      });
    }

    for (const copy of copies) {
      const { rewrite, subject, target } = copy;
      const backup = backups.get(copy);
      const paths = mountedPublicationPaths(
        target.path,
        backup === undefined ? undefined : recovery?.path,
      );
      await journal.append({
        ...subject,
        type: "intent",
        state: rewrite.state,
        from: rewrite.observedSha256,
        to: sha256(rewrite.expected),
        ...(backup === undefined ? {} : { backup }),
        capture: paths.capture,
        recoveryMarker: paths.marker,
        ...(paths.retained === undefined ? {} : { retained: paths.retained }),
      });
      const result = await writePinnedCopy(
        rewrite,
        target,
        binary,
        paths,
        recovery,
      );
      if (result.kind !== "published") {
        unconfirmed = result.kind === "unconfirmed";
        const evidence = `${target.label}: ${result.evidence}`;
        try {
          await journal.append({
            ...subject,
            type: result.kind,
            evidence,
          });
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          throw new Error(`${evidence} Could not append the result: ${detail}`);
        }
        throw new Error(evidence);
      }
      rewritten += 1;
      try {
        await journal.append({
          ...subject,
          type: "result",
          outcome: "rewritten",
          ...(result.cleanupWarning === undefined
            ? {}
            : { cleanupWarning: result.cleanupWarning }),
        });
      } catch (error) {
        if (result.cleanupWarning === undefined) throw error;
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(
          `${result.cleanupWarning} Could not append the result: ${detail}`,
        );
      }
      if (result.cleanupWarning !== undefined)
        throw new Error(result.cleanupWarning);
    }

    return {
      outcome: "current",
      rewritten,
      refusals: [],
      journal: journal.path,
    };
  } catch (error) {
    return {
      outcome: rewritten > 0 || unconfirmed ? "partially-rewritten" : "refused",
      rewritten,
      refusals: [error instanceof Error ? error.message : String(error)],
      ...(journal === undefined ? {} : { journal: journal.path }),
    };
  } finally {
    await recovery?.directory.close();
    if (runtime !== undefined)
      await rm(runtime, { recursive: true, force: true });
  }
}

async function openPrivateRecovery(
  stateRoot: string,
  copies: ProvenPinnedRewrite[],
  recoveryRoot?: string,
): Promise<MountedRecoveryDirectory> {
  if (recoveryRoot !== undefined && !isAbsolute(recoveryRoot))
    throw new Error("--recovery-root must be an absolute path.");
  const requested = recoveryRoot ?? stateRoot;
  const base = await realpath(requested);
  const metadata = await lstat(requested, { bigint: true });
  const repositoryRoot = await realpath(
    fileURLToPath(new URL("../../../", import.meta.url)),
  );
  if (
    !metadata.isDirectory() ||
    (recoveryRoot !== undefined &&
      (metadata.uid !== BigInt(process.getuid?.() ?? -1) ||
        (metadata.mode & 0o077n) !== 0n)) ||
    isContainedBy(repositoryRoot, base) ||
    copies.some(({ target }) => isContainedBy(target.driveMount, base))
  )
    throw new Error(
      "Recovery requires an owned private directory outside Drive and the repository.",
    );
  for (const { target } of copies) {
    if (
      (await lstat(dirname(target.path), { bigint: true })).dev !== metadata.dev
    )
      throw new Error(
        "Recovery must be on the same filesystem as each replacement. Supply --recovery-root on that filesystem, outside Drive.",
      );
  }
  const path = await mkdtemp(join(base, "pinned-originals-"));
  await syncPinnedDirectories(base, base);
  const directory = await open(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    const own = await directory.stat({ bigint: true });
    if (
      own.dev !== metadata.dev ||
      own.uid !== BigInt(process.getuid?.() ?? -1) ||
      (own.mode & 0o077n) !== 0n ||
      (await realpath(path)) !== path
    )
      throw new Error("The per-run recovery directory could not be verified.");
    return { path, directory, root: identity(own) };
  } catch (error) {
    await directory.close();
    throw error;
  }
}
