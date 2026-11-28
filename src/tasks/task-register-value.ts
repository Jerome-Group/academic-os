import { isDeepStrictEqual } from "node:util";
import { taskStatuses } from "../contract/task-register.js";
import { OperationalError } from "../operational-error.js";
import { isDoDate } from "./do-date.js";
import type {
  TaskRegister,
  TaskRegisterEntry,
  TaskRegisterProvenance,
  TaskStatus,
} from "./types.js";

export function readTaskRegisterValue(
  value: unknown,
  registerPath: string,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[],
): TaskRegister {
  if (!isRecord(value)) throw invalidRegister(registerPath);
  const listId = readListId(value.list_id, registerPath);
  const tasks = value.tasks ?? [];
  if (!Array.isArray(tasks)) throw invalidRegister(registerPath);
  const entries = tasks.map((entry) =>
    readEntry(entry, registerPath, provenanceKeys),
  );
  const ids = entries.flatMap((entry) =>
    entry.taskId === undefined ? [] : [entry.taskId],
  );
  if (new Set(ids).size !== ids.length || ids.includes(""))
    throw invalidRegister(registerPath);
  return { ...(listId === undefined ? {} : { listId }), tasks: entries };
}

export function taskRegisterValue(
  register: TaskRegister,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[],
): Record<string, unknown> {
  return {
    ...(register.listId === undefined ? {} : { list_id: register.listId }),
    tasks: register.tasks.map((entry) => ({
      ...(entry.taskId === undefined ? {} : { task_id: entry.taskId }),
      title: entry.title,
      ...(entry.doDate === undefined ? {} : { do_date: entry.doDate }),
      status: entry.status,
      ...(entry.notes === undefined ? {} : { notes: entry.notes }),
      ...serializedProvenance(entry.provenance, provenanceKeys),
    })),
  };
}

function rowIdentity(entry: TaskRegisterEntry): string {
  return entry.taskId === undefined
    ? `draft:${JSON.stringify(entry)}`
    : `task:${entry.taskId}`;
}

export function taskEntryFields(
  entry: TaskRegisterEntry,
  includeAbsent = true,
): Record<string, unknown> {
  const fields = {
    task_id: entry.taskId,
    title: entry.title,
    do_date: entry.doDate,
    status: entry.status,
    notes: entry.notes,
    provenance: entry.provenance,
  };
  return includeAbsent
    ? fields
    : Object.fromEntries(
        Object.entries(fields).filter(([, value]) => value !== undefined),
      );
}

function readListId(value: unknown, registerPath: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || value === "") {
    throw invalidRegister(registerPath);
  }
  return value;
}

function readEntry(
  value: unknown,
  registerPath: string,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[],
): TaskRegisterEntry {
  if (!isRecord(value) || typeof value.title !== "string") {
    throw invalidRegister(registerPath);
  }
  const status = readStatus(value.status, registerPath);
  const taskId = optionalText(value.task_id, registerPath);
  const notes = optionalText(value.notes, registerPath);
  return {
    ...(taskId === undefined ? {} : { taskId }),
    title: value.title,
    ...(value.do_date === undefined
      ? {}
      : { doDate: readDoDate(value.do_date, registerPath) }),
    status,
    ...(notes === undefined ? {} : { notes }),
    ...(value.provenance === undefined
      ? {}
      : {
          provenance: readProvenance(
            value.provenance,
            registerPath,
            provenanceKeys,
          ),
        }),
  };
}

function readStatus(value: unknown, registerPath: string): TaskStatus {
  const status = taskStatuses.find((candidate) => candidate === value);
  if (status === undefined) throw invalidRegister(registerPath);
  return status;
}

// A register carrying a time is one to fix by hand rather than one to silently truncate: the
// time is the only evidence that somebody meant a deadline.
function readDoDate(value: unknown, registerPath: string): string {
  if (!isDoDate(value)) throw invalidRegister(registerPath);
  return value;
}

function readProvenance(
  value: unknown,
  registerPath: string,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[],
): TaskRegisterProvenance {
  if (!isRecord(value)) throw invalidRegister(registerPath);
  if (unsupportedProvenanceKeys(value, provenanceKeys).length > 0) {
    throw invalidRegister(registerPath);
  }
  const provenance: TaskRegisterProvenance = {};
  for (const key of provenanceKeys) {
    const text = optionalText(value[key], registerPath);
    if (text !== undefined) provenance[key] = text;
  }
  return provenance;
}

function optionalText(
  value: unknown,
  registerPath: string,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw invalidRegister(registerPath);
  return value;
}

export function invalidRegister(registerPath: string): OperationalError {
  return new OperationalError(
    "operational-failure",
    `The configured ${registerPath} is not a readable Task register.`,
  );
}

function serializedProvenance(
  provenance: TaskRegisterProvenance | undefined,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[],
): { provenance?: TaskRegisterProvenance } {
  if (provenance === undefined) return {};
  const unsupported = unsupportedProvenanceKeys(provenance, provenanceKeys);
  if (unsupported.length > 0) {
    throw new OperationalError(
      "invalid-arguments",
      `The Task-register target does not support provenance fields ${unsupported.join(", ")}.`,
    );
  }
  const selected: TaskRegisterProvenance = {};
  for (const key of provenanceKeys) {
    const value = provenance[key];
    if (value !== undefined) selected[key] = value;
  }
  return Object.keys(selected).length === 0 ? {} : { provenance: selected };
}

function unsupportedProvenanceKeys(
  provenance: object,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[],
): string[] {
  const supported = new Set<string>(provenanceKeys);
  return Object.entries(provenance).flatMap(([key, value]) =>
    value !== undefined && !supported.has(key) ? [key] : [],
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function retainedTaskRowIndexes(
  previous: readonly TaskRegisterEntry[],
  intended: readonly TaskRegisterEntry[],
  registerPath: string,
): Array<number | undefined> {
  const identities = new Map<string, { indices: number[]; next: number }>();
  for (const [index, entry] of previous.entries()) {
    const key = rowIdentity(entry);
    const bucket = identities.get(key);
    if (bucket === undefined)
      identities.set(key, { indices: [index], next: 0 });
    else bucket.indices.push(index);
  }
  let retained = 0;
  const indexes = intended.map((entry) => {
    const bucket = identities.get(rowIdentity(entry));
    if (bucket === undefined) return undefined;
    const index = bucket.indices[bucket.next];
    if (index === undefined) return undefined;
    bucket.next += 1;
    retained += 1;
    return index;
  });
  if (retained !== previous.length)
    throw invalidRegister(`${registerPath}: unmatched existing rows`);
  return indexes;
}

export function updateTaskRegisterValue(
  original: Record<string, unknown> | undefined,
  register: TaskRegister,
  registerPath: string,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[],
): Record<string, unknown> {
  const projection = taskRegisterValue(register, provenanceKeys);
  const intended = readTaskRegisterValue(
    projection,
    registerPath,
    provenanceKeys,
  );
  if (original === undefined) return projection;
  const previous = readTaskRegisterValue(
    original,
    registerPath,
    provenanceKeys,
  );
  if (isDeepStrictEqual(previous, intended)) return original;

  const expected = { ...original };
  if (previous.listId !== intended.listId) {
    if (intended.listId === undefined) delete expected.list_id;
    else expected.list_id = intended.listId;
  }
  const rows = Array.isArray(original.tasks) ? original.tasks : [];
  const indexes = retainedTaskRowIndexes(
    previous.tasks,
    intended.tasks,
    registerPath,
  );
  expected.tasks = intended.tasks.map((entry, position) => {
    const index = indexes[position];
    if (index === undefined) return taskEntryFields(entry, false);
    const raw: unknown = rows[index];
    const old = previous.tasks[index];
    if (!isRecord(raw) || old === undefined)
      throw invalidRegister(registerPath);
    const revised = { ...raw };
    const before = taskEntryFields(old);
    for (const [key, value] of Object.entries(taskEntryFields(entry))) {
      if (isDeepStrictEqual(before[key], value)) continue;
      if (value === undefined) delete revised[key];
      else revised[key] = value;
    }
    return revised;
  });
  return expected;
}
