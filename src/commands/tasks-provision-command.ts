import { resolveConfiguredAuditTarget } from "../cohort/index.js";
import { OperationalError, resolveTarget } from "../mounted/index.js";
import {
  configuredResearchProjectTaskTarget,
  createGoogleTaskListReader,
  createGoogleTaskListWriter,
  provisionModuleTaskList,
  provisionTaskList,
  type TaskProvisionReport,
  type TaskResearchProjectProvisionReport,
} from "../tasks/index.js";
import { createModuleTaskRegisterStore } from "../tasks/module-task-register-store.js";
import { parseArgumentTokens } from "./argument-tokens.js";
import { loadCohortTasksConfig } from "./load-cohort-tasks-config.js";
import { tasksProvisionUsage } from "./usage.js";

export async function runTasksProvisionCommand(
  arguments_: string[],
  json: boolean,
): Promise<void> {
  const parsed = parseTasksProvisionArguments(arguments_);
  const { config, tasks } = await loadCohortTasksConfig(parsed.configPath);
  const { apply, recoverCreate } = parsed;
  const options = { apply, recoverCreate };
  const report =
    parsed.target.kind === "module"
      ? await provisionModule(config, tasks, parsed.target, options)
      : await provisionResearchProject(
          config,
          tasks,
          parsed.target.key,
          options,
        );
  process.stdout.write(
    json ? `${JSON.stringify(report, null, 2)}\n` : `${renderHuman(report)}\n`,
  );
}

type ProvisionOptions = Pick<
  Parameters<typeof provisionTaskList>[0],
  "apply" | "recoverCreate"
>;

function parseTasksProvisionArguments(
  arguments_: string[],
): ProvisionOptions & {
  configPath: string;
  target:
    | { kind: "module"; semester: string; module: string }
    | { kind: "research-project"; key: string };
} {
  const { values, flags } = parseArgumentTokens({
    arguments: arguments_,
    command: "provision",
    valueFlags: [
      "--config",
      "--semester",
      "--module",
      "--research-project",
      "--recover-list-id",
      "--owner-evidence",
    ],
    booleanFlags: ["--apply", "--json"],
    usage: tasksProvisionUsage,
  });
  const configPath = values.get("--config");
  const semester = values.get("--semester");
  const module = values.get("--module");
  const researchProject = values.get("--research-project");
  const listId = values.get("--recover-list-id");
  const ownerEvidence = values.get("--owner-evidence");
  const apply = flags.has("--apply");
  if (
    configPath === undefined ||
    (researchProject === undefined &&
      (semester === undefined || module === undefined)) ||
    (researchProject !== undefined &&
      (semester !== undefined || module !== undefined)) ||
    (semester === undefined) !== (module === undefined) ||
    (listId === undefined) !== (ownerEvidence === undefined) ||
    (listId !== undefined && !apply)
  ) {
    throw new OperationalError("invalid-arguments", tasksProvisionUsage);
  }
  return {
    configPath,
    target:
      researchProject === undefined
        ? {
            kind: "module",
            semester: semester as string,
            module: module as string,
          }
        : { kind: "research-project", key: researchProject },
    apply,
    recoverCreate:
      listId !== undefined && ownerEvidence !== undefined
        ? { listId, ownerEvidence }
        : undefined,
  };
}

async function provisionModule(
  config: Parameters<typeof resolveConfiguredAuditTarget>[0],
  tasks: Awaited<ReturnType<typeof loadCohortTasksConfig>>["tasks"],
  target: { semester: string; module: string },
  options: ProvisionOptions,
): Promise<TaskProvisionReport> {
  const configured = resolveConfiguredAuditTarget(
    config,
    target.semester,
    target.module,
  );
  const resolved = await resolveTarget(configured);
  return await provisionModuleTaskList({
    module: { semester: target.semester, module: target.module },
    state: config,
    reader: createGoogleTaskListReader(tasks.credentials.scheduledRead),
    writer: createGoogleTaskListWriter(tasks.credentials.interactiveWrite),
    registerStore: createModuleTaskRegisterStore(resolved),
    ...options,
  });
}

async function provisionResearchProject(
  config: Parameters<typeof configuredResearchProjectTaskTarget>[0],
  tasks: Awaited<ReturnType<typeof loadCohortTasksConfig>>["tasks"],
  key: string,
  options: ProvisionOptions,
): Promise<TaskResearchProjectProvisionReport> {
  const target = configuredResearchProjectTaskTarget(config, key, {
    requireActive: options.apply,
  });
  const provisioned = await provisionTaskList({
    target: target.identity,
    state: config,
    reader: createGoogleTaskListReader(tasks.credentials.scheduledRead),
    writer: createGoogleTaskListWriter(tasks.credentials.interactiveWrite),
    registerStore: target.registerStore,
    ...options,
  });
  return {
    schemaVersion: 1,
    command: "tasks provision",
    outcome: provisioned.outcome,
    researchProject: { key },
    list: provisioned.list,
    register: provisioned.register,
  };
}

function renderHuman(
  report: TaskProvisionReport | TaskResearchProjectProvisionReport,
): string {
  const target =
    "module" in report
      ? `${report.module.module} (${report.module.semester})`
      : `${report.list.title} (research project ${report.researchProject.key})`;
  return [
    `Tasks provision: ${report.outcome}`,
    `${target}: ${report.list.action.replace("-", " ")}`,
    `Register: ${report.register.replace("-", " ")}`,
  ].join("\n");
}
