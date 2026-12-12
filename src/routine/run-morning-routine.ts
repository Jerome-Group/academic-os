import { join } from "node:path";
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
import {
  moduleTaskProvenanceKeys,
  taskRegisterPath,
} from "../contract/task-register.js";
import {
  resolveTarget,
  resolveConfiguredResearchProjectRoots,
} from "../mounted/index.js";
import {
  moduleRecordRoles,
  readCheckedModuleRecords,
} from "../mounted/module-records.js";
import {
  readResearchProjectAuthority,
  researchProjectFormat,
} from "../mounted/research-project-authority.js";
import { readTaskRegisterValue } from "../tasks/task-register-value.js";
import { configuredResearchProjectTaskTarget } from "../tasks/configured-task-targets.js";
import type { TaskRegister } from "../tasks/types.js";
import { writeFileAtomically } from "../write-file-atomically.js";
import { fileStamp, withMorningIndex } from "./morning-index.js";
import { offeringCalendarDay } from "./offering-calendar-day.js";

function openTasks(register: TaskRegister) {
  return register.tasks
    .filter((task) => task.status === "open")
    .map(({ title, doDate }) => ({ title, doDate }));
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
    const changed: string[] = [];
    const decisions: string[] = [];
    const due: Array<{ target: string; date: string; title: string }> = [];
    const gaps = selection.unresolved.map(
      ({ semester, module, reason }) => `${semester}/${module} · ${reason}`,
    );
    let covered = 0;
    async function check(
      target: string,
      read: () => Promise<{
        value: ReturnType<typeof openTasks>;
        changed: boolean;
      }>,
    ) {
      try {
        const observed = await read();
        covered++;
        if (observed.changed) changed.push(target);
        for (const task of observed.value) {
          if (!task.doDate)
            decisions.push(`${target} · Set a do date for ${task.title}`);
          else if (task.doDate <= date)
            due.push({ target, date: task.doDate, title: task.title });
        }
      } catch (error) {
        gaps.push(
          `${target} · ${error instanceof Error ? error.message : "Unable to check local records."}`,
        );
      }
    }
    for (const target of targets) {
      const name = `${target.semester}/${target.module}`;
      await check(name, async () => {
        const { moduleRoot: root } = await resolveTarget(target);
        const paths = moduleRecordRoles.map(
          (role) => writtenControlPaths[role],
        );
        return index.observe(
          `module/1/${name}/${root}`,
          () => stamps(root, paths),
          async () => {
            const { records } = await readCheckedModuleRecords(
              root,
              target.module,
              target.semester,
            );
            const register = records.find((row) => row.role === "taskRegister");
            if (!register) throw new Error("Task Register missing.");
            const tasks = readTaskRegisterValue(
              JSON.parse(register.source),
              taskRegisterPath,
              moduleTaskProvenanceKeys,
            );
            return {
              digest: sha256(records.map((row) => row.sha256).join("")),
              value: openTasks(tasks),
            };
          },
        );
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
        return index.observe(
          `project/1/${JSON.stringify(project)}/${root}`,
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
            const register = await configuredResearchProjectTaskTarget(
              config,
              project.key,
            ).registerStore.read();
            if (!register) throw new Error("Research Task Register missing.");
            return {
              digest: sha256(
                JSON.stringify([authority.definitionSha256, register]),
              ),
              value: openTasks(register),
            };
          },
        );
      });
    }
    const report = {
      date,
      observedAt: now.toISOString(),
      covered,
      changed,
      due: due.sort((a, b) => a.date.localeCompare(b.date)),
      decisions,
      gaps,
      work: index.work,
    };
    await writeFileAtomically(
      join(directory, "latest.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    return report;
  });
}
