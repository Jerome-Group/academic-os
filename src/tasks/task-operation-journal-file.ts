import { randomUUID } from "node:crypto";
import type { BigIntStats } from "node:fs";
import {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  unlink,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { sha256 } from "../checksum.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import {
  parseTaskExecutionPlan,
  taskExecutionPlanDigest,
} from "./task-execution-plan.js";
import type {
  TaskExpectedEffect,
  TaskOperationJournal,
  TaskOperationJournalRecord,
} from "./task-execution-types.js";
import { hasCode, readPrivateFile } from "./task-recovery-files.js";
import type { TaskTargetIdentity } from "./types.js";

export class TaskOperationOwnershipError extends Error {
  readonly code = "owner-busy";
}
export class TaskOperationOccurrenceError extends Error {
  readonly code = "source-occurrence-reserved";
}

export function createFileTaskOperationJournal(
  stateRoot: string,
): TaskOperationJournal {
  return {
    withOwner: async (scope, run) => {
      const requested = join(stateRoot, "task-operations");
      await mkdir(requested, { recursive: true, mode: 0o700 });
      const metadata = await lstat(requested);
      if (
        !metadata.isDirectory() ||
        metadata.isSymbolicLink() ||
        metadata.uid !== process.getuid?.() ||
        (metadata.mode & 0o777) !== 0o700
      )
        throw new Error(
          "Task operation storage must be an ordinary private directory.",
        );
      const directory = await realpath(requested);
      const sourceKey =
        scope.sourceOccurrence === undefined
          ? undefined
          : sha256(
              JSON.stringify([
                scope.sourceOccurrence.target.kind,
                scope.sourceOccurrence.target.key,
                scope.sourceOccurrence.id,
              ]),
            );
      const sourcePath =
        sourceKey === undefined
          ? undefined
          : join(directory, `source-${sourceKey}.json`);
      const keys = [
        `list:${scope.listId}`,
        `operation:${scope.operationId}`,
        ...(sourceKey === undefined ? [] : [`source:${sourceKey}`]),
      ].sort();
      for (const key of keys) {
        try {
          await lstat(join(directory, `${sha256(key)}.lock`));
          throw new TaskOperationOwnershipError(
            "Legacy task ownership evidence requires explicit reconciliation.",
          );
        } catch (error) {
          if (!hasCode(error, "ENOENT")) throw error;
        }
      }
      return withOwners(
        directory,
        keys.map((key) => join(directory, `owner-${sha256(key)}.journal`)),
        async () => {
          if (sourceKey !== undefined) {
            const claim = await lstat(
              join(directory, `restore-source-${sourceKey}.json`),
            ).catch((error: unknown) => {
              if (hasCode(error, "ENOENT")) return undefined;
              throw error;
            });
            if (claim !== undefined)
              throw new TaskOperationOccurrenceError(
                "A restore already reserves this exact source occurrence; reconcile its original receipt.",
              );
          }
          if (sourcePath !== undefined)
            await checkOccurrence(sourcePath, scope.operationId);
          let publishedOccurrence: OccurrencePublication | undefined;
          const path = join(directory, `${sha256(scope.operationId)}.json`);
          const read = () => readJournal(path, scope.operationId, scope.listId);
          let active = true;
          let pending: Promise<unknown> = Promise.resolve();
          const admitted: Promise<unknown>[] = [];
          const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
            if (!active)
              return Promise.reject(
                new Error("Task operation ownership has ended."),
              );
            const next = pending.then(operation);
            pending = next;
            admitted.push(next);
            void next.catch(() => undefined);
            return next;
          };
          let outcome:
            | { ok: true; value: Awaited<ReturnType<typeof run>> }
            | { ok: false; error: unknown };
          try {
            outcome = {
              ok: true,
              value: await run({
                read: () => enqueue(read),
                write: (record) => {
                  const captured = structuredClone(record);
                  return enqueue(async () => {
                    const checked = parseJournal(captured);
                    if (
                      checked.plan.operationId !== scope.operationId ||
                      checked.plan.listId !== scope.listId
                    )
                      throw new Error("Task journal scope mismatch.");
                    const previous = await read();
                    assertTransition(previous, checked);
                    if (sourcePath !== undefined) {
                      const current = await checkOccurrence(
                        sourcePath,
                        scope.operationId,
                        publishedOccurrence,
                      );
                      if (!current) {
                        const contents = JSON.stringify({
                          operationId: scope.operationId,
                        });
                        const revision = await replaceSynced(
                          directory,
                          sourcePath,
                          contents,
                          true,
                        );
                        publishedOccurrence =
                          revision === undefined
                            ? undefined
                            : { contents, revision };
                      }
                    }
                    await replaceSynced(
                      directory,
                      path,
                      JSON.stringify(checked),
                    );
                  });
                },
              }),
            };
          } catch (error) {
            outcome = { ok: false, error };
          } finally {
            active = false;
          }
          const settled = await Promise.allSettled(admitted);
          if (!outcome.ok) throw outcome.error;
          const failed = settled.find((item) => item.status === "rejected");
          if (failed?.status === "rejected") throw failed.reason;
          return outcome.value;
        },
      );
    },
  };
}

export async function supersedeUnsentFinishPlan(
  stateRoot: string,
  plan: TaskOperationJournalRecord["plan"],
  successor: string,
) {
  if (!plan.operationId.startsWith("finish:")) return false;
  const planDigest = taskExecutionPlanDigest(plan);
  const create = plan.operation.name === "create";
  return createFileTaskOperationJournal(stateRoot).withOwner(
    {
      operationId: plan.operationId,
      listId: plan.listId,
      ...(create &&
        plan.sourceOccurrenceId && {
          sourceOccurrence: {
            target: plan.target,
            id: plan.sourceOccurrenceId,
          },
        }),
    },
    async (session) => {
      const before = await session.read();
      if (before && before.planDigest !== planDigest) return false;
      if (before?.phase === "superseded") return before.successor === successor;
      if (
        before &&
        (before.phase !== "prepared" || (create && before.taskId !== null))
      )
        return false;
      await session.write({
        ...before,
        schemaVersion: 1,
        plan,
        planDigest,
        phase: "superseded",
        successor,
        taskId: plan.operation.name === "create" ? null : plan.operation.taskId,
      });
      return true;
    },
  );
}

async function withOwners<T>(
  stateRoot: string,
  paths: readonly string[],
  run: () => Promise<T>,
): Promise<T> {
  const [path, ...remaining] = paths;
  if (path === undefined) return run();
  const owned = await withJournalMutationOwner(
    { stateRoot, journalPath: path },
    () => withOwners(stateRoot, remaining, run),
  );
  if (owned.kind === "refused") {
    if (owned.reason === "busy")
      throw new TaskOperationOwnershipError(owned.evidence);
    throw new Error(owned.evidence);
  }
  return owned.value;
}

function parseJournal(value: unknown): TaskOperationJournalRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Invalid task journal.");
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some(
      (key) =>
        ![
          "schemaVersion",
          "plan",
          "planDigest",
          "phase",
          "taskId",
          "effect",
          "verifiedTaskSnapshot",
          "successor",
          "reconciliationRef",
        ].includes(key),
    )
  )
    throw new Error("Unknown task journal field.");
  const plan = parseTaskExecutionPlan(record.plan);
  const phase = record.phase;
  if (
    record.schemaVersion !== 1 ||
    record.planDigest !== taskExecutionPlanDigest(plan) ||
    typeof phase !== "string" ||
    ![
      "prepared",
      "uncertain",
      "verified",
      "applied",
      "rejected",
      "superseded",
    ].includes(phase) ||
    !(
      record.taskId === null ||
      (typeof record.taskId === "string" && record.taskId.trim() !== "")
    )
  )
    throw new Error("Invalid task journal evidence.");
  if ((phase === "verified" || phase === "applied") && record.taskId === null)
    throw new Error("Verified task journal has no identity.");
  if (
    (plan.operation.name !== "create" &&
      record.taskId !== plan.operation.taskId) ||
    (plan.operation.name === "create" &&
      phase === "prepared" &&
      record.effect !== undefined &&
      record.taskId !== null)
  )
    throw new Error(
      "Task journal operation has a conflicting provider identity.",
    );
  const effect = parseEffect(record.effect, plan.operation.name);
  const verifiedTaskSnapshot = optionalDigest(record.verifiedTaskSnapshot);
  if (
    verifiedTaskSnapshot !== undefined &&
    ((phase !== "verified" && phase !== "applied") ||
      plan.operation.name === "cancel")
  )
    throw new Error("Unexpected verified Task snapshot.");
  const successor = record.successor;
  const reconciliationRef = record.reconciliationRef;
  if (
    (phase === "superseded"
      ? !/^finish:[a-f0-9]{64}$/u.test(plan.operationId) ||
        typeof successor !== "string" ||
        !/^finish:[a-f0-9]{64}$/u.test(successor) ||
        successor === plan.operationId ||
        (plan.operation.name === "create" && record.taskId !== null)
      : successor !== undefined) ||
    (reconciliationRef !== undefined &&
      (plan.operation.name !== "create" ||
        record.taskId === null ||
        !["verified", "applied"].includes(phase) ||
        typeof reconciliationRef !== "string" ||
        reconciliationRef.length > 512 ||
        reconciliationRef.trim() === "" ||
        /\p{Cc}/u.test(reconciliationRef)))
  )
    throw new Error("Invalid Task operation reconciliation.");
  return {
    schemaVersion: 1,
    plan,
    ...(typeof successor === "string" && { successor }),
    ...(typeof reconciliationRef === "string" && { reconciliationRef }),
    ...(effect === undefined ? {} : { effect }),
    ...(verifiedTaskSnapshot === undefined ? {} : { verifiedTaskSnapshot }),
    planDigest: record.planDigest,
    phase: phase as TaskOperationJournalRecord["phase"],
    taskId: record.taskId,
  };
}

function optionalDigest(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/u.test(value))
    throw new Error("Invalid Task journal digest.");
  return value;
}

function parseEffect(
  value: unknown,
  operation: TaskOperationJournalRecord["plan"]["operation"]["name"],
): TaskExpectedEffect | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    operation === "cancel" ||
    Object.keys(value).some(
      (key) =>
        ![
          "task",
          "alreadyCompleted",
          "unchangedCompletion",
          "localOnly",
          "nativeDate",
          "previousProvenance",
        ].includes(key),
    )
  )
    throw new Error("Invalid expected Task effect.");
  const {
    task,
    alreadyCompleted,
    unchangedCompletion,
    localOnly,
    nativeDate,
    previousProvenance,
  } = value as Record<string, unknown>;
  const taskDigest = optionalDigest(task);
  const provenanceDigest = optionalDigest(previousProvenance);
  if (
    taskDigest === undefined ||
    (alreadyCompleted !== undefined &&
      (alreadyCompleted !== true || operation !== "complete")) ||
    (unchangedCompletion !== undefined &&
      (typeof unchangedCompletion !== "string" || alreadyCompleted !== true)) ||
    (localOnly !== undefined &&
      (localOnly !== true || operation !== "change")) ||
    (nativeDate !== undefined &&
      (nativeDate !== true || operation !== "change")) ||
    (provenanceDigest !== undefined && operation !== "change")
  )
    throw new Error("Invalid expected Task effect.");
  return {
    task: taskDigest,
    ...(alreadyCompleted === true ? { alreadyCompleted } : {}),
    ...(typeof unchangedCompletion === "string" ? { unchangedCompletion } : {}),
    ...(localOnly === true ? { localOnly } : {}),
    ...(nativeDate === true ? { nativeDate } : {}),
    ...(provenanceDigest === undefined
      ? {}
      : { previousProvenance: provenanceDigest }),
  };
}

async function readJournal(path: string, operationId: string, listId?: string) {
  try {
    const record = parseJournal(
      JSON.parse(await readPrivateFile(path, 1024 * 1024)),
    );
    if (
      record.plan.operationId !== operationId ||
      (listId !== undefined && record.plan.listId !== listId)
    )
      throw new Error("Task journal scope mismatch.");
    return record;
  } catch (error) {
    if (hasCode(error, "ENOENT")) return undefined;
    throw error;
  }
}

export async function readTaskOperationPlan(
  stateRoot: string,
  operationId: string,
) {
  return (await readTaskOperationRecord(stateRoot, operationId))?.plan;
}

export async function readTaskOperationRecord(
  stateRoot: string,
  operationId: string,
): Promise<TaskOperationJournalRecord | undefined> {
  const entry = await historyDirectory(stateRoot);
  if (entry === undefined) return undefined;
  return readJournal(
    join(entry.directory, `${sha256(operationId)}.json`),
    operationId,
  );
}

function assertTransition(
  previous: TaskOperationJournalRecord | undefined,
  next: TaskOperationJournalRecord,
): void {
  if (previous === undefined) {
    if (next.phase !== "prepared" && next.phase !== "superseded")
      throw new Error("Task journal must begin before sending.");
    return;
  }
  if (
    previous.planDigest !== next.planDigest ||
    (previous.successor !== undefined &&
      previous.successor !== next.successor) ||
    (previous.reconciliationRef !== undefined &&
      previous.reconciliationRef !== next.reconciliationRef) ||
    (previous.reconciliationRef === undefined &&
      next.reconciliationRef !== undefined &&
      (previous.phase !== "uncertain" || previous.taskId !== null)) ||
    (previous.taskId !== null && previous.taskId !== next.taskId) ||
    ((previous.effect !== undefined || previous.phase !== "prepared") &&
      !isDeepStrictEqual(previous.effect, next.effect)) ||
    (previous.verifiedTaskSnapshot !== undefined &&
      previous.verifiedTaskSnapshot !== next.verifiedTaskSnapshot)
  )
    throw new Error("Task journal identity changed.");
  const allowed: Record<
    TaskOperationJournalRecord["phase"],
    readonly TaskOperationJournalRecord["phase"][]
  > = {
    prepared: ["prepared", "uncertain", "verified", "rejected", "superseded"],
    uncertain: ["uncertain", "verified", "rejected"],
    verified: ["verified", "applied"],
    applied: ["applied"],
    rejected: ["rejected"],
    superseded: ["superseded"],
  };
  if (!allowed[previous.phase].includes(next.phase))
    throw new Error("Task journal cannot rewind execution.");
}

async function replaceSynced(
  directory: string,
  path: string,
  contents: string,
  trackRevision = false,
): Promise<string | undefined> {
  const temporary = join(directory, `.${randomUUID()}.tmp`);
  try {
    const file = await open(temporary, "wx", 0o600);
    let revision: string | undefined;
    try {
      await file.writeFile(contents, "utf8");
      await file.sync();
      if (trackRevision) {
        await rename(temporary, path);
        revision = occurrenceRevision(await file.stat({ bigint: true }));
      }
    } finally {
      await file.close();
    }
    if (!trackRevision) await rename(temporary, path);
    const parent = await open(directory, "r");
    try {
      await parent.sync();
    } finally {
      await parent.close();
    }
    if ((await readPrivateFile(path, 1024 * 1024)) !== contents)
      throw new Error("Task journal publication did not verify.");
    return revision;
  } finally {
    await unlink(temporary).catch((error: unknown) => {
      if (!hasCode(error, "ENOENT")) throw error;
    });
  }
}

interface OccurrencePublication {
  contents: string;
  revision: string;
}

function occurrenceRevision(info: BigIntStats): string {
  const { dev, ino, ctimeNs, mtimeNs, birthtimeNs, mode, uid, nlink, size } =
    info;
  return [dev, ino, ctimeNs, mtimeNs, birthtimeNs, mode, uid, nlink, size].join(
    "/",
  );
}

async function checkOccurrence(
  path: string,
  operationId: string,
  published?: OccurrencePublication,
): Promise<boolean> {
  try {
    const before =
      published === undefined
        ? undefined
        : occurrenceRevision(await lstat(path, { bigint: true }));
    const contents = await readPrivateFile(path, 4096);
    const reserved: unknown = JSON.parse(contents);
    if (
      typeof reserved !== "object" ||
      reserved === null ||
      Array.isArray(reserved) ||
      Object.keys(reserved).length !== 1 ||
      typeof Reflect.get(reserved, "operationId") !== "string"
    )
      throw new Error("Invalid source occurrence reservation.");
    const previousId = Reflect.get(reserved, "operationId") as string;
    if (previousId !== operationId) {
      const previousPath = join(dirname(path), `${sha256(previousId)}.json`);
      const previous = await readJournal(previousPath, previousId);
      if (previous === undefined)
        throw new Error(
          "Prior source journal is unavailable; retain its reservation.",
        );
      const occurrence = previous.plan.sourceOccurrenceId;
      const expectedName =
        occurrence === undefined
          ? undefined
          : `source-${sha256(JSON.stringify([previous.plan.target.kind, previous.plan.target.key, occurrence]))}.json`;
      if (
        previous.plan.operationId !== previousId ||
        previous.plan.operation.name !== "create" ||
        basename(path) !== expectedName
      )
        throw new Error(
          "Prior source reservation does not match its exact journal.",
        );
      if (
        previous.taskId !== null ||
        (previous.phase !== "prepared" &&
          previous.phase !== "rejected" &&
          !(
            previous.phase === "superseded" &&
            previous.successor === operationId
          ))
      )
        throw new TaskOperationOccurrenceError(
          "A source occurrence already belongs to an operation that may have applied.",
        );
    }
    return (
      published !== undefined &&
      contents === published.contents &&
      before === published.revision &&
      occurrenceRevision(await lstat(path, { bigint: true })) === before
    );
  } catch (error) {
    if (!hasCode(error, "ENOENT")) throw error;
    return false;
  }
}

export interface TaskCreationSource {
  sourceOccurrenceId: string;
  operationId: string;
  phase: TaskOperationJournalRecord["phase"];
}

export async function findTaskCreationSource(
  stateRoot: string,
  input: {
    target: Pick<TaskTargetIdentity, "kind" | "key">;
    listId: string;
    taskId: string;
  },
): Promise<TaskCreationSource | undefined> {
  let directory: string;
  try {
    const requested = join(stateRoot, "task-operations");
    const metadata = await lstat(requested);
    if (
      !metadata.isDirectory() ||
      metadata.isSymbolicLink() ||
      metadata.uid !== process.getuid?.() ||
      (metadata.mode & 0o777) !== 0o700
    )
      throw new Error(
        "Task operation storage must be an ordinary private directory.",
      );
    directory = await realpath(requested);
  } catch (error) {
    if (hasCode(error, "ENOENT")) return undefined;
    throw error;
  }
  const owner = join(
    directory,
    `owner-${sha256(`list:${input.listId}`)}.journal`,
  );
  return withOwners(directory, [owner], async () => {
    const found: TaskCreationSource[] = [];
    for (const name of (await readdir(directory))
      .filter((item) => /^[a-f0-9]{64}\.json$/u.test(item))
      .sort()) {
      const path = join(directory, name);
      const record = parseJournal(
        JSON.parse(await readPrivateFile(path, 1024 * 1024)),
      );
      if (name !== `${sha256(record.plan.operationId)}.json`)
        throw new Error("Task creation history identity mismatch.");
      const { plan } = record;
      if (
        plan.operation.name !== "create" ||
        record.taskId !== input.taskId ||
        plan.listId !== input.listId ||
        plan.target.kind !== input.target.kind ||
        plan.target.key !== input.target.key ||
        plan.sourceOccurrenceId === undefined
      )
        continue;
      found.push({
        sourceOccurrenceId: plan.sourceOccurrenceId,
        operationId: plan.operationId,
        phase: record.phase,
      });
    }
    if (found.length > 1)
      throw new Error(
        "Conflicting exact task creation identities require reconciliation.",
      );
    return found[0];
  });
}

// Atomic journal publication lets a recovery capture observe source evidence without re-entering
// the list owner already held by an exact-plan executor.
export async function readTaskCreationHistory(
  stateRoot: string,
  input: { target: Pick<TaskTargetIdentity, "kind" | "key">; listId: string },
): Promise<TaskOperationJournalRecord[]> {
  return (await readTaskOperationHistory(stateRoot, input)).filter(
    (record) => record.plan.operation.name === "create",
  );
}

async function historyDirectory(stateRoot: string) {
  const directory = join(stateRoot, "task-operations");
  const info = await lstat(directory, { bigint: true }).catch(
    (error: unknown) => {
      if (hasCode(error, "ENOENT")) return undefined;
      throw error;
    },
  );
  if (info === undefined) return undefined;
  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    Number(info.uid) !== process.getuid?.() ||
    (info.mode & 0o777n) !== 0o700n
  )
    throw new Error("Unsafe task creation history storage.");
  return { directory, info };
}

// Every journal publication renames a new file into this private directory.
export async function creationHistoryRevision(stateRoot: string) {
  const entry = await historyDirectory(stateRoot);
  if (!entry) return "absent";
  const { dev, ino, ctimeNs, mtimeNs } = entry.info;
  return [dev, ino, ctimeNs, mtimeNs].join("/");
}

async function readTaskOperationHistory(
  stateRoot: string,
  input: { target: Pick<TaskTargetIdentity, "kind" | "key">; listId: string },
): Promise<TaskOperationJournalRecord[]> {
  const entry = await historyDirectory(stateRoot);
  if (!entry) return [];
  const { directory } = entry;
  const records: TaskOperationJournalRecord[] = [];
  for (const name of (await readdir(directory))
    .filter((name) => /^[a-f0-9]{64}\.json$/u.test(name))
    .sort()) {
    const path = join(directory, name);
    const record = parseJournal(
      JSON.parse(await readPrivateFile(path, 1024 * 1024)),
    );
    if (name !== `${sha256(record.plan.operationId)}.json`)
      throw new Error("Task creation history identity mismatch.");
    if (
      record.plan.target.kind === input.target.kind &&
      record.plan.target.key === input.target.key &&
      record.plan.listId === input.listId
    )
      records.push(record);
  }
  return records;
}
