import { OperationalError } from "../operational-error.js";
import type { TaskExecutionReport } from "../tasks/task-execution-types.js";
import type { OperationTool } from "./types.js";

export function createTaskPlanTool(
  apply: (plan: unknown) => Promise<TaskExecutionReport>,
): OperationTool {
  return {
    name: "tasks_apply_plan",
    title: "Apply an exact task plan",
    description:
      "Apply one immutable Tasks plan after fresh preflight, or reconcile a previously sent plan with its original operation ID. Use direct Owner-confirmed completion for new Module completions.",
    fields: [
      {
        name: "plan_json",
        description:
          "Immutable TaskExecutionPlan v1 JSON. Use the fresh register's listId and providerSnapshot, the exact target, a stable operationId, operation and policyVersion. Creation requires sourceOccurrenceId.",
        required: true,
      },
    ],
    call: async (values) => {
      const report = await apply(parseJson(values.get("plan_json")));
      return { report, failed: report.outcome !== "applied" };
    },
  };
}

function parseJson(value: string | undefined): unknown {
  if (value === undefined)
    throw new OperationalError("invalid-arguments", "plan_json is required.");
  try {
    return JSON.parse(value);
  } catch {
    throw new OperationalError(
      "invalid-arguments",
      "plan_json must be valid JSON.",
    );
  }
}
