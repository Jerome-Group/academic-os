import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { readRegister } from "../conformance/research-project-controls/shared.js";
import { isRecord } from "../conformance/value-shape.js";
import { recordDirectory, recordText } from "./record-evidence.js";
import type { SessionRecord } from "./request.js";

export const researchMapPath = researchProjectControlPaths.researchMap;

export type ResearchScope = Extract<
  SessionRecord["scope"],
  { meeting: string }
>;

export async function researchRecordSources(
  root: string,
  area: string,
  scope: ResearchScope,
  sources: SessionRecord["sources"],
): Promise<SessionRecord["sources"]> {
  const meeting = `20 Supervisor Meetings/${scope.meeting}`;
  await recordText(root, `${meeting}/Meeting.md`);
  await recordDirectory(root, `${area}/${scope.unit}`);
  if (sources.length === 0) return [];
  const path = researchProjectControlPaths.sourceRegister;
  const register = readRegister(await recordText(root, path), path, "sources");
  if ("problems" in register || !register.rows.every(isRecord))
    throw new Error("Finish requires a valid Research Source Register.");
  const rows = register.rows;
  const ids = rows.map(({ id }) => id);
  if (
    ids.some((id) => typeof id !== "string" || id.trim() === "") ||
    new Set(ids).size !== ids.length
  )
    throw new Error("Finish requires unique Research Source Register IDs.");

  return sources.map((source) => {
    const candidates = rows.filter(
      (row) =>
        (source.sourceId === undefined || row.id === source.sourceId) &&
        (row.local_file === source.file ||
          (Array.isArray(row.related_files) &&
            row.related_files.some(
              (file) => isRecord(file) && file.path === source.file,
            ))),
    );
    const row = candidates[0];
    if (candidates.length !== 1 || !isRecord(row) || typeof row.id !== "string")
      throw new Error(
        `Finish source needs one exact Research Source ID and file binding: ${source.file}.`,
      );
    return { ...source, sourceId: row.id };
  });
}

export function projectRecordLink(
  source: string,
  scope: ResearchScope,
  recordPath: string,
): string {
  const parsed = readRegister(source, researchMapPath, "threads");
  if ("problems" in parsed || !parsed.rows.every(isRecord))
    throw new Error("Finish requires a valid Research Map.");
  const threads = parsed.rows.filter((row) => row.key === scope.thread);
  const selected = threads[0];
  if (
    !selected ||
    threads.length !== 1 ||
    !Array.isArray(selected.meeting_work)
  )
    throw new Error(
      "Finish requires one existing Research Map thread with the exact key.",
    );
  const selectedWork = selected.meeting_work;
  const meeting = `20 Supervisor Meetings/${scope.meeting}/Meeting.md`;
  let chosen: Record<string, unknown> | undefined;
  for (const thread of parsed.rows) {
    if (
      !Array.isArray(thread.meeting_work) ||
      !thread.meeting_work.every(isRecord)
    )
      throw new Error("Finish requires valid Research Map meeting work.");
    for (const work of thread.meeting_work) {
      const records = links(work, "session_records");
      if (thread === selected && work.meeting === meeting) {
        if (chosen)
          throw new Error(
            "Finish requires one exact Research Map meeting row per thread.",
          );
        chosen = work;
      } else if (records.includes(recordPath)) {
        throw new Error(
          "Finish record is already linked to different Research Map work.",
        );
      }
    }
  }
  if (!chosen) {
    chosen = {
      meeting,
      status: "active",
      learning_units: [],
      exercise_sets: [],
      session_records: [],
    };
    selectedWork.push(chosen);
  }
  const field =
    scope.area === "10 Learning" ? "learning_units" : "exercise_sets";
  const units = links(chosen, field);
  const unit = `20 Supervisor Meetings/${scope.meeting}/${scope.area}/${scope.unit}`;
  const records = links(chosen, "session_records");
  if (units.includes(unit) && records.includes(recordPath)) return source;
  if (!units.includes(unit)) units.push(unit);
  if (!records.includes(recordPath)) records.push(recordPath);
  return `${JSON.stringify(parsed.root, null, 2)}\n`;
}

function links(row: Record<string, unknown>, field: string): string[] {
  const paths = row[field];
  if (
    !Array.isArray(paths) ||
    !paths.every((value): value is string => typeof value === "string") ||
    new Set(paths).size !== paths.length
  ) {
    throw new Error(`Finish requires unique Research Map ${field} paths.`);
  }
  return paths;
}
