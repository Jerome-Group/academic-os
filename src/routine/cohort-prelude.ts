import {
  type AcademicConfig,
  resolveShelfRoot,
  resolveStateRoot,
  resolveTasksConfig,
} from "../config/index.js";
import {
  readRecordAuthority,
  recordAuthorityPaths,
} from "../controls/record-selection.js";
import { runImportStatus } from "../imports/index.js";
import { type LocalConfig, resolveTarget } from "../mounted/index.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import {
  activeTaskRegisterTargets,
  configuredTaskTarget,
  createGoogleTaskRefreshReader,
  refreshTaskTargets,
  type TaskTargetRefreshReport,
  type TaskRefreshReader,
} from "../tasks/index.js";
import { openFileShelf } from "../textbooks/index.js";
import { planCohortAudit } from "../cohort/index.js";
import { importStatusPrelude } from "./import-status-prelude.js";
import type { MorningPreludePort, PreludeStepReport } from "./types.js";

// The prelude is the part of the morning that needs no judgment, so it is the part that runs before
// any session: importer evidence is checked, the shelf reaches the index, then every active module
// and research-project register catches up with its live list. The routine reads Google and writes nothing
// back to it.
export function createCohortPrelude(
  config: AcademicConfig,
  options: { modulesOnly?: boolean; taskReader?: TaskRefreshReader } = {},
): MorningPreludePort {
  return {
    inspectImports: async () =>
      importStatusPrelude(
        await runImportStatus({
          config,
          observedAt: new Date().toISOString(),
          maxAgeHours: 24,
        }),
      ),
    catchUpShelf: async () => {
      if (options.modulesOnly === true)
        return {
          step: "textbook-shelf-catch-up",
          outcome: "skipped",
          parked: 0,
          detail: ["Shared shelf writes excluded by modules-only scope."],
        };
      const [shelfRoot, stateRoot] = await Promise.all([
        resolveShelfRoot(config),
        resolveStateRoot(config),
      ]);
      const report = await (
        await openFileShelf({ shelfRoot, stateRoot })
      ).catchUp({ mode: "apply" });
      return {
        step: "textbook-shelf-catch-up",
        outcome: report.outcome,
        parked: report.counts.parked,
        detail: [
          `${report.counts.books} on the shelf, ${report.counts.indexed} already indexed, ${report.counts.appends} proposed; index ${report.index}`,
          ...report.appends.map(({ key, file }) => `Proposed ${key} — ${file}`),
          ...(report.mutation?.reasons ?? []),
          ...(report.mutation?.captures.map(
            (path) => `Retained index capture/proposal: ${path}`,
          ) ?? []),
          ...(report.mutation?.recovery === undefined
            ? []
            : [`Recovery: ${JSON.stringify(report.mutation.recovery)}`]),
          ...report.parked.map(
            (book) => `Parked ${book.file} — ${book.reason}; ${book.note}`,
          ),
        ],
        ...(["partial", "refused"].includes(report.outcome)
          ? {
              failure: {
                code: "shelf-mutation-incomplete",
                message: report.mutation?.reasons.join(" ") ?? report.outcome,
              },
            }
          : {}),
      };
    },
    pullTaskRegisters: async () => {
      const cohort = planCohortAudit(config);
      const readOnly = new Set<string>();
      for (const target of cohort.targets) {
        if (await hasReadOnlyTaskRegister(target))
          readOnly.add(`${target.semester}/${target.module}`);
      }
      const targets = (
        options.modulesOnly === true
          ? cohort.selection.included.map((module) => {
              const target = configuredTaskTarget(config, module);
              return {
                identity: {
                  kind: "module" as const,
                  key: `${module.semester}/${module.module}`,
                  title: module.module,
                },
                registerStore: target.registerStore,
              };
            })
          : activeTaskRegisterTargets(config)
      ).filter(
        ({ identity }) =>
          identity.kind !== "module" || !readOnly.has(identity.key),
      );
      const reports =
        targets.length === 0
          ? []
          : await refreshTaskTargets({
              targets,
              reader:
                options.taskReader ??
                createGoogleTaskRefreshReader(
                  resolveTasksConfig(config).credentials.scheduledRead,
                ),
            });
      const failed = reports.filter((target) => target.failure !== undefined);
      return {
        step: "task-register-pull",
        outcome: pullOutcome(reports),
        parked: 0,
        detail: [
          ...reports.map(
            (target) =>
              `${targetLabel(target)}: ${target.freshness}; ${target.changes.added} added, ${target.changes.updated} updated, ${target.changes.cancelled} newly cancelled`,
          ),
          ...[...readOnly].map(
            (target) =>
              `${target}: generated Task Register is read-only in this routine`,
          ),
        ],
        ...pullFailure(failed),
      } satisfies PreludeStepReport;
    },
  };
}

async function hasReadOnlyTaskRegister(config: LocalConfig): Promise<boolean> {
  try {
    const target = await resolveTarget(config);
    const authority = readRecordAuthority(
      target.module,
      await observeControlFiles(target.moduleRoot, recordAuthorityPaths),
    );
    return authority.kind === "canonical" && authority.headSha256 !== null;
  } catch {
    // The regular refresh reports unresolved or competing authority for this target.
    return false;
  }
}

// A target only reads stale when its own pull threw, so it always carries the reason: the prelude
// hands the Owner that reason rather than the word "stale", which says nothing they can act on.
function pullFailure(
  failed: readonly TaskTargetRefreshReport[],
): Pick<PreludeStepReport, "failure"> {
  return failed.length === 0
    ? {}
    : {
        failure: {
          code: "stale-task-register",
          message: failed
            .map(
              (target) => `${target.target.title}: ${target.failure?.message}`,
            )
            .join("; "),
        },
      };
}

function pullOutcome(
  reports: readonly TaskTargetRefreshReport[],
): "refreshed" | "partially-refreshed" | "stale" {
  const stale = reports.filter(({ freshness }) => freshness === "stale").length;
  return stale === 0
    ? "refreshed"
    : stale === reports.length
      ? "stale"
      : "partially-refreshed";
}

function targetLabel(report: TaskTargetRefreshReport): string {
  if (report.target.kind === "research-project") {
    return `${report.target.title} (research project)`;
  }
  return `${report.target.title} (${report.target.key.split("/")[0]})`;
}
