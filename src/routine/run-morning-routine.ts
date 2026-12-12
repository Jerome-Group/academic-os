import { join } from "node:path";
import { reviewSites } from "../curation/review.js";
import { observeImports } from "../imports/observe.js";
import { sha256 } from "../checksum.js";
import { planCohortAudit } from "../cohort/index.js";
import {
  type AcademicConfig,
  resolveConfiguredResearchProjects,
  resolveStateRoot,
} from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { researchProjectPaths } from "../conformance/research-project-control-paths.js";
import { validateResearchProjectDefinition } from "../conformance/validate-research-project-definition.js";
import { assertNoRegisterHold } from "../tasks/recoverable-register-file.js";
import { taskRegisterGeneration } from "../tasks/task-refresh-receipt.js";
import type {
  TaskRefreshTarget,
  TaskRegisterTarget,
} from "../tasks/refresh-task-registers.js";
import {
  resolveTarget,
  resolveConfiguredResearchProjectRoots,
} from "../mounted/index.js";
import {
  readModuleTasks,
  readStudyRecords,
  taskRecords,
  studyRecords,
} from "../mounted/module-records.js";
import {
  readResearchProjectAuthority,
  researchProjectFormat,
} from "../mounted/research-project-authority.js";
import {
  configuredTaskTarget,
  configuredResearchProjectTaskTarget,
} from "../tasks/configured-task-targets.js";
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
        const kind = await researchProjectFormat(root);
        const paths = researchProjectPaths(kind);
        const source = configuredResearchProjectTaskTarget(config, project.key);
        const observed = await index.observe(
          `project/2/${JSON.stringify(project)}/${root}`,
          async () => {
            if ((await researchProjectFormat(root)) !== kind)
              throw new Error("Research record format changed.");
            return stamps(root, [paths.definition, paths.taskRegister]);
          },
          async () => {
            const authority = await readResearchProjectAuthority(root);
            const findings = validateResearchProjectDefinition(
              authority.definitionSource,
              project,
              authority.kind,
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
    const observations = config.ntulearn
      ? await observeImports(config, now, { index })
      : undefined;
    const imports = observations?.report;
    if (observations && imports) {
      gaps.push(...imports.gaps);
      const review = await reviewSites(
        observations.verified.filter((s) => s.route.active),
        index,
      );
      gaps.push(...review.gaps);
      for (const site of review.sites) {
        if (site.registerChanged)
          changed.add(`${site.target} · academic source decisions`);
        if (site.pending.length) {
          const notices = site.pending.filter(
            (e) => e.kind === "announcement",
          ).length;
          const detail = notices
            ? ` (${notices} notice${notices === 1 ? "" : "s"})`
            : "";
          decisions.push(
            `${site.target}/${site.destination} · ${site.pending.length} to review${detail} with imports curate`,
          );
        }
      }
      for (const site of imports.sites)
        if (site.changed && site.status === "current")
          changed.add(
            `${site.target}/${site.destination} · ${site.changed} changed editions`,
          );
    }
    const report = {
      date,
      ...(imports ? { imports } : {}),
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
