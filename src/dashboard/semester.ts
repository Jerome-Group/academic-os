import { join } from "node:path";
import { z } from "zod";
import { planCohortAudit } from "../cohort/plan-cohort-audit.js";
import type { AcademicConfig } from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { inspectTaskRegister } from "../conformance/validate-task-register.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { cohortTaskTargets } from "../tasks/configured-task-targets.js";
import { taskRegisterGeneration } from "../tasks/task-refresh-receipt.js";
import { displayText } from "./activity.js";
import { optional, readLocal } from "./observation.js";

export function assessments(profile: string) {
  const section = profile
    .split(/^## Assessment Structure\s*$/mu)[1]
    ?.split(/^## /mu)[0];
  const table = section?.match(
    /^\|\s*Component\s*\|\s*Weight\s*\|\s*Timing\s*\|\s*Evidence\s*\|[ \t]*\r?\n\|[- :|]+\|\r?\n((?:\|[^\n]+(?:\n|$))+)/mu,
  )?.[1];
  if (!table) return null;
  const rows = [];
  for (const line of table.trim().split(/\r?\n/u)) {
    const [, component, weight, timing, evidence] = line
      .split("|")
      .map((v) => v.trim());
    if (!component || !weight || !timing || !evidence) return null;
    if (/^unknown$/iu.test(component)) continue;
    const match = /^(\d{4}-\d{2}-\d{2})(?: \((tentative|revised)\))?$/iu.exec(
      timing,
    );
    const date = z.iso.date().safeParse(match?.[1]).data;
    rows.push({
      component: displayText(component, 80) ?? "Assessment",
      weight:
        /^\d+(?:\.\d+)?%$/u.test(weight) && Number.parseFloat(weight) <= 100
          ? weight
          : null,
      date: date ?? null,
      flag: date ? (match?.[2]?.toLowerCase() ?? "scheduled") : "undated",
    });
  }
  return rows;
}
function materials(raw: string | undefined) {
  const map = readSourceMap(raw);
  if (map.kind === "invalid") return null;
  const lectures = new Set<string>(),
    tutorials = new Set<string>(),
    topics = new Set<string>();
  for (const { source } of map.units) {
    for (const lecture of source.lectures) lectures.add(lecture);
    for (const tutorial of source.tutorials) {
      if (typeof tutorial === "string") tutorials.add(tutorial);
      else for (const s of tutorial.sources) tutorials.add(s.file);
    }
    for (const topic of source.topics) {
      const value = displayText(topic, 90);
      if (value && value !== "Course materials") topics.add(value);
    }
  }
  for (const set of map.exerciseSets)
    for (const s of set.sources) tutorials.add(s.file);
  return {
    lectures: lectures.size,
    tutorials: tutorials.size,
    topics: [...topics].slice(0, 6),
    papers: map.document.finals?.length ?? 0,
  };
}
export async function semester(config: AcademicConfig) {
  const targets = planCohortAudit(config, config.activeSemester).targets;
  const result = [];
  const bindings = cohortTaskTargets(config);
  for (const target of targets) {
    const resolved = await optional(() => resolveTarget(target));
    const read = async (key: keyof typeof writtenControlPaths) =>
      resolved
        ? ((await optional(() =>
            readLocal(
              join(resolved.moduleRoot, writtenControlPaths[key]),
              4 * 1024 * 1024,
            ),
          )) ?? undefined)
        : undefined;
    const [definition, profile, map, register] = await Promise.all([
      read("definition"),
      read("profile"),
      read("sourceMap"),
      read("taskRegister"),
    ]);
    const identity = validateDefinition(
      definition,
      target.module,
      config.activeSemester,
    ).definition;
    const valid = inspectTaskRegister(register).valid?.register;
    const tasks = valid?.tasks;
    const binding = bindings.find(
      (b) => b.module === target.module && b.semester === target.semester,
    );
    const store = binding?.receiptStore;
    const receipt = store ? await optional(() => store.read()) : null;
    const synced =
      valid &&
      receipt?.freshness === "fresh" &&
      receipt.configBinding === binding?.configBinding &&
      receipt.listId === valid.listId &&
      receipt.generation === taskRegisterGeneration(valid)
        ? receipt.observedAt
        : null;
    const open = tasks?.filter((t) => t.status === "open");
    result.push({
      code: target.module,
      title: identity ? displayText(identity.title, 100) : undefined,
      materials: materials(map),
      assessments: identity && profile ? assessments(profile) : null,
      work:
        tasks && open
          ? {
              open: open.length,
              synced,
              items: open.map((t) => ({
                title: displayText(t.title, 160) ?? "Private task",
                day: t.doDate ?? null,
              })),
              done: tasks.filter((t) => t.status === "completed").length,
              dates: open.flatMap((t) => (t.doDate ? [t.doDate] : [])).sort(),
            }
          : null,
    });
  }
  return result.sort((a, b) => a.code.localeCompare(b.code));
}
export type Semester = Awaited<ReturnType<typeof semester>>;

export async function archive(config: AcademicConfig) {
  const terms = Object.keys(config.semesters)
    .filter((key) => config.semesters[key]?.status === "past")
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
    .slice(0, 8);
  const results = [];
  for (const term of terms) {
    const rows = [];
    for (const target of planCohortAudit(config, term).targets) {
      const resolved = await optional(() => resolveTarget(target));
      const read = async (key: "sourceMap" | "taskRegister") =>
        resolved
          ? ((await optional(() =>
              readLocal(
                join(resolved.moduleRoot, writtenControlPaths[key]),
                4 * 1024 * 1024,
              ),
            )) ?? undefined)
          : undefined;
      const tasks = inspectTaskRegister(await read("taskRegister")).valid
        ?.register.tasks;
      const map = materials(await read("sourceMap"));
      rows.push({
        code: target.module,
        materials: map,
        work: tasks
          ? {
              done: tasks.filter((t) => t.status === "completed").length,
              open: tasks.filter((t) => t.status === "open").length,
              cancelled: tasks.filter((t) => t.status === "cancelled").length,
              dates: tasks.flatMap((t) =>
                t.doDate && t.status !== "cancelled" ? [t.doDate] : [],
              ),
            }
          : null,
      });
    }
    results.push({ term, rows });
  }
  return results;
}
export type Archive = Awaited<ReturnType<typeof archive>>;
