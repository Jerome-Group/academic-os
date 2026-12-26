import { sha256 } from "../checksum.js";
import { isDoDate, liveDoDate } from "./do-date.js";
import type {
  TaskCreateReconciliation,
  TaskExecutionPlan,
  TaskOperationJournalRecord,
} from "./task-execution-types.js";
import { safeTaskAssignmentLink } from "./task-observation-privacy.js";
import type {
  LiveTask,
  TaskOperation,
  TaskRegisterProvenance,
} from "./types.js";

export function parseTaskCreateReconciliation(
  value: unknown,
): TaskCreateReconciliation {
  const evidence = record(value);
  keys(evidence, ["taskId", "ownerRef"]);
  const taskId = text(evidence.taskId, 512);
  const ownerRef = text(evidence.ownerRef, 512);
  if (
    [taskId, ownerRef].some(
      (field) => field !== field.trim() || /\p{Cc}/u.test(field),
    )
  )
    throw new Error("Invalid exact Task creation evidence.");
  return { taskId, ownerRef };
}

export function parseTaskExecutionPlan(value: unknown): TaskExecutionPlan {
  const plan = record(value);
  keys(plan, [
    "schemaVersion",
    "operationId",
    "target",
    "listId",
    "expectedSnapshot",
    "operation",
    "sourceOccurrenceId",
    "createTimingDigest",
    "policyVersion",
  ]);
  if (plan.schemaVersion !== 1)
    throw new Error("Unsupported task execution plan.");
  const target = record(plan.target);
  keys(target, ["kind", "key", "title"]);
  if (target.kind !== "module" && target.kind !== "research-project")
    throw new Error("Invalid task target.");
  const operation = parseOperation(plan.operation, target.kind);
  const sourceOccurrenceId = optionalText(plan.sourceOccurrenceId);
  if (operation.name === "create" && sourceOccurrenceId === undefined)
    throw new Error("A create requires an exact source occurrence.");
  const createTimingDigest = optionalText(plan.createTimingDigest);
  if (
    createTimingDigest !== undefined &&
    (operation.name !== "create" || !/^[a-f0-9]{64}$/u.test(createTimingDigest))
  )
    throw new Error("Invalid Task creation timing digest.");
  const expectedSnapshot = text(plan.expectedSnapshot);
  if (!/^[a-f0-9]{64}$/u.test(expectedSnapshot))
    throw new Error("Invalid expected task snapshot.");
  return {
    schemaVersion: 1,
    operationId: text(plan.operationId, 200),
    target: {
      kind: target.kind,
      key: text(target.key),
      title: text(target.title),
    },
    listId: text(plan.listId),
    expectedSnapshot,
    operation,
    ...(sourceOccurrenceId === undefined ? {} : { sourceOccurrenceId }),
    ...(createTimingDigest === undefined ? {} : { createTimingDigest }),
    policyVersion: text(plan.policyVersion, 200),
  };
}

export function taskExecutionSnapshot(tasks: readonly LiveTask[]): string {
  if (!Array.isArray(tasks)) throw new Error("Invalid provider task snapshot.");
  const ids = new Set<string>();
  const entries = Array.from(tasks, (task) => {
    const value = record(task);
    const id = text(value.id);
    if (ids.has(id)) throw new Error("Duplicate provider task identity.");
    ids.add(id);
    if (
      value.status !== undefined &&
      value.status !== "needsAction" &&
      value.status !== "completed"
    )
      throw new Error("Invalid provider task status.");
    return {
      id,
      title: providerText(value.title) ?? "",
      notes: providerText(value.notes) ?? "",
      due: providerDate(value.due),
      status: value.status ?? "needsAction",
      deleted: providerBoolean(value.deleted),
      hidden: providerBoolean(value.hidden),
      etag: providerText(value.etag),
      updated: providerText(value.updated),
      completed: providerDate(value.completed),
      parent: providerText(value.parent),
      position: providerText(value.position),
      ...(value.deadline === undefined
        ? {}
        : { deadline: providerDate(value.deadline) }),
      ...(value.assignmentInfo === undefined
        ? {}
        : {
            assignmentInfo: canonicalProviderAssignment(value.assignmentInfo),
          }),
    };
  });
  entries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sha256(JSON.stringify(entries));
}

export function taskExecutionPlanDigest(plan: TaskExecutionPlan): string {
  return sha256(JSON.stringify(canonical(parseTaskExecutionPlan(plan))));
}

export function isPreparedTaskTimingReadback(
  record: TaskOperationJournalRecord,
) {
  const {
    phase,
    effect,
    taskId,
    plan: { operation },
  } = record;
  if (phase !== "prepared" || !effect || taskId === null) return false;
  return (
    (operation.name === "complete" && effect.alreadyCompleted === true) ||
    (operation.name === "change" && effect.localOnly === true)
  );
}

function parseOperation(
  value: unknown,
  kind: "module" | "research-project",
): TaskOperation {
  const operation = record(value);
  if (operation.name === "create") {
    keys(operation, ["name", "title", "doDate", "notes", "provenance"]);
    const doDate = date(operation.doDate);
    const notes = parseNotes(operation.notes);
    const provenance = parseProvenance(operation.provenance, kind);
    return {
      name: "create",
      title: text(operation.title),
      ...(doDate === undefined ? {} : { doDate }),
      ...(notes === undefined ? {} : { notes }),
      ...(provenance === undefined ? {} : { provenance }),
    };
  }
  if (operation.name === "change") {
    keys(operation, [
      "name",
      "taskId",
      "title",
      "doDate",
      "notes",
      "provenance",
    ]);
    const title = optionalText(operation.title);
    const doDate = date(operation.doDate);
    const notes = parseNotes(operation.notes);
    const provenance = parseProvenance(operation.provenance, kind);
    if (
      title === undefined &&
      doDate === undefined &&
      notes === undefined &&
      (provenance === undefined || Object.keys(provenance).length === 0)
    )
      throw new Error("A change requires exact fields.");
    return {
      name: "change",
      taskId: text(operation.taskId),
      ...(title === undefined ? {} : { title }),
      ...(doDate === undefined ? {} : { doDate }),
      ...(notes === undefined ? {} : { notes }),
      ...(provenance === undefined ? {} : { provenance }),
    };
  }
  if (operation.name === "complete" || operation.name === "cancel") {
    keys(operation, ["name", "taskId"]);
    return { name: operation.name, taskId: text(operation.taskId) };
  }
  throw new Error("Invalid task operation.");
}

function parseProvenance(
  value: unknown,
  kind: "module" | "research-project",
): TaskRegisterProvenance | undefined {
  if (value === undefined) return undefined;
  const provenance = record(value);
  const allowed =
    kind === "module"
      ? ["assessment", "source", "milestone"]
      : [
          "assessment",
          "source",
          "milestone",
          "claim",
          "meeting",
          "deliverable",
        ];
  keys(provenance, allowed);
  return Object.fromEntries(
    allowed.flatMap((key) =>
      provenance[key] === undefined ? [] : [[key, text(provenance[key])]],
    ),
  );
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Expected an object.");
  return value as Record<string, unknown>;
}

function keys(
  value: Record<string, unknown>,
  allowed: readonly string[],
): void {
  if (Object.keys(value).some((key) => !allowed.includes(key)))
    throw new Error("Unknown task plan field.");
}

function text(value: unknown, maximum = 1024): string {
  if (
    typeof value !== "string" ||
    value.trim() === "" ||
    value.length > maximum
  )
    throw new Error("Invalid task plan text.");
  return value;
}

function optionalText(value: unknown): string | undefined {
  return value === undefined ? undefined : text(value);
}

function parseNotes(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 8192)
    throw new Error("Invalid task notes.");
  return value;
}

function date(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (!isDoDate(value))
    throw new Error("A task do-date must be a calendar day.");
  return value;
}

function providerText(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== "string")
    throw new Error("Invalid provider task field.");
  return value;
}

function providerDate(value: unknown): string | null {
  const date = providerText(value);
  if (
    date !== null &&
    date !== "" &&
    (liveDoDate(date) === undefined || !Number.isFinite(Date.parse(date)))
  )
    throw new Error("Invalid provider Task date.");
  return date;
}

function providerBoolean(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value !== "boolean")
    throw new Error("Invalid provider task flag.");
  return value;
}

function canonicalProviderAssignment(value: unknown): unknown {
  const assignment = record(value);
  const link = providerText(assignment.linkToTask);
  return {
    surfaceType: providerText(assignment.surfaceType),
    linkToTask: link === null ? null : (safeTaskAssignmentLink(link) ?? null),
    driveFileId:
      assignment.driveResourceInfo === undefined
        ? null
        : providerText(record(assignment.driveResourceInfo).driveFileId),
    space:
      assignment.spaceInfo === undefined
        ? null
        : providerText(record(assignment.spaceInfo).space),
  };
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => [key, canonical(item)]),
  );
}
