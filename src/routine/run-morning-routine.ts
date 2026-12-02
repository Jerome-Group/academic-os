import type { ConfiguredModule, RoutineConfig } from "../config/index.js";
import { isQuietMaintenanceCoverage } from "./maintenance-domains.js";
import { planRetentionPurge } from "./plan-retention-purge.js";
import { renderMorningReport } from "./render-morning-report.js";
import type { RepositoryRepairReport } from "./repository-repair-types.js";
import { failedModulePass, routineFailure } from "./routine-failure.js";
import type {
  ModulePassReport,
  ModuleSessionPort,
  MorningIssueReport,
  MorningPreludePort,
  MorningRoutineReport,
  MorningRunEvidence,
  PreludeStepName,
  PreludeStepReport,
  RetentionPurge,
  RoutineArtifactStore,
  WeeklyDiscussionPort,
  WeeklyRepositorySummary,
} from "./types.js";
import {
  beginWeeklyObservation,
  offeringWeekStart,
  reconcileWeeklyIssue,
} from "./weekly-review.js";

export async function runMorningRoutine(
  input: {
    date: string;
    cohort: string;
    modules: readonly ConfiguredModule[];
    moduleConcurrency?: RoutineConfig["moduleConcurrency"];
    prelude: MorningPreludePort;
    session: ModuleSessionPort;
    artifacts: RoutineArtifactStore;
    weeklyRepository?: WeeklyRepositorySummary;
    repositoryRepair?: () => Promise<RepositoryRepairReport>;
    weeklyRepositoryHistory?: (
      weekStart: string,
    ) => Promise<WeeklyRepositorySummary>;
    run?: MorningRunEvidence;
  } & (
    | { issue: WeeklyDiscussionPort; weeklyStateRoot: string }
    | { issue?: undefined; weeklyStateRoot?: undefined }
  ),
): Promise<MorningRoutineReport> {
  const basis =
    input.issue === undefined
      ? undefined
      : await beginWeeklyObservation({
          issue: input.issue,
          stateRoot: input.weeklyStateRoot,
          date: input.date,
          cohort: input.cohort,
          moduleCodes: input.modules.map(({ module }) => module),
          scope: input.run?.scope ?? "monitoring-cohort",
        }).then(
          (observation) => ({ kind: "ready" as const, observation }),
          (error: unknown) => ({
            kind: "failed" as const,
            failure: routineFailure(error, "weekly-basis-failed"),
          }),
        );
  const prelude = [
    await preludeStep("import-status", () => input.prelude.inspectImports()),
    await preludeStep("textbook-shelf-catch-up", () =>
      input.prelude.catchUpShelf(),
    ),
    await preludeStep("task-register-pull", () =>
      input.prelude.pullTaskRegisters(),
    ),
  ];
  const modules = await runModulePasses(
    input.session,
    input.modules,
    input.moduleConcurrency ?? 1,
  );
  const repositoryRepair = await runRepositoryRepair(input.repositoryRepair);
  let repository =
    input.weeklyRepository ??
    (repositoryRepair === undefined
      ? undefined
      : weeklyRepairSummary(repositoryRepair));
  if (input.run?.scope === "modules-only") repository = undefined;
  if (
    basis !== undefined &&
    input.run?.scope !== "modules-only" &&
    input.weeklyRepositoryHistory !== undefined
  ) {
    try {
      const history = await input.weeklyRepositoryHistory(
        offeringWeekStart(input.date),
      );
      const merged = new Map(
        history.merged.map((fix) => [`${fix.pullRequest}:${fix.commit}`, fix]),
      );
      for (const fix of repository?.merged ?? [])
        merged.set(`${fix.pullRequest}:${fix.commit}`, fix);
      repository = {
        pendingIssueNumbers: [
          ...new Set([
            ...(history.pendingIssueNumbers ?? []),
            ...(repository?.pendingIssueNumbers ?? []),
          ]),
        ],
        pendingPullRequestNumbers: [
          ...new Set([
            ...(history.pendingPullRequestNumbers ?? []),
            ...(repository?.pendingPullRequestNumbers ?? []),
          ]),
        ],
        merged: [...merged.values()],
        unresolved: Math.max(history.unresolved, repository?.unresolved ?? 0),
        awaiting: Math.max(history.awaiting, repository?.awaiting ?? 0),
      };
    } catch {
      repository = {
        pendingIssueNumbers: repository?.pendingIssueNumbers ?? [],
        pendingPullRequestNumbers: repository?.pendingPullRequestNumbers ?? [],
        merged: repository?.merged ?? [],
        unresolved: Math.max(1, repository?.unresolved ?? 0),
        awaiting: Math.max(1, repository?.awaiting ?? 0),
      };
    }
  }
  const purge =
    input.run?.retention === "retained"
      ? { sessions: [], reports: [] }
      : await purgeExpiredArtifacts(input.artifacts, input.date);
  const text = renderMorningReport({
    date: input.date,
    prelude,
    modules,
    purge,
    ...(repositoryRepair === undefined ? {} : { repositoryRepair }),
  });
  const report = await writtenReport(input.artifacts, input.date, text);
  const needsOwner =
    report === null ||
    morningNeedsOwner(prelude, modules) ||
    (input.run?.scope !== "modules-only" &&
      prelude.some(({ outcome }) => outcome === "skipped"));
  const issue: MorningIssueReport =
    basis === undefined || input.issue === undefined
      ? {
          outcome: "not-needed",
          number: null,
          actionable:
            needsOwner ||
            (repository?.unresolved ?? 0) > 0 ||
            (repository?.awaiting ?? 0) > 0,
        }
      : basis.kind === "failed"
        ? { outcome: "failed", number: null, failure: basis.failure }
        : await reconcileWeeklyIssue({
            observation: basis.observation,
            stateRoot: input.weeklyStateRoot,
            issue: input.issue,
            ...(repository === undefined ? {} : { repository }),
            summary: {
              targets: modules.length,
              preludePending: prelude.filter(
                (step) =>
                  step.parked > 0 ||
                  step.failure !== undefined ||
                  step.outcome === "skipped",
              ).length,
              parked: modules.reduce(
                (n, module) => n + module.parked.length,
                0,
              ),
              failures: modules.reduce(
                (n, module) => n + module.failures.length,
                0,
              ),
              verifiedMaintenance: modules.reduce(
                (n, module) =>
                  n +
                  module.maintenance.filter(
                    (entry) => entry.status === "maintained",
                  ).length,
                0,
              ),
              checkedMaintenance: modules.reduce(
                (n, module) =>
                  n +
                  module.maintenance.filter(
                    (entry) => entry.status === "checked",
                  ).length,
                0,
              ),
              verifiedControlWrites: modules.reduce(
                (n, module) => n + module.docWrites.length,
                0,
              ),
              awaitingMaintenance: modules.reduce(
                (n, module) =>
                  n +
                  module.maintenance.filter(
                    (entry) =>
                      entry.status !== "checked" &&
                      entry.status !== "maintained" &&
                      entry.status !== "not-applicable",
                  ).length,
                0,
              ),
            },
            needsOwner,
          });
  return {
    schemaVersion: 2,
    command: "routine morning",
    outcome:
      basis === undefined && report === null
        ? "unreported"
        : morningOutcome(issue),
    date: input.date,
    prelude,
    modules,
    purge,
    report,
    issue,
    ...(repositoryRepair === undefined ? {} : { repositoryRepair }),
    ...(input.run === undefined ? {} : { run: input.run }),
  };
}

async function runModulePasses(
  session: ModuleSessionPort,
  modules: readonly ConfiguredModule[],
  concurrency: NonNullable<RoutineConfig["moduleConcurrency"]>,
): Promise<ModulePassReport[]> {
  const identities = new Set(
    modules.map(({ semester, module }) => `${semester}/${module}`),
  );
  const limit = identities.size === modules.length ? concurrency : 1;
  const pending = modules.entries();
  const reports: ModulePassReport[] = [];
  const workers = Array.from(
    { length: Math.min(limit, modules.length) },
    async () => {
      for (const [index, module] of pending)
        reports[index] = await modulePass(session, module);
    },
  );
  await Promise.all(workers);
  return reports;
}

async function preludeStep(
  step: PreludeStepName,
  run: () => Promise<PreludeStepReport>,
): Promise<PreludeStepReport> {
  try {
    return await run();
  } catch (error) {
    return {
      step,
      outcome: "failed",
      parked: 0,
      detail: [],
      failure: routineFailure(error, "prelude-failed"),
    };
  }
}

async function modulePass(
  session: ModuleSessionPort,
  module: ConfiguredModule,
): Promise<ModulePassReport> {
  try {
    return await session.run(module);
  } catch (error) {
    return {
      ...module,
      artifacts: "none",
      ...failedModulePass(error, "session-failed"),
    };
  }
}

// The private report is the ordinary morning's retained record.
async function writtenReport(
  artifacts: RoutineArtifactStore,
  date: string,
  text: string,
): Promise<string | null> {
  try {
    return await artifacts.writeReport({ date, text });
  } catch {
    return null;
  }
}

async function purgeExpiredArtifacts(
  artifacts: RoutineArtifactStore,
  today: string,
): Promise<RetentionPurge> {
  const plan = planRetentionPurge({
    today,
    sessionDates: await listed(() => artifacts.listSessionDates()),
    reportDates: await listed(() => artifacts.listReportDates()),
  });
  return {
    sessions: await removed(plan.sessions, (date) =>
      artifacts.removeSession(date),
    ),
    reports: await removed(plan.reports, (date) =>
      artifacts.removeReport(date),
    ),
  };
}

async function listed(read: () => Promise<string[]>): Promise<string[]> {
  try {
    return await read();
  } catch {
    return [];
  }
}

// A removal that fails is left off the summary rather than reported as done; tomorrow's pass sees
// the same expired date and tries again, which is the routine's answer to every transient failure.
async function removed(
  dates: readonly string[],
  remove: (date: string) => Promise<void>,
): Promise<string[]> {
  const purged: string[] = [];
  for (const date of dates) {
    try {
      await remove(date);
      purged.push(date);
    } catch {}
  }
  return purged;
}

// A park is a question and a failure is work that did not happen. Completed maintenance and
// document updates remain in the local report; they do not make more work for the Owner.
function morningNeedsOwner(
  prelude: readonly PreludeStepReport[],
  modules: readonly ModulePassReport[],
): boolean {
  return (
    prelude.some((step) => step.parked > 0 || step.failure !== undefined) ||
    modules.some(
      (module) =>
        (module.canonicalStructuralOutcome === undefined
          ? !isQuietMaintenanceCoverage(module.maintenance)
          : module.canonicalStructuralOutcome !== "conformant") ||
        module.parked.length > 0 ||
        module.failures.length > 0,
    )
  );
}

function morningOutcome(
  issue: MorningIssueReport,
): MorningRoutineReport["outcome"] {
  if (issue.outcome !== "failed" && issue.actionable === false) {
    return "quiet";
  }
  return issue.outcome === "failed" ? "unreported" : "reported";
}

async function runRepositoryRepair(
  run: (() => Promise<RepositoryRepairReport>) | undefined,
): Promise<RepositoryRepairReport | undefined> {
  if (run === undefined) return undefined;
  try {
    return await run();
  } catch {
    return {
      schemaVersion: 1,
      outcome: "blocked",
      code: "repository-repair-unavailable",
      modelAttestation: "unverified",
    };
  }
}
export function weeklyRepairSummary(
  report: RepositoryRepairReport,
): WeeklyRepositorySummary {
  const merged: WeeklyRepositorySummary["merged"] = [];
  if (
    Number.isSafeInteger(report.pullRequest) &&
    (report.pullRequest ?? 0) > 0 &&
    report.mergeCommit !== undefined &&
    /^[a-f0-9]{40}$/u.test(report.mergeCommit)
  ) {
    merged.push({
      pullRequest: report.pullRequest as number,
      ...(Number.isSafeInteger(report.issue) && (report.issue ?? 0) > 0
        ? { originIssue: report.issue as number }
        : {}),
      commit: report.mergeCommit,
      verification:
        report.postmergeVerification === "passed"
          ? "verified"
          : report.postmergeVerification === "blocked"
            ? "failed"
            : "awaiting",
      rollout:
        report.rolloutVerification === "passed"
          ? "verified"
          : report.rolloutVerification === "blocked"
            ? "failed"
            : "awaiting",
    });
  }
  const pending =
    report.outcome !== "healthy" &&
    (report.outcome !== "merged" ||
      report.postmergeVerification !== "passed" ||
      report.rolloutVerification !== "passed");
  return {
    pendingIssueNumbers:
      pending && Number.isSafeInteger(report.issue) && (report.issue ?? 0) > 0
        ? [report.issue as number]
        : [],
    pendingPullRequestNumbers:
      pending &&
      Number.isSafeInteger(report.pullRequest) &&
      (report.pullRequest ?? 0) > 0
        ? [report.pullRequest as number]
        : [],
    merged,
    unresolved:
      report.outcome === "blocked" || report.outcome === "unchanged" ? 1 : 0,
    awaiting:
      report.outcome === "busy" ||
      (report.outcome === "merged" &&
        (merged.length === 0 ||
          merged.some(
            (fix) =>
              fix.verification !== "verified" || fix.rollout !== "verified",
          )))
        ? 1
        : 0,
  };
}
