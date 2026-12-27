import { readFile } from "node:fs/promises";
import { OperationalError } from "../operational-error.js";
import { parseTransportJson } from "../operations/parse-transport-json.js";
import { applyConfiguredTaskMutation } from "../tasks/configured-task-timing.js";
import { parseTaskCreateReconciliation } from "../tasks/task-execution-plan.js";
import { parseTaskTiming } from "../tasks/task-timing.js";
import { parseArgumentTokens } from "./argument-tokens.js";
import { tasksApplyPlanUsage } from "./usage.js";

export async function runTasksApplyPlanCommand(
  arguments_: string[],
  json: boolean,
): Promise<void> {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command: "apply-plan",
    valueFlags: ["--config", "--plan", "--timing", "--reconcile-create"],
    booleanFlags: ["--json"],
    usage: tasksApplyPlanUsage,
  });
  const configPath = values.get("--config");
  const planPath = values.get("--plan");
  if (configPath === undefined || planPath === undefined)
    throw new OperationalError("invalid-arguments", tasksApplyPlanUsage);
  let plan: unknown;
  try {
    plan = parseTransportJson(await readFile(planPath));
  } catch {
    throw new OperationalError(
      "invalid-arguments",
      "The task plan must be a readable JSON document.",
    );
  }
  const timingPath = values.get("--timing");
  const timing =
    timingPath === undefined
      ? undefined
      : parseTaskTiming(
          await readFile(timingPath).catch(() => {
            throw new OperationalError(
              "invalid-arguments",
              "The --timing file must be readable JSON.",
            );
          }),
          "the --timing file",
        );
  const reconciliationPath = values.get("--reconcile-create");
  const reconcileCreate =
    reconciliationPath === undefined
      ? undefined
      : await readFile(reconciliationPath)
          .then((file) =>
            parseTaskCreateReconciliation(parseTransportJson(file)),
          )
          .catch(() => {
            throw new OperationalError(
              "invalid-arguments",
              "The create reconciliation file needs the exact taskId and ownerRef.",
            );
          });
  const report = await applyConfiguredTaskMutation({
    configPath,
    plan,
    ...(timing && { timing }),
    ...(reconcileCreate && { reconcileCreate }),
  });
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `Task plan: ${report.outcome}${report.next ? ` · ${report.next}` : ""}\n`,
  );
  if (report.outcome !== "applied") process.exitCode = 2;
}
