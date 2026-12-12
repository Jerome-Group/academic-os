import assert from "node:assert/strict";
import { test } from "node:test";
import { createTaskPlanTool } from "../../src/operations/task-plan-tools.js";

test("the exact-plan tool forwards the supplied plan and reports a conflict", async () => {
  const received: unknown[] = [];
  const tool = createTaskPlanTool(async (plan) => {
    received.push(plan);
    return {
      schemaVersion: 1,
      operationId: "fixture-op",
      taskId: null,
      registerFresh: false,
      outcome: "conflict",
      code: "stale-snapshot",
    };
  });
  const plan = { schemaVersion: 1, opaque: "exact supplied fixture" };
  const result = await tool.call(
    new Map([["plan_json", JSON.stringify(plan)]]),
  );
  assert.equal(result.failed, true);
  assert.equal((result.report as { code: string }).code, "stale-snapshot");
  assert.deepEqual(received, [plan]);
  await assert.rejects(
    tool.call(new Map([["plan_json", "{invalid"]])),
    /valid JSON/u,
  );
  await assert.rejects(tool.call(new Map()), /required/u);
  assert.deepEqual(received, [plan]);
});
