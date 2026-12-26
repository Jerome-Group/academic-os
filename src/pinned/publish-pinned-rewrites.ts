import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sha256 } from "../checksum.js";
import { mountedPublicationPaths } from "../mounted/replace-mounted-file.js";
import { compileNativeRename } from "../native-rename.js";
import { backupPinnedCopy } from "./backup-pinned-copy.js";
import {
  type PinnedCopyBytes,
  type ProvenPinnedCopyTarget,
  writePinnedCopy,
} from "./pinned-copy-io.js";
import {
  openPinnedDocumentJournal,
  type PinnedDocumentJournalSubject,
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
  try {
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
      const paths = mountedPublicationPaths(target.path);
      await journal.append({
        ...subject,
        type: "intent",
        state: rewrite.state,
        from: rewrite.observedSha256,
        to: sha256(rewrite.expected),
        ...(backup === undefined ? {} : { backup }),
        capture: paths.capture,
        recoveryMarker: paths.marker,
      });
      const result = await writePinnedCopy(rewrite, target, binary, paths);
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
      await journal.append({
        ...subject,
        type: "result",
        outcome: "rewritten",
      });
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
    if (runtime !== undefined)
      await rm(runtime, { recursive: true, force: true });
  }
}
