import { lstat, readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../checksum.js";
import {
  groupNumberedRecords,
  type NumberedRecord,
  numberedRecordId,
  type PaperBinding,
  recordIdentity,
  recordNumberKey,
  replacementNumbers,
  resolveRecordReplacement,
} from "../contract/numbered-record.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import { OperationalError } from "../operational-error.js";
import {
  locatedRecord,
  readRecordRenames,
  requireRenameSources,
  pastPaperRecords as records,
} from "./record-renames.js";

export interface FinalReviewRecord {
  path: string;
  taskId?: string;
}

type StudyEvidence =
  "reviewed" | "attempted" | "preparation" | "partial" | "unknown";

export interface FinalStudyRecord extends FinalReviewRecord {
  mode?: "review" | "attempt";
  studyEvidence: StudyEvidence;
  taskListId?: string;
  retirement?: "close-open" | "record-completed";
}

function recordEvidence(
  path: string,
  fields: Record<string, unknown>,
  identity: NumberedRecord["identity"],
): FinalStudyRecord {
  const nonempty = (value: unknown) =>
    typeof value === "string" && value.trim() !== "" ? value : undefined;
  const taskId = nonempty(fields.task_id);
  const taskListId = nonempty(fields.task_list_id);
  const mode =
    identity.mode === "final-review"
      ? "review"
      : identity.mode === "final-attempt"
        ? "attempt"
        : undefined;
  const evidence = fields.study_evidence;
  const disposition = fields.task_disposition;
  const action = fields.retirement_action;
  const retirement =
    disposition === "administrative-retirement" &&
    mode &&
    taskId &&
    taskListId &&
    nonempty(fields.retirement_authority) &&
    (action === "close-open" || action === "record-completed")
      ? action
      : undefined;
  let studyEvidence: StudyEvidence = "unknown";
  if (fields.kind === "session") {
    if (evidence === "partial" || evidence === "preparation")
      studyEvidence = evidence;
    if (fields.status === "complete" && disposition === undefined) {
      if (mode === "review" && evidence === "reviewed")
        studyEvidence = evidence;
      if (mode === "attempt" && evidence === "attempted")
        studyEvidence = evidence;
    }
  }
  return {
    path,
    studyEvidence,
    ...(mode && { mode }),
    ...(taskId && { taskId }),
    ...(taskListId && { taskListId }),
    ...(retirement && { retirement }),
  };
}

export async function readFinalReviewRecords(
  root: string,
  questions: string,
  papers: readonly PaperBinding[],
): Promise<FinalReviewRecord[]> {
  return (await readFinalStudyRecords(root, questions, papers)).flatMap(
    ({ path, taskId, studyEvidence }) =>
      studyEvidence === "reviewed" ? [{ path, ...(taskId && { taskId }) }] : [],
  );
}

export async function readFinalStudyRecords(
  root: string,
  questions: string,
  papers: readonly PaperBinding[],
): Promise<FinalStudyRecord[]> {
  let directory = root;
  for (const component of records) {
    directory = join(directory, component);
    const metadata = await lstat(directory).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return undefined;
      throw error;
    });
    if (metadata === undefined) return [];
    if (!metadata.isDirectory())
      throw new OperationalError(
        "invalid-target",
        `Past-paper records require an ordinary directory at ${component}.`,
      );
  }
  if ((await realpath(directory)) !== directory)
    throw new OperationalError(
      "invalid-target",
      "Past-paper records must be inside the Module.",
    );
  const renames = await readRecordRenames(root, papers);
  const entries: (NumberedRecord & {
    study?: FinalStudyRecord;
    supersedes: string[] | undefined;
  })[] = [];
  for (const name of await readdir(directory)) {
    const prefix = numberedRecordId(name);
    if (prefix === undefined) continue;
    const components = [...records, name];
    const path = components.join("/");
    const text = await readSafeFile(root, components, "Past-paper record");
    const fields = locatedRecord(path, text, renames)?.fields ?? {};
    const identity = recordIdentity(fields, true, papers);
    entries.push({
      number: recordNumberKey(prefix),
      path,
      sha256: sha256(text),
      identity,
      supersedes: replacementNumbers(fields.supersedes),
      ...(identity.questions === questions && {
        study: recordEvidence(path, fields, identity),
      }),
    });
  }
  requireRenameSources(renames, entries);
  const groups = groupNumberedRecords(entries);
  const recordsByIdentity = [...groups.values()].flat();
  const superseded = new Set<string>();
  const refuse = () =>
    new OperationalError(
      "ambiguous-target",
      "Check which past-paper record the numeric replacement refers to before using Review or Task evidence.",
    );
  const relevant = ({ identity }: NumberedRecord) =>
    identity.questions === questions;
  for (const entry of recordsByIdentity) {
    if (!entry.supersedes && relevant(entry)) throw refuse();
    for (const number of entry.supersedes ?? []) {
      const candidates = groups.get(number) ?? [];
      const resolution = resolveRecordReplacement(entry.identity, candidates);
      if ("unrelated" in resolution) continue;
      if (
        "unresolved" in resolution ||
        BigInt(number) >= BigInt(entry.number)
      ) {
        const possible =
          "unresolved" in resolution ? resolution.unresolved : candidates;
        if (relevant(entry) || possible.some(relevant)) throw refuse();
        continue;
      }
      const predecessor = resolution.predecessor.study;
      if (
        entry.study?.retirement &&
        predecessor &&
        ((predecessor.taskListId !== undefined &&
          predecessor.taskListId !== entry.study.taskListId) ||
          (predecessor.taskId !== undefined &&
            predecessor.taskId !== entry.study.taskId) ||
          predecessor.studyEvidence === "attempted" ||
          predecessor.studyEvidence === "reviewed")
      )
        throw refuse();
      superseded.add(resolution.predecessor.path);
    }
  }
  return recordsByIdentity.flatMap(({ path, study }) =>
    study && !superseded.has(path) ? [study] : [],
  );
}
