import { sha256 } from "../checksum.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { validateTaskRegister } from "../conformance/validate-task-register.js";
import { validateTextbookRegister } from "../conformance/validate-textbook-register.js";
import { OperationalError } from "../operational-error.js";
import { readSafeFile } from "./read-safe-file.js";

export const moduleRecordRoles = [
  "definition",
  "sourceMap",
  "taskRegister",
  "textbookRegister",
] as const;
export async function readCheckedModuleRecords(
  root: string,
  module: string,
  semester = "",
) {
  const roles = moduleRecordRoles;
  const records = await Promise.all(
    roles.map(async (role) => {
      const path = writtenControlPaths[role];
      const source = await readSafeFile(root, path.split("/"), path);
      return { role, path, source, sha256: sha256(source) };
    }),
  );
  const [definition, map, tasks, textbooks] = records.map((r) => r.source);
  const validated = validateDefinition(definition, module, semester);
  const sourceMap = readSourceMap(map);
  const problems = [
    ...validated.findings,
    sourceMap.finding,
    validateTaskRegister(tasks, validated.importerRoots),
    validateTextbookRegister(textbooks, module),
  ].filter((row) => row.status !== "pass");
  if (problems.length || sourceMap.kind !== "valid")
    throw new OperationalError(
      "invalid-target",
      problems.map((row) => row.path + " " + row.evidence).join("\n"),
    );
  return {
    records,
    importerRoots: validated.importerRoots,
    sourceMapUnitOrder: sourceMap.units.map((row) => row.unit),
  };
}

export async function readMountedRecordReport(
  root: string,
  module: string,
  semester = "",
) {
  const { records, sourceMapUnitOrder } = await readCheckedModuleRecords(
    root,
    module,
    semester,
  );
  return {
    schemaVersion: 1,
    module,
    outcome: "valid",
    records: records.map(({ role, path, sha256 }) => ({ role, path, sha256 })),
    sourceMapUnitOrder,
  };
}
