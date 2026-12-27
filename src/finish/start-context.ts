import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { moduleControlPaths } from "../conformance/control-paths.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { selectSourceMapTarget } from "../conformance/source-map-target.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { recordText } from "./record-evidence.js";
import type { RecordCursor } from "./request.js";
import type { FinishReport } from "./run-finish.js";
import { stockStartControls } from "./stock-start-controls.js";

const contextLimit = 32 * 1024;
const researchPreferences = "60 Templates/preferences.md";
const localPreferences = "70 Learning/preferences.local.md";

type Document = { path: string; sha256: string } & (
  | { text?: string }
  | { stock: true; excerpt: string }
);
type ContextIssue = {
  path: string;
  issue: "unavailable" | "read-mounted" | "changed" | "select-source-manually";
};
type Selection = NonNullable<ReturnType<typeof selectSourceMapTarget>>;

export async function startContext(
  root: string,
  cursor: RecordCursor,
  report: FinishReport,
) {
  const documents: Document[] = [];
  const issues: ContextIssue[] = [];
  if (!report.definitionSha256) return { cursor, documents, issues };

  const research = "meeting" in cursor;
  const paths = research ? researchProjectControlPaths : moduleControlPaths;
  const controls = [
    paths.agents,
    paths.profile,
    paths.structureAndNaming,
    ...(research
      ? [
          researchProjectControlPaths.researchProcedure,
          researchPreferences,
          `20 Supervisor Meetings/${cursor.meeting}/Meeting.md`,
        ]
      : [
          moduleControlPaths.teachingProcedure,
          moduleControlPaths.teachingPreferences,
        ]),
  ];
  const inputs = await Promise.all(controls.map((path) => observe(path)));
  let local = false;
  if (!research) {
    const localPath = join(root, localPreferences);
    local = await optionalLstat(localPath).then(Boolean, () => true);
    if (local) inputs.push(await observe(localPreferences));
  }

  let selection: (Selection & { path: string; sha256: string }) | undefined;
  if (
    !research &&
    (cursor.area === "10 Lectures" || cursor.area === "20 Tutorials")
  ) {
    const path = moduleControlPaths.sourceMap;
    const source = await observe(path);
    if (source) {
      const parsed = readSourceMap(source.text);
      const selected =
        parsed.kind === "valid" && selectSourceMapTarget(parsed, cursor.target);
      if (
        selected &&
        (selected.selection.kind === "unit") ===
          (cursor.area === "10 Lectures") &&
        Buffer.byteLength(JSON.stringify(selected)) <= contextLimit / 4
      ) {
        selection = { path, sha256: source.sha256, ...selected };
      } else {
        issues.push({ path, issue: "select-source-manually" });
      }
    }
  }
  const prior =
    report.latestRecord &&
    (await observe(report.latestRecord.path, report.latestRecord.sha256));

  const definition = await observe(paths.definition, report.definitionSha256);
  if (!definition) return { cursor, documents, issues };

  const stock =
    !local && issues.length === 0
      ? await stockStartControls(root, cursor, inputs)
      : undefined;
  let remaining = contextLimit;
  for (const input of [...inputs, definition, prior]) {
    if (!input) continue;
    const { path, sha256: hash, text } = input;
    const excerpt = stock?.get(path);
    if (excerpt) {
      const size = Buffer.byteLength(JSON.stringify(excerpt));
      if (size <= remaining) {
        remaining -= size;
        documents.push({ path, sha256: hash, stock: true, excerpt });
        continue;
      }
    }
    const size = Buffer.byteLength(JSON.stringify(text));
    if (size > remaining) {
      documents.push({ path, sha256: hash });
      issues.push({ path, issue: "read-mounted" });
    } else {
      remaining -= size;
      documents.push(input);
    }
  }

  return {
    cursor,
    documents,
    issues,
    ...(selection && { sourceMap: selection }),
    ...(research && {
      researchMap: researchProjectControlPaths.researchMap,
      sourceRegister: researchProjectControlPaths.sourceRegister,
    }),
  };

  async function observe(path: string, expected?: string) {
    try {
      const text = await recordText(root, path);
      const hash = sha256(text);
      if (!expected || hash === expected) return { path, sha256: hash, text };
      issues.push({ path, issue: "changed" });
    } catch {
      issues.push({ path, issue: "unavailable" });
    }
    return undefined;
  }
}
