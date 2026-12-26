import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import { sha256 } from "../checksum.js";
import { isDoDate } from "../tasks/do-date.js";
import { isPreparedTaskTimingReadback } from "../tasks/task-execution-plan.js";
import { readTaskOperationRecord } from "../tasks/task-operation-journal-file.js";
import {
  parseTaskTiming,
  type TaskTiming,
  taskTimingDigest,
} from "../tasks/task-timing.js";
import { journalTargetKey, withFinishDatabase } from "./journal-storage.js";
import type { Target } from "./request.js";

export const taskTimingActivity = "native-clock";

export function taskTimingSession(target: Target, operationId: string) {
  return `task:${sha256(JSON.stringify([target, operationId]))}`;
}
const pageSize = 20;
const columns =
  "session, operation_id, plan_digest, evidence_ref, definition_digest, fallback_date, timing";

type TimingHandoff = {
  sessionId: string;
  operationId: string;
  planDigest: string;
  evidenceRef: string;
  definitionDigest: string;
  fallbackDate: string;
  timing?: TaskTiming;
};

type TimingHandle = Pick<
  TimingHandoff,
  "sessionId" | "operationId" | "planDigest"
>;

function identifier(
  row: Record<string, SQLOutputValue>,
  column: string,
): string {
  const value = row[column];
  if (typeof value !== "string" || value.length === 0)
    throw new Error("Invalid Task timing handoff.");
  return value;
}

function handle(row: Record<string, SQLOutputValue>): TimingHandle {
  return {
    sessionId: identifier(row, "session"),
    operationId: identifier(row, "operation_id"),
    planDigest: identifier(row, "plan_digest"),
  };
}

function handoff(row: Record<string, SQLOutputValue>): TimingHandoff {
  const timing =
    row.timing === null
      ? undefined
      : parseTaskTiming(identifier(row, "timing"));
  const identity = handle(row);
  const evidenceRef = identifier(row, "evidence_ref");
  const definitionDigest = identifier(row, "definition_digest");
  const fallbackDate = identifier(row, "fallback_date");
  if (
    evidenceRef !== `task:${identity.planDigest}:${taskTimingDigest(timing)}` ||
    !/^[a-f0-9]{64}$/u.test(definitionDigest) ||
    !isDoDate(fallbackDate)
  )
    throw new Error("Task timing handoff evidence does not match.");
  return {
    ...identity,
    evidenceRef,
    definitionDigest,
    fallbackDate,
    ...(timing && { timing }),
  };
}

export async function retainTaskTimingHandoff(
  stateRoot: string,
  target: Target,
  entry: TimingHandoff,
): Promise<TimingHandoff | undefined> {
  return withFinishDatabase(stateRoot, true, async (database) => {
    if (!database) throw new Error("Task timing handoffs unavailable.");
    const key = journalTargetKey(target);
    if (
      database
        .prepare(
          "SELECT 1 FROM revisions WHERE target = ? AND session = ? AND activity = ? AND evidence_ref = ? LIMIT 1",
        )
        .get(key, entry.sessionId, taskTimingActivity, entry.evidenceRef)
    )
      return entry;
    database
      .prepare(
        `INSERT INTO task_timing_handoffs (target, ${columns})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(target, session) DO NOTHING`,
      )
      .run(
        key,
        entry.sessionId,
        entry.operationId,
        entry.planDigest,
        entry.evidenceRef,
        entry.definitionDigest,
        entry.fallbackDate,
        entry.timing === undefined ? null : JSON.stringify(entry.timing),
      );
    const row = database
      .prepare(
        `SELECT ${columns} FROM task_timing_handoffs WHERE target = ? AND session = ?`,
      )
      .get(key, entry.sessionId);
    if (!row)
      throw new Error("Task timing handoff publication did not verify.");
    const saved = handoff(row);
    if (
      saved.operationId === entry.operationId &&
      saved.planDigest === entry.planDigest &&
      saved.evidenceRef === entry.evidenceRef &&
      saved.definitionDigest === entry.definitionDigest
    )
      return saved;
  });
}

export function taskTimingHandoffPage(
  database: DatabaseSync | undefined,
  target: Target,
  offset: number,
) {
  const rows = database
    ? database
        .prepare(
          `SELECT session, operation_id, plan_digest FROM task_timing_handoffs
         WHERE target = ? ORDER BY session LIMIT ? OFFSET ?`,
        )
        .all(journalTargetKey(target), pageSize + 1, offset)
    : [];
  return {
    handles: rows.slice(0, pageSize).map(handle),
    ...(rows.length > pageSize && { nextOffset: offset + pageSize }),
  };
}

export async function readPendingTaskTimingHandoff(
  stateRoot: string,
  target: Target,
  sessionId: string,
) {
  return withFinishDatabase(stateRoot, false, async (database) => {
    if (!database) return;
    const row = database
      .prepare(
        `SELECT ${columns} FROM task_timing_handoffs WHERE target = ? AND session = ?`,
      )
      .get(journalTargetKey(target), sessionId);
    return row && handoff(row);
  });
}

export async function readReconciliationTaskOperation(
  stateRoot: string,
  target: Target,
  entry: TimingHandle,
) {
  const record = await readTaskOperationRecord(stateRoot, entry.operationId);
  if (!record) return;
  const { plan, planDigest, phase } = record;
  const expected =
    "module" in target
      ? { kind: "module", key: `${target.semester}/${target.module}` }
      : { kind: "research-project", key: target.researchProject };
  if (
    entry.sessionId !== taskTimingSession(target, entry.operationId) ||
    planDigest !== entry.planDigest ||
    plan.target.kind !== expected.kind ||
    plan.target.key !== expected.key
  )
    throw new Error("Task timing handoff conflicts with its operation.");
  if (
    phase === "uncertain" ||
    phase === "verified" ||
    phase === "applied" ||
    isPreparedTaskTimingReadback(record)
  )
    return record;
}

export async function taskTimingRecoveryHandles(
  stateRoot: string,
  target: Target,
  entries: TimingHandle[],
) {
  const operations = [];
  for (const entry of entries) {
    const record = await readReconciliationTaskOperation(
      stateRoot,
      target,
      entry,
    );
    if (record)
      operations.push({
        ...entry,
        activityId: taskTimingActivity,
        taskId: record.taskId,
      });
  }
  return operations;
}

export function clearPublishedTaskTimingHandoff(
  database: DatabaseSync,
  target: string,
  session: string,
  activity: string,
  evidenceRef: string,
) {
  if (activity !== taskTimingActivity) return;
  database
    .prepare(
      "DELETE FROM task_timing_handoffs WHERE target = ? AND session = ? AND evidence_ref = ?",
    )
    .run(target, session, evidenceRef);
}
