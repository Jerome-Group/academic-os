import { mkdtempSync, realpathSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { readConfiguredTaskPlan } from "../../src/tasks/configured-task-executor.js";
import {
  type ApplyDirectTaskOperation,
  createDirectTaskOperation,
} from "../../src/tasks/direct-task-operation.js";
import { createFileTaskRecoveryStore } from "../../src/tasks/file-task-recovery-store.js";
import type {
  TaskOperationWriter,
  TaskRefreshReader,
  TaskRegisterTarget,
} from "../../src/tasks/index.js";
import { executeTaskPlan } from "../../src/tasks/task-execution.js";
import { createFileTaskOperationJournal } from "../../src/tasks/task-operation-journal-file.js";

export function directTaskFixture(
  t: TestContext,
  list: { reader: TaskRefreshReader; writer: TaskOperationWriter },
  target: TaskRegisterTarget,
): ApplyDirectTaskOperation {
  const stateRoot = realpathSync(
    mkdtempSync(join(tmpdir(), "aos-direct-tools-")),
  );
  t.after(() => rm(stateRoot, { recursive: true, force: true }));
  const recoveryStore = createFileTaskRecoveryStore({
    stateRoot,
    excludedRoots: [process.cwd()],
  });
  const journal = createFileTaskOperationJournal(stateRoot);
  return createDirectTaskOperation({
    reader: list.reader,
    readPlan: (operationId) => readConfiguredTaskPlan(stateRoot, operationId),
    applyPlan: (plan, _timing, reconcileCreate) =>
      executeTaskPlan({
        ...list,
        plan,
        target: { ...target, recoveryStore },
        journal,
        executionMode: "evidenced",
        ...(reconcileCreate && { reconcileCreate }),
      }),
  });
}
