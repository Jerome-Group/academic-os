import { configuredTaskRecoveryStore } from "./configured-task-recovery.js";
import { sha256 } from "../checksum.js";
import { createFileTaskRefreshReceiptStore } from "./file-task-refresh-receipt-store.js";
import {
  planCohortAudit,
  resolveConfiguredAuditTarget,
} from "../cohort/index.js";
import {
  type AcademicConfig,
  type ConfiguredModule,
  requireActiveResearchProject,
  resolveConfiguredResearchProject,
  type ResolvedResearchProject,
} from "../config/index.js";
import {
  resolveConfiguredResearchProjectRoots,
  type LocalConfig,
} from "../mounted/index.js";
import { createDeferredTaskRegisterStore } from "./deferred-task-register-store.js";
import { createResearchTaskRegisterStore } from "./research-task-register-store.js";
import {
  moduleTaskRegisterTarget,
  type TaskRefreshTarget,
  type TaskRegisterTarget,
} from "./refresh-task-registers.js";

export function configuredTaskTarget(
  config: AcademicConfig,
  module: ConfiguredModule,
): TaskRefreshTarget {
  return taskTarget(
    config,
    resolveConfiguredAuditTarget(config, module.semester, module.module),
  );
}

export function cohortTaskTargets(config: AcademicConfig): TaskRefreshTarget[] {
  return planCohortAudit(config).targets.map((target) =>
    taskTarget(config, target),
  );
}

export function activeTaskRegisterTargets(
  config: AcademicConfig,
): TaskRegisterTarget[] {
  return [
    ...cohortTaskTargets(config).map(moduleTaskRegisterTarget),
    ...activeResearchProjectTaskTargets(config),
  ];
}

export function configuredResearchProjectTaskTarget(
  config: AcademicConfig,
  key: string,
  options: { requireActive?: boolean } = {},
): TaskRegisterTarget {
  const project = resolveConfiguredResearchProject(config, key);
  return researchTaskTarget(
    config,
    options.requireActive === true
      ? requireActiveResearchProject(project)
      : project,
  );
}

export function activeResearchProjectTaskTargets(
  config: AcademicConfig,
): TaskRegisterTarget[] {
  return Object.keys(config.research?.projects ?? {})
    .sort()
    .map((key) => resolveConfiguredResearchProject(config, key))
    .filter(({ status }) => status === "active")
    .map((project) => researchTaskTarget(config, project));
}

function taskTarget(
  config: AcademicConfig,
  target: LocalConfig,
): TaskRefreshTarget {
  const registerTarget = {
    semester: target.semester,
    module: target.module,
    registerStore: createDeferredTaskRegisterStore(target),
  };
  return {
    ...registerTarget,
    ...refreshEvidence(
      config,
      moduleTaskRegisterTarget(registerTarget).identity,
      target.semesterRoots[target.semester],
      target.module,
    ),
  };
}

function researchTaskTarget(
  config: AcademicConfig,
  project: ResolvedResearchProject,
): TaskRegisterTarget {
  const identity: TaskRegisterTarget["identity"] = {
    kind: "research-project",
    key: project.key,
    title: project.taskListTitle ?? project.folder,
  };
  return {
    identity,
    ...refreshEvidence(config, identity, project.root, project.folder),
    registerStore: createResearchTaskRegisterStore({
      project,
      resolveRoot: async () =>
        (
          await resolveConfiguredResearchProjectRoots(config, project.key, {
            requireProject: true,
          })
        ).projectRoot,
      stateRoot: config.stateRoot,
    }),
  };
}

function refreshEvidence(
  config: AcademicConfig,
  target: TaskRegisterTarget["identity"],
  root: string | undefined,
  folder: string,
) {
  return {
    recoveryStore: configuredTaskRecoveryStore(config),
    receiptStore: createFileTaskRefreshReceiptStore({
      stateRoot: config.stateRoot,
      driveMount: config.driveMount,
      target,
    }),
    configBinding: sha256(
      JSON.stringify({
        stateRoot: config.stateRoot,
        driveMount: config.driveMount,
        root,
        folder,
        target,
        scheduledRead: config.tasks?.credentials.scheduledRead,
      }),
    ),
  };
}
