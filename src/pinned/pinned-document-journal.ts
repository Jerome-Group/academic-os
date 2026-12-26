import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

interface PinnedDocumentJournalEnvelope {
  schemaVersion: 1;
  runId: string;
  sequence: number;
  recordedAt: string;
}

export type PinnedDocumentJournalSubject = { path: string } & (
  | { module: string; semester: string; researchProject?: never }
  | { researchProject: string; module?: never; semester?: never }
);

type PinnedDocumentJournalBody =
  | {
      type: "intent";
      state: "stale" | "missing";
      from: string | null;
      to: string;
      backup?: string;
      capture: string;
      recoveryMarker: string;
      retained?: string;
    }
  | { type: "backup"; from: string; backup: string }
  | { type: "result"; outcome: "rewritten"; cleanupWarning?: string }
  | { type: "refused" | "unconfirmed"; evidence: string };

export type PinnedDocumentJournalEntry = PinnedDocumentJournalSubject &
  PinnedDocumentJournalBody;

export interface PinnedDocumentJournal {
  runId: string;
  path: string;
  append(entry: PinnedDocumentJournalEntry): Promise<void>;
}

// Opened only once a run has something to write, so a cohort that was already current leaves no
// file behind. A mounted recovery reads this and the paths in it, having no Drive ID to read.
export async function openPinnedDocumentJournal(
  stateRoot: string,
): Promise<PinnedDocumentJournal> {
  const runId = randomUUID();
  const path = join(
    stateRoot,
    "journals",
    "pinned-documents",
    `${runId}.jsonl`,
  );
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  let sequence = 0;
  return {
    runId,
    path,
    async append(entry) {
      const envelope: PinnedDocumentJournalEnvelope = {
        schemaVersion: 1,
        runId,
        sequence,
        recordedAt: new Date().toISOString(),
      };
      const file = await open(path, "a", 0o600);
      try {
        await file.writeFile(
          `${JSON.stringify({ ...envelope, ...entry })}\n`,
          "utf8",
        );
        await file.sync();
      } finally {
        await file.close();
      }
      if (sequence === 0) await syncPinnedDirectories(dirname(path), stateRoot);
      sequence += 1;
    },
  };
}

export async function syncPinnedDirectories(leaf: string, stateRoot: string) {
  for (let path = resolve(leaf); ; path = dirname(path)) {
    const directory = await open(
      path,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
    if (path === resolve(stateRoot) || path === dirname(path)) return;
  }
}
