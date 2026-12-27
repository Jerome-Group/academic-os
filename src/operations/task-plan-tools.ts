import { OperationalError } from "../operational-error.js";
import type { TaskMutationReport } from "../tasks/configured-task-timing.js";
import type { TaskCreateReconciliation } from "../tasks/task-execution-types.js";
import { parseTaskTiming, type TaskTiming } from "../tasks/task-timing.js";
import { parseTransportJson } from "./parse-transport-json.js";
import {
  parseCreateEvidence,
  reconcileCreateField,
  timingField,
} from "./task-tools.js";
import type { OperationTool } from "./types.js";

export function createTaskPlanTool(
  apply: (
    plan: unknown,
    timing?: TaskTiming,
    reconcileCreate?: TaskCreateReconciliation,
  ) => Promise<TaskMutationReport>,
): OperationTool {
  return {
    name: "tasks_apply_plan",
    title: "Apply an exact task plan",
    description:
      "Apply one immutable Tasks plan after fresh preflight, or reconcile a previously sent plan with its original operation ID. Use the direct Task tool for a new Module completion after the scoped work is finished.",
    fields: [
      {
        name: "plan_json",
        description:
          "Immutable TaskExecutionPlan v1 JSON. Set listId from the fresh register and expectedSnapshot to its providerSnapshot. Supply the exact target, stable operationId, operation and policyVersion. Creation requires sourceOccurrenceId.",
        required: true,
      },
      timingField,
      {
        ...reconcileCreateField,
        description:
          "For an unknown create only, supply the confirmed exact Task ID and owner evidence reference as taskId and ownerRef. Repeat the original immutable plan. Sends no new create.",
      },
    ],
    call: async (values) => {
      const report = await apply(
        parseJson(values.get("plan_json")),
        parseTaskTiming(values.get("timing_json")),
        parseCreateEvidence(values.get(reconcileCreateField.name)),
      );
      return { report, failed: report.outcome !== "applied" };
    },
  };
}

function parseJson(value: string | undefined): unknown {
  if (value === undefined)
    throw new OperationalError("invalid-arguments", "plan_json is required.");
  try {
    return parseTransportJson(Buffer.from(value));
  } catch {
    throw new OperationalError(
      "invalid-arguments",
      "plan_json must be valid JSON.",
    );
  }
}
