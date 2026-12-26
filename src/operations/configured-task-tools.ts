import { resolveConfiguredAuditTarget } from "../cohort/index.js";
import { loadCohortTasksConfig } from "../commands/load-cohort-tasks-config.js";
import { resolveStateRoot } from "../config/index.js";
import { resolveTarget } from "../mounted/index.js";
import { readConfiguredTaskPlan } from "../tasks/configured-task-executor.js";
import { applyConfiguredTaskMutation } from "../tasks/configured-task-timing.js";
import { createDirectTaskOperation } from "../tasks/direct-task-operation.js";
import {
  configuredResearchProjectTaskTarget,
  configuredTaskTarget,
  createGoogleTaskRefreshReader,
} from "../tasks/index.js";
import { finalStudyTool } from "./final-study-tool.js";
import { createTaskTools } from "./task-tools.js";
import type { OperationTool } from "./types.js";

export async function configuredTaskTools(
  configPath: string,
): Promise<OperationTool[]> {
  const { config, tasks } = await loadCohortTasksConfig(configPath);
  const reader = createGoogleTaskRefreshReader(tasks.credentials.scheduledRead);
  const port = {
    target: (module: { semester: string; module: string }) =>
      configuredTaskTarget(config, module),
    researchProjectTarget: (key: string) =>
      configuredResearchProjectTaskTarget(config, key, { requireActive: true }),
    reader,
    apply: createDirectTaskOperation({
      reader,
      readPlan: async (operationId) =>
        readConfiguredTaskPlan(await resolveStateRoot(config), operationId),
      applyPlan: (plan, timing, reconcileCreate) =>
        applyConfiguredTaskMutation({
          configPath,
          plan,
          ...(timing && { timing }),
          ...(reconcileCreate && { reconcileCreate }),
          executionMode: "evidenced",
        }),
    }),
  };
  return [
    ...createTaskTools(port),
    finalStudyTool(
      port,
      async ({ semester, module }) =>
        (
          await resolveTarget(
            resolveConfiguredAuditTarget(config, semester, module),
          )
        ).moduleRoot,
    ),
  ];
}
