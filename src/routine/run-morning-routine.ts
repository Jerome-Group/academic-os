import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { planCohortAudit } from "../cohort/index.js";
import {
  type AcademicConfig,
  resolveConfiguredResearchProjects,
  resolveStateRoot,
} from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { researchProjectControlPaths as paths } from "../conformance/research-project-control-paths.js";
import { validateResearchProjectDefinition } from "../conformance/validate-research-project-definition.js";
import { fileImports } from "../curation/file.js";
import type { ImportReport } from "../imports/observe.js";
import {
  resolveConfiguredResearchProjectRoots,
  resolveTarget,
} from "../mounted/index.js";
import {
  readModuleTasks,
  readStudyRecords,
  studyRecords,
  taskRecords,
} from "../mounted/module-records.js";
import { readResearchProjectAuthority } from "../mounted/research-project-authority.js";
import {
  configuredResearchProjectTaskTarget,
  configuredTaskTarget,
} from "../tasks/configured-task-targets.js";
import { assertNoRegisterHold } from "../tasks/recoverable-register-file.js";
import type {
  TaskRefreshTarget,
  TaskRegisterTarget,
} from "../tasks/refresh-task-registers.js";
import { taskRegisterGeneration } from "../tasks/task-refresh-receipt.js";
import type { TaskRegister } from "../tasks/types.js";
import { writeFileAtomically } from "../write-file-atomically.js";
import { fileStamp, withMorningIndex } from "./morning-index.js";
import { offeringCalendarDay } from "./offering-calendar-day.js";

function taskSummary(register: TaskRegister) {
  return {
    listId: register.listId ?? null,
    generation: taskRegisterGeneration(register),
    open: register.tasks
      .filter((task) => task.status === "open")
      .map(({ title, doDate }) => ({ title, doDate })),
  };
}

function filingSummary(
  filing: Awaited<ReturnType<typeof fileImports>>,
  elapsedMs: number,
) {
  const processed: string[] = [],
    pending: string[] = [],
    failed: string[] = [];
  for (const site of filing.imports.sites) {
    if (["excluded", "collection-only"].includes(site.status)) continue;
    const key = site.key ?? site.target;
    const module = filing.modules.find((m) => m.key === key);
    const project = filing.research.find((r) => r.target === site.target);
    const gallery = filing.galleries.find((g) => g.key === key);
    const profile = filing.profiles.find((p) => p.target === site.target);
    const blocked = site.status === "current" && !module && !project;
    if (
      blocked ||
      ["invalid", "failed", "missing", "unconfigured", "legacy"].includes(
        site.status,
      ) ||
      (site.status === "refused" && site.access !== "locked") ||
      site.access === "login" ||
      (module && !profile) ||
      gallery?.status === "failed" ||
      site.weekly?.status === "invalid"
    )
      failed.push(key);
    else if (
      site.status !== "current" ||
      project?.pending.length ||
      module?.issues.length ||
      profile?.gaps.length ||
      gallery?.issues.length ||
      (filing.imports.weekly &&
        (!site.weekly ||
          !["complete", "disabled"].includes(site.weekly.status)))
    )
      pending.push(key);
    else processed.push(key);
  }
  return {
    schemaVersion: 1,
    processed,
    pending,
    failed,
    elapsedMs,
    readerCalls: filing.readerAttempts.length,
    placed: [...filing.modules, ...filing.research].reduce(
      (sum, m) => sum + m.placed.length,
      0,
    ),
    lessons: filing.galleries.reduce((sum, g) => sum + g.changed, 0),
    weeklyOnly: filing.galleries
      .filter(
        (g) => g.files.length && !filing.modules.some((m) => m.key === g.key),
      )
      .map((g) => ({ key: g.key, target: g.target, files: g.files })),
    profiles: filing.profiles
      .filter((p) => p.changes.length)
      .map((p) => p.target),
    gaps: filing.gaps.length,
  };
}

function awaitingSites(
  imports: ImportReport | undefined,
  summary: ReturnType<typeof filingSummary> | undefined,
  gapCount: number,
) {
  if (
    !summary?.pending.length ||
    summary.failed.length ||
    !imports ||
    gapCount !== imports.gaps.length ||
    (imports.schedule !== "partial" && imports.schedule !== "failed") ||
    (imports.weekly && imports.weekly.schedule !== "complete")
  )
    return false;
  return imports.sites.every((site) => {
    if (site.status === "excluded") return true;
    if (
      imports.weekly &&
      site.weekly?.status !== "complete" &&
      site.weekly?.status !== "disabled"
    )
      return false;
    return (
      summary.processed.includes(site.key ?? site.target) ||
      (site.status === "partial" &&
        site.access === "empty" &&
        !site.unread?.length) ||
      (site.status === "refused" && site.access === "locked")
    );
  });
}

async function requireRecentPull(
  target: TaskRegisterTarget | TaskRefreshTarget,
  summary: ReturnType<typeof taskSummary>,
  now: Date,
) {
  const receipt = await target.receiptStore?.read();
  if (
    receipt?.freshness !== "fresh" ||
    receipt.generation !== summary.generation ||
    receipt.configBinding !== target.configBinding ||
    receipt.listId !== summary.listId ||
    Date.parse(receipt.observedAt) > now.getTime() ||
    now.getTime() - Date.parse(receipt.observedAt) > 60 * 60_000
  )
    throw new Error(
      "Task provider freshness unknown. Run tasks refresh. Due work shown from the local register.",
    );
}

async function stamps(root: string, paths: string[]) {
  return (await Promise.all(paths.map((path) => fileStamp(root, path)))).join(
    ",",
  );
}

export async function runMorningRoutine(
  config: AcademicConfig,
  now = new Date(),
  rebuild = false,
) {
  const stateRoot = await resolveStateRoot(config);
  const date = offeringCalendarDay(now);
  const { targets, selection } = planCohortAudit(config);
  return withMorningIndex(stateRoot, now, rebuild, async (index, directory) => {
    const changed = new Set<string>();
    const decisions: string[] = [];
    const due: Array<{ target: string; date: string; title: string }> = [];
    const gaps = selection.unresolved.map(
      ({ semester, module, reason }) => `${semester}/${module} · ${reason}`,
    );
    let covered = 0;
    async function check(name: string, read: () => Promise<void>) {
      try {
        await read();
      } catch (error) {
        gaps.push(
          `${name} · ${error instanceof Error ? error.message : "Unable to check local records."}`,
        );
      }
    }
    async function reportTasks(
      target: string,
      source: TaskRegisterTarget | TaskRefreshTarget,
      observed: { changed: boolean; value: ReturnType<typeof taskSummary> },
    ) {
      covered++;
      if (observed.changed) changed.add(target);
      for (const task of observed.value.open) {
        if (!task.doDate)
          decisions.push(`${target} · Set a do date for ${task.title}`);
        else if (task.doDate <= date)
          due.push({ target, date: task.doDate, title: task.title });
      }
      if (config.tasks) await requireRecentPull(source, observed.value, now);
    }
    let imports: ImportReport | undefined;
    let summary: ReturnType<typeof filingSummary> | undefined;
    if (config.ntulearn?.schedulePath)
      await check("NTULearn", async () => {
        const started = performance.now();
        const filing = await fileImports(config, now, { scheduled: true });
        imports = filing.imports;
        summary = filingSummary(
          filing,
          Math.round(performance.now() - started),
        );
        gaps.push(...filing.gaps);
        for (const project of filing.research)
          if (project.placed.length || project.recorded || project.resumed)
            changed.add(
              project.target +
                " · " +
                project.placed.length +
                " sources filed, " +
                project.recorded +
                " new citations",
            );
        for (const site of filing.modules) {
          if (site.changed || site.resumed)
            changed.add(
              `${site.target} · ${site.placed.length} filed, ${site.recorded} new decisions${site.overview?.changed ? `, ${site.overview.name} updated` : ""}`,
            );
          for (const n of site.notices)
            decisions.push(`${site.target} · ${n.summary} (${n.path})`);
        }
        for (const site of filing.galleries)
          if (site.changed)
            changed.add(`${site.target} · ${site.changed} gallery transcripts`);
      });
    for (const target of targets) {
      const name = `${target.semester}/${target.module}`;
      await check(name, async () => {
        const { moduleRoot: root } = await resolveTarget(target);
        await check(name, async () => {
          const observed = await index.observe(
            `tasks/2/${name}/${root}`,
            () =>
              stamps(
                root,
                taskRecords.map((role) => writtenControlPaths[role]),
              ),
            async () => {
              const { definition, tasks, register } = await readModuleTasks(
                root,
                target.module,
                target.semester,
              );
              return {
                digest: sha256(definition.sha256 + tasks.sha256),
                value: taskSummary(register),
              };
            },
          );
          await reportTasks(
            name,
            configuredTaskTarget(config, target),
            observed,
          );
          await assertNoRegisterHold(
            stateRoot,
            root,
            writtenControlPaths.taskRegister,
          );
        });
        const study = await index.observe(
          `study/1/${name}/${root}`,
          () =>
            stamps(
              root,
              studyRecords.map((role) => writtenControlPaths[role]),
            ),
          async () => {
            const { map, textbooks } = await readStudyRecords(
              root,
              target.module,
            );
            return {
              digest: sha256(map.sha256 + textbooks.sha256),
              value: null,
            };
          },
        );
        if (study.changed) changed.add(name);
      });
    }
    for (const project of resolveConfiguredResearchProjects(config)) {
      if (project.status !== "active") continue;
      const name = `Research/${project.key}`;
      await check(name, async () => {
        const { projectRoot: root } =
          await resolveConfiguredResearchProjectRoots(config, project.key, {
            requireProject: true,
          });
        const source = configuredResearchProjectTaskTarget(config, project.key);
        const observed = await index.observe(
          `project/2/${JSON.stringify(project)}/${root}`,
          async () => {
            return stamps(root, [paths.definition, paths.taskRegister]);
          },
          async () => {
            const authority = await readResearchProjectAuthority(root);
            const findings = validateResearchProjectDefinition(
              authority.definitionSource,
              project,
            );
            const problems = findings.filter((f) => f.status !== "pass");
            if (problems.length)
              throw new Error(problems.map((row) => row.evidence).join(" "));
            const register = await source.registerStore.read();
            if (!register) throw new Error("Research Task Register missing.");
            return {
              digest: sha256(
                JSON.stringify([authority.definitionSha256, register]),
              ),
              value: taskSummary(register),
            };
          },
        );
        await reportTasks(name, source, observed);
        await assertNoRegisterHold(stateRoot, root, paths.taskRegister);
      });
    }
    const report = {
      date,
      waitingForAccess: awaitingSites(imports, summary, gaps.length),
      ...(imports ? { imports, filing: summary } : {}),
      observedAt: now.toISOString(),
      covered,
      changed: [...changed],
      due: due.sort((a, b) => a.date.localeCompare(b.date)),
      decisions,
      gaps,
      work: index.work,
    };
    await writeFileAtomically(
      join(directory, "latest.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    return report;
  });
}
