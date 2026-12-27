import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, realpath, rm } from "node:fs/promises";
import { join } from "node:path";
import { compileNativeRename, runNativeRename } from "../native-rename.js";
import {
  appendShelfEntries,
  type readShelfIndexDocument,
  SHELF_INDEX_FILENAME,
} from "./file-shelf-index-store.js";
import { createFileShelfReader } from "./file-shelf-reader.js";
import { observeShelfRun } from "./reconcile-shelf-run.js";
import {
  probeShelfCapabilities,
  writeSyncedShelfFile,
} from "./shelf-capability-probe.js";
import {
  identity,
  observeShelfFile,
  requireShelfRoot,
  type ShelfIdentity,
  sameFile,
  sameIdentity,
  shelfName,
} from "./shelf-file-observation.js";
import { appendShelfRun, type ShelfRun } from "./shelf-run-journal.js";
import type {
  ShelfIndexAppend,
  ShelfIndexOutcome,
  ShelfMutationEvidence,
} from "./types.js";

type MutationResult =
  | { outcome: "complete"; index: "written"; evidence: ShelfMutationEvidence }
  | {
      outcome: "refused";
      index: "not-written";
      evidence: ShelfMutationEvidence;
    }
  | {
      outcome: "partial";
      index: ShelfIndexOutcome;
      evidence: ShelfMutationEvidence;
    };

export async function applyShelfRows(input: {
  shelfRoot: string;
  stateRoot: string;
  root: ShelfIdentity;
  journal: string;
  appends: ShelfIndexAppend[];
  listing: string[];
  current: Awaited<ReturnType<typeof readShelfIndexDocument>>;
}): Promise<MutationResult> {
  const runId = randomUUID();
  const evidence: ShelfMutationEvidence = {
    journal: input.journal,
    captures: [],
    reasons: [],
  };
  let run: ShelfRun | undefined;
  let ownedRuntime: { path: string; identity: ShelfIdentity } | undefined;
  let publicationAttempted = false;
  const root = await open(
    input.shelfRoot,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    if (!sameIdentity(identity(await root.stat({ bigint: true })), input.root))
      throw new Error("Opened Shelf root differs.");
    await requireShelfRoot(input.shelfRoot, input.root);
    const listing = input.listing;
    if (
      JSON.stringify(
        await createFileShelfReader(input.shelfRoot).listBooks(),
      ) !== JSON.stringify(listing)
    )
      throw new Error("Shelf listing changed after planning.");
    const books: ShelfRun["books"] = [];
    for (const append of input.appends) {
      const name = shelfName(append.entry.file);
      if (name.startsWith("."))
        throw new Error(
          "An indexed Shelf book must remain visible to the Shelf reader.",
        );
      const observation = await observeShelfFile(input.shelfRoot, name);
      if (observation === null || observation.sha256 !== append.entry.sha256)
        throw new Error(`Approved Shelf source changed: ${name}.`);
      books.push({
        row: { ...append, kind: "append", source: name },
        observation,
      });
    }
    const contents = appendShelfEntries(input.current.document, input.appends);
    const runtimeParent = join(input.stateRoot, "shelf-runs");
    await mkdir(runtimeParent, { mode: 0o700 }).catch((error: unknown) => {
      if (
        !(error instanceof Error && "code" in error && error.code === "EEXIST")
      )
        throw error;
    });
    const runtimeStat = await lstat(runtimeParent);
    if (
      !runtimeStat.isDirectory() ||
      (await realpath(runtimeParent)) !== runtimeParent ||
      runtimeStat.uid !== process.getuid?.() ||
      (runtimeStat.mode & 0o777) !== 0o700
    )
      throw new Error(
        "Shelf native runtime parent must be canonical, owned and private.",
      );
    const runtime = join(runtimeParent, runId);
    await mkdir(runtime, { mode: 0o700 });
    ownedRuntime = {
      path: runtime,
      identity: identity(await lstat(runtime, { bigint: true })),
    };
    const binary = await compileNativeRename(runtime);
    run = {
      runId,
      shelfRoot: input.shelfRoot,
      root: input.root,
      operation: "catch-up",
      books,
      activeBook: null,
      listing,
      initialIndex: input.current.observation,
      probe: `.academic-os-shelf-probe-${runId}`,
      probeIdentity: null,
      probeFiles: {},
      probeStep: "create",
      proposal: `.academic-os-shelf-index-${runId}.yaml`,
      publication: null,
      phase: "started",
      evidence: [],
    };
    await appendShelfRun(input.journal, run);
    evidence.runId = runId;
    await probeShelfCapabilities({ run, journal: input.journal, binary });
    run.phase = "probe-verified";
    await appendShelfRun(input.journal, run);
    await requireBooks(input.shelfRoot, input.root, books, listing);
    await requireIndex(input.shelfRoot, input.current.observation);
    run.phase = "proposal-intent";
    await appendShelfRun(input.journal, run);
    const proposal = await writeSyncedShelfFile(
      input.shelfRoot,
      run.proposal,
      contents,
    );
    const observedProposal = await observeShelfFile(
      input.shelfRoot,
      run.proposal,
    );
    evidence.captures.push(join(input.shelfRoot, run.proposal));
    if (
      observedProposal === null ||
      !sameFile(proposal, observedProposal) ||
      (input.current.observation !== null &&
        sameIdentity(proposal, input.current.observation))
    )
      throw new Error(
        "Shelf proposal identity is unavailable or aliases original.",
      );
    run.publication = {
      operation: input.current.observation === null ? "exclusive" : "exchange",
      capture: run.proposal,
      original: input.current.observation,
      proposal,
    };
    await requireBooks(input.shelfRoot, input.root, books, listing);
    await requireIndex(input.shelfRoot, input.current.observation);
    run.phase = "publication-intent";
    await appendShelfRun(input.journal, run);
    publicationAttempted = true;
    const receipt = await runNativeRename({
      binary,
      rootFd: root.fd,
      root: input.root,
      operation: run.publication.operation,
      source: run.proposal,
      target: SHELF_INDEX_FILENAME,
      sourceIdentity: proposal,
      targetIdentity: input.current.observation,
    });
    await root.sync();
    const observation = await observeShelfRun(run, input.journal);
    if (run.publication.original === null && observation.state === "applied")
      evidence.captures = [];
    run.phase = "observed";
    run.evidence = [
      ...observation.evidence,
      `Publication native receipt: ${JSON.stringify(receipt)}.`,
    ];
    await appendShelfRun(input.journal, run);
    if (observation.state !== "applied" || receipt.kind !== "moved") {
      evidence.recovery = observation;
      throw new Error(
        `Shelf publication needs reconciliation: ${JSON.stringify(receipt)}; ${observation.evidence.join(" ")}`,
      );
    }
    run.phase = "complete";
    await appendShelfRun(input.journal, run);
    return { outcome: "complete", index: "written", evidence };
  } catch (error) {
    evidence.reasons.push(
      error instanceof Error ? error.message : String(error),
    );
    if (run === undefined)
      return { outcome: "refused", index: "not-written", evidence };
    const recovery = await observeShelfRun(run, input.journal);
    evidence.recovery = recovery;
    const partial = publicationAttempted || recovery.state === "partial";
    run.phase = partial ? "partial" : "refused";
    run.evidence.push(...evidence.reasons);
    try {
      await appendShelfRun(input.journal, run);
    } catch (error) {
      evidence.reasons.push(
        `Outcome journal unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        outcome: "partial",
        index: publicationAttempted ? recovery.index : "not-written",
        evidence,
      };
    }
    if (!partial) return { outcome: "refused", index: "not-written", evidence };
    return {
      outcome: "partial",
      index: publicationAttempted
        ? recovery.index === "written"
          ? "published-unconfirmed"
          : recovery.index
        : "not-written",
      evidence,
    };
  } finally {
    if (ownedRuntime !== undefined) {
      try {
        const stat = await lstat(ownedRuntime.path, { bigint: true });
        if (
          !stat.isDirectory() ||
          !sameIdentity(identity(stat), ownedRuntime.identity)
        )
          evidence.reasons.push(
            `Shelf native runtime directory changed: ${ownedRuntime.path}.`,
          );
        else await rm(ownedRuntime.path, { recursive: true });
      } catch (error) {
        evidence.reasons.push(
          `Could not release Shelf native runtime ${ownedRuntime.path}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    await root.close();
  }
}

async function requireBooks(
  root: string,
  expected: ShelfIdentity,
  books: ShelfRun["books"],
  listing: string[],
): Promise<void> {
  await requireShelfRoot(root, expected);
  if (
    JSON.stringify(await createFileShelfReader(root).listBooks()) !==
    JSON.stringify(listing)
  )
    throw new Error("Shelf listing changed during apply.");
  for (const { row, observation } of books) {
    const name = row.entry.file;
    const current = await observeShelfFile(root, name);
    if (current === null || !sameFile(current, observation))
      throw new Error(`Approved Shelf bytes or identity changed: ${name}.`);
  }
}

async function requireIndex(
  root: string,
  expected: ShelfRun["initialIndex"],
): Promise<void> {
  const current = await observeShelfFile(root, SHELF_INDEX_FILENAME);
  if (
    expected === null
      ? current !== null
      : current === null || !sameFile(current, expected)
  )
    throw new Error("Shelf index changed before publication.");
}
