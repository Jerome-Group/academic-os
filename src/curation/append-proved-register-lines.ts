import { lstat, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";

import { sha256 } from "../checksum.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { replaceMountedFile } from "../mounted/replace-mounted-file.js";
import type {
  CurationRegisterJournal,
  CurationRegisterJournalSubject,
} from "./curation-register-journal.js";
import { hashSource } from "./hash-source.js";

const registerPath = writtenControlPaths.curationRegister;

export interface PendingRegisterAppend {
  module: string;
  semester: string;
  observedSha256: string;
  sources: ReadonlyArray<{ location: string; sha256: string }>;
  artifacts: ReadonlyArray<{ location: string; sha256: string | undefined }>;
  lines: readonly string[];
}

export interface RegisterAppendRoots {
  driveMount: string;
  moduleRoots: ReadonlyMap<string, string>;
}

export interface RegisterAppendOutcome {
  appended: number;
  written: Set<string>;
  // Preflight refusals leave every register unchanged.
  refusals: string[];
  // A stopped write may follow confirmed appends. Never roll them back.
  stopped?: { module: string; evidence: string };
}

export async function appendProvedRegisterLines(input: {
  pending: readonly PendingRegisterAppend[];
  roots: RegisterAppendRoots;
  stateRoot: string;
  journal: () => Promise<CurationRegisterJournal>;
}): Promise<RegisterAppendOutcome> {
  const proven: Array<{
    pending: PendingRegisterAppend;
    target: string;
    contents: string;
  }> = [];
  const refusals: string[] = [];
  for (const pending of input.pending) {
    const provedRegister = await proveRegister(pending, input.roots);
    if ("refusal" in provedRegister) {
      refusals.push(provedRegister.refusal);
      continue;
    }
    refusals.push(...(await unprovedInputs(pending, input.roots)));
    proven.push({
      pending,
      target: provedRegister.target,
      contents: appendedRegister(provedRegister.current, pending.lines),
    });
  }
  if (refusals.length > 0) {
    return { appended: 0, written: new Set(), refusals };
  }

  let journalPromise: Promise<CurationRegisterJournal> | undefined;
  const written = new Set<string>();
  let appended = 0;
  for (const { pending, target, contents } of proven) {
    const subject: CurationRegisterJournalSubject = {
      module: pending.module,
      semester: pending.semester,
      path: registerPath,
    };
    const to = sha256(contents);
    const owned = await withJournalMutationOwner(
      {
        stateRoot: input.stateRoot,
        journalPath: join(
          input.stateRoot,
          "curation-registers",
          `${sha256(target.toLowerCase())}.jsonl`,
        ),
      },
      async () => {
        journalPromise ??= input.journal();
        const journal = await journalPromise;
        await journal.append({
          ...subject,
          type: "intent",
          appended: pending.lines.length,
          from: pending.observedSha256,
          to,
        });
        const fresh = await proveRegister(pending, input.roots);
        const changedInputs = await unprovedInputs(pending, input.roots);
        let evidence: string | undefined;
        if ("refusal" in fresh) evidence = fresh.refusal;
        else if (fresh.target !== target)
          evidence =
            "the register identity changed during ownership acquisition.";
        else if (changedInputs.length > 0) evidence = changedInputs.join("\n");
        else evidence = await writeRegister(pending, target, contents, to);
        if (evidence !== undefined)
          await journal.append({ ...subject, type: "refused", evidence });
        else
          await journal.append({
            ...subject,
            type: "result",
            outcome: "appended",
          });
        return evidence;
      },
    );
    const evidence =
      owned.kind === "owned"
        ? owned.value
        : owned.reason === "busy"
          ? "another invocation owns this curation register; retry after it finishes."
          : `curation register mutation ownership is unavailable. ${owned.evidence}`;
    if (evidence !== undefined) {
      return {
        appended,
        written,
        refusals: [`${pending.module} ${registerPath}: ${evidence}`],
        stopped: { module: pending.module, evidence },
      };
    }
    written.add(pending.module);
    appended += pending.lines.length;
  }
  return { appended, written, refusals: [] };
}

async function unprovedInputs(
  pending: PendingRegisterAppend,
  roots: RegisterAppendRoots,
): Promise<string[]> {
  const moduleRoot = roots.moduleRoots.get(pending.module);
  if (moduleRoot === undefined) {
    return [`${pending.module}: no module root is configured.`];
  }
  const refusals: string[] = [];
  for (const source of pending.sources) {
    const digests = await hashSource(join(moduleRoot, source.location));
    if (digests?.sha256 !== source.sha256) {
      refusals.push(
        `${pending.module} ${source.location}: the source changed after it was read for this run.`,
      );
    }
  }
  for (const artifact of pending.artifacts) {
    const target = join(moduleRoot, artifact.location);
    const unchanged =
      artifact.sha256 === undefined
        ? await lstat(target).then(
            () => false,
            (error: unknown) =>
              error instanceof Error &&
              "code" in error &&
              error.code === "ENOENT",
          )
        : (await hashSource(target))?.sha256 === artifact.sha256;
    if (!unchanged) {
      refusals.push(
        `${pending.module} ${artifact.location}: the destination changed after it was read for this run.`,
      );
    }
  }
  return refusals;
}

async function writeRegister(
  pending: PendingRegisterAppend,
  target: string,
  contents: string,
  expectedSha256: string,
): Promise<string | undefined> {
  try {
    await replaceMountedFile({
      path: target,
      contents,
      expectedSha256: pending.observedSha256,
      readContents: readOptional,
    });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const written = await readOptional(target);
  return written !== undefined && sha256(written) === expectedSha256
    ? undefined
    : "the register did not arrive intact.";
}

async function proveRegister(
  pending: PendingRegisterAppend,
  roots: RegisterAppendRoots,
): Promise<{ target: string; current: string } | { refusal: string }> {
  const where = `${pending.module} ${registerPath}`;
  const moduleRoot = roots.moduleRoots.get(pending.module);
  if (moduleRoot === undefined) {
    return { refusal: `${where}: no module root is configured.` };
  }
  const target = join(moduleRoot, registerPath);
  const metadata = await lstat(target).catch(() => undefined);
  if (metadata === undefined) {
    return { refusal: `${where}: the register disappeared after it was read.` };
  }
  if (metadata.isSymbolicLink() || !metadata.isFile()) {
    return { refusal: `${where}: the target is not an ordinary file.` };
  }
  const resolved = await realpath(target).catch(() => undefined);
  if (
    resolved === undefined ||
    !isContainedBy(roots.driveMount, resolved) ||
    !isContainedBy(moduleRoot, resolved)
  ) {
    return {
      refusal: `${where}: the target resolves outside its own module folder on the Drive mount.`,
    };
  }
  const current = await readOptional(target);
  if (current === undefined || sha256(current) !== pending.observedSha256) {
    return {
      refusal: `${where}: the register changed after it was read for this run.`,
    };
  }
  return { target: resolved, current };
}

// Preserve existing line endings and terminate an unfinished line before appending.
function appendedRegister(current: string, lines: readonly string[]): string {
  const history =
    current === "" || current.endsWith("\n") ? current : `${current}\n`;
  return `${history}${lines.map((line) => `${line}\n`).join("")}`;
}

async function readOptional(path: string): Promise<string | undefined> {
  return await readFile(path, "utf8").catch(() => undefined);
}
