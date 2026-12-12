import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { moduleControlPaths } from "../../src/conformance/control-paths.js";

export const seededTaskRegister = '{"tasks":[]}\n';

export async function writeTaskModuleDefinition(
  root: string,
  code: string,
  semester = 1,
): Promise<string> {
  const path = join(root, moduleControlPaths.definition);
  await writeFile(
    path,
    JSON.stringify({
      schema_version: 2,
      contract_version: 9,
      module: { code, title: "Synthetic Task Module" },
      offering: { academic_year: "2026-2027", semester, status: "active" },
      structure: {
        tutorials: { layout: "flat" },
        assessments: {
          quizzes: { enabled: false },
          tests: { enabled: false },
          assignments: { enabled: false },
        },
        projects: { enabled: false },
        labs: { enabled: false },
        resource_categories: [],
      },
      sources: {
        ntulearn: [
          { role: "primary", destination: "NTULearn", evidence: ["fixture"] },
        ],
      },
      evidence: {
        fixture: { source: "Synthetic fixture", checked_at: "2026-08-11" },
      },
      exceptions: [],
    }),
  );
  return path;
}
