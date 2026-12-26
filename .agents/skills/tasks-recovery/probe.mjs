import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  createFileTaskOperationJournal,
  taskExecutionPlanDigest,
} from "./product.mjs";

const phases = ["prepared", "uncertain", "verified", "applied", "rejected"];
let schedules = 0;
for (const phase of phases)
  for (const taskId of [null, "provider-A", "provider-B"])
    for (const changed of [false, true]) {
      const root = await mkdtemp(join(process.env.TMPDIR, "task-journal-"));
      try {
        const plan = {
          schemaVersion: 1,
          operationId: "operation",
          target: { kind: "module", key: "fixture", title: "Fixture" },
          listId: "fixture-list",
          expectedSnapshot: "0".repeat(64),
          operation: { name: "create", title: "Task" },
          sourceOccurrenceId: "fixture-occurrence",
          policyVersion: "fixture-v1",
        };
        const record = {
          schemaVersion: 1,
          plan,
          planDigest: taskExecutionPlanDigest(plan),
          phase: "prepared",
          taskId: null,
        };
        const scope = { operationId: plan.operationId, listId: plan.listId };
        const write = (value) =>
          createFileTaskOperationJournal(root).withOwner(scope, (s) =>
            s.write(value),
          );
        await write(record);
        record.taskId = "provider-A";
        await write(record);
        if (phase !== "prepared") {
          record.phase = phase === "applied" ? "verified" : phase;
          await write(record);
        }
        if (phase === "applied") {
          record.phase = phase;
          await write(record);
        }
        const before = structuredClone(record);
        const next = structuredClone(record);
        next.taskId = taskId;
        if (changed) {
          next.plan.operation.title = "Changed";
          next.planDigest = taskExecutionPlanDigest(next.plan);
        }
        let rejected = false;
        try {
          await write(next);
        } catch (error) {
          const expected =
            taskId === null && (phase === "verified" || phase === "applied")
              ? "Verified task journal has no identity."
              : "Task journal identity changed.";
          assert.equal(
            error?.message,
            expected,
            "expected the journal identity refusal",
          );
          rejected = true;
        }
        assert.equal(
          rejected,
          changed || taskId !== "provider-A",
          "exact journal identity mutation must be rejected",
        );
        const persisted = await createFileTaskOperationJournal(root).withOwner(
          scope,
          (s) => s.read(),
        );
        assert.deepEqual(
          persisted,
          before,
          "confirmed journal identity must survive new-owner replay",
        );
        schedules++;
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }
console.log(
  JSON.stringify({
    schedules,
    assertion: "confirmed journal identity preserved across new-owner replay",
  }),
);
