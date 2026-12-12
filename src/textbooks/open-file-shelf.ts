import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

import { applyShelfRows } from "./apply-shelf-rows.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { createFileShelfReader } from "./file-shelf-reader.js";
import { readShelfIndexDocument } from "./file-shelf-index-store.js";
import { planShelfCatchUp } from "./plan-shelf-catch-up.js";
import { observeShelfRun } from "./reconcile-shelf-run.js";
import { identity, requireShelfRoot } from "./shelf-file-observation.js";
import {
  appendShelfRun,
  prepareShelfJournal,
  readShelfRuns,
  settledRun,
} from "./shelf-run-journal.js";
import type {
  FileShelf,
  ShelfCatchUpReport,
  ShelfMutationEvidence,
} from "./types.js";

export async function openFileShelf(input: {
  shelfRoot: string;
  stateRoot: string;
}): Promise<FileShelf> {
  const shelfRoot = await realpath(input.shelfRoot);
  const stateRoot = await realpath(input.stateRoot);
  if (!(await lstat(stateRoot)).isDirectory())
    throw new Error("Shelf private state root must be a directory.");
  const inside = relative(shelfRoot, stateRoot);
  if (
    inside === "" ||
    (!isAbsolute(inside) && inside !== ".." && !inside.startsWith(`..${sep}`))
  )
    throw new Error("Shelf private state must be outside the Shelf.");
  const rootStat = await lstat(shelfRoot, { bigint: true });
  if (!rootStat.isDirectory())
    throw new Error("Shelf root is not an ordinary directory.");
  const expectedRoot = identity(rootStat);
  const journalPath = join(
    stateRoot,
    "journals",
    "textbooks",
    `${createHash("sha256").update(shelfRoot).digest("hex")}.jsonl`,
  );
  const reader = createFileShelfReader(shelfRoot);

  async function catchUp({
    mode,
  }: {
    mode: "apply" | "preview";
  }): Promise<ShelfCatchUpReport> {
    const plan = async () => {
      await requireShelfRoot(shelfRoot, expectedRoot);
      const current = await readShelfIndexDocument(shelfRoot);
      const catchUp = await planShelfCatchUp({ reader, index: current.index });
      const report: ShelfCatchUpReport = {
        schemaVersion: 1,
        command: "textbooks catch-up",
        outcome:
          catchUp.parked.length > 0
            ? "requires-decision"
            : mode === "preview"
              ? "previewed"
              : "caught-up",
        index: "not-written",
        counts: {
          ...catchUp.counts,
          appends: catchUp.appends.length,
          parked: catchUp.parked.length,
        },
        appends: catchUp.appends.map(({ key, entry }) => ({
          key,
          file: entry.file,
        })),
        parked: catchUp.parked,
      };
      return {
        report,
        appends: catchUp.appends,
        listing: catchUp.listing,
        current,
      };
    };
    if (mode === "preview") return (await plan()).report;
    await prepareShelfJournal(stateRoot, journalPath);
    const owned = await withJournalMutationOwner(
      { stateRoot, journalPath },
      async (journal) => {
        for (const previous of (await readShelfRuns(journal)).values()) {
          if (settledRun(previous)) continue;
          const observation = await observeShelfRun(previous, journal);
          if (observation.state === "partial")
            return failureReport(
              journal,
              ["An unresolved Shelf run fences every new apply."],
              observation,
            );
          await appendShelfRun(journal, {
            ...previous,
            phase: "acknowledged",
            evidence: observation.evidence,
          });
        }
        const planned = await plan();
        if (planned.appends.length === 0) return planned.report;
        const result = await applyShelfRows({
          shelfRoot,
          stateRoot,
          root: expectedRoot,
          journal,
          appends: planned.appends,
          listing: planned.listing,
          current: planned.current,
        });
        if (result.outcome === "complete")
          return {
            ...planned.report,
            index: result.index,
            mutation: result.evidence,
          };
        return {
          ...planned.report,
          outcome: result.outcome,
          index: result.index,
          mutation: result.evidence,
        };
      },
    );
    if (owned.kind === "refused")
      return failureReport(journalPath, [owned.evidence]);
    return owned.value;
  }

  return {
    catchUp,
    async reconcile({ runId }) {
      const run = (await readShelfRuns(journalPath)).get(runId);
      if (run === undefined || run.shelfRoot !== shelfRoot)
        throw new Error(`No exact Shelf run ${runId} in ${journalPath}.`);
      return await observeShelfRun(run, journalPath);
    },
  };
}

function failureReport(
  journal: string,
  reasons: string[],
  recovery?: ShelfMutationEvidence["recovery"],
): ShelfCatchUpReport {
  return {
    schemaVersion: 1,
    command: "textbooks catch-up",
    outcome: "refused",
    index: "not-written",
    mutation: {
      journal,
      captures: [],
      reasons,
      ...(recovery === undefined ? {} : { recovery }),
    },
    counts: { books: 0, indexed: 0, appends: 0, parked: 0 },
    appends: [],
    parked: [],
  };
}
