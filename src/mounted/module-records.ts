import { sha256 } from "../checksum.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import {
  validateDefinition,
  validatePersonalDefinition,
} from "../conformance/validate-definition.js";
import { inspectTaskRegister } from "../conformance/validate-task-register.js";
import { validateTextbookRegister } from "../conformance/validate-textbook-register.js";
import { OperationalError } from "../operational-error.js";
import { readSafeFile } from "./read-safe-file.js";

export const taskRecords = ["definition", "taskRegister"] as const;
export const studyRecords = ["sourceMap", "textbookRegister"] as const;

async function readRecord(
  root: string,
  role: (typeof taskRecords | typeof studyRecords)[number],
) {
  const path = writtenControlPaths[role];
  const source = await readSafeFile(root, path.split("/"), path);
  return { role, path, source, sha256: sha256(source) };
}

type RecordSelection =
  { module: string; semester?: string } | { personal: true };

export async function readModuleTasks(
  root: string,
  module: string,
  semester: string,
) {
  return readSelectedTaskRecords(root, { module, semester });
}

async function readSelectedTaskRecords(
  root: string,
  selection: RecordSelection,
) {
  const [definition, tasks] = await Promise.all([
    readRecord(root, taskRecords[0]),
    readRecord(root, taskRecords[1]),
  ]);
  const validated =
    "personal" in selection
      ? validatePersonalDefinition(definition.source)
      : validateDefinition(
          definition.source,
          selection.module,
          selection.semester ?? "",
        );
  const { finding, valid } = inspectTaskRegister(tasks.source);
  const problems = [...validated.findings, finding].filter(
    (row) => row.status !== "pass",
  );
  if (problems.length || !valid || !validated.definition)
    throw new OperationalError(
      "invalid-target",
      problems.map((row) => `${row.path} ${row.evidence}`).join("\n"),
    );
  return {
    definition,
    tasks,
    register: valid.register,
    module: validated.definition.code,
  };
}

export async function readStudyRecords(root: string, module: string) {
  const [map, textbooks] = await Promise.all([
    readRecord(root, studyRecords[0]),
    readRecord(root, studyRecords[1]),
  ]);
  const sourceMap = readSourceMap(map.source);
  const problems = [
    sourceMap.finding,
    validateTextbookRegister(textbooks.source, module),
  ].filter((row) => row.status !== "pass");
  if (problems.length || sourceMap.kind !== "valid")
    throw new OperationalError(
      "invalid-target",
      problems.map((row) => `${row.path} ${row.evidence}`).join("\n"),
    );
  return {
    map,
    textbooks,
    sourceMapUnitOrder: sourceMap.units.map((row) => row.unit),
  };
}

export async function readMountedRecordReport(
  root: string,
  selection: RecordSelection,
) {
  const { definition, tasks, module } = await readSelectedTaskRecords(
    root,
    selection,
  );
  const { map, textbooks, sourceMapUnitOrder } = await readStudyRecords(
    root,
    module,
  );
  if (
    "personal" in selection &&
    (await readRecord(root, "definition")).sha256 !== definition.sha256
  )
    throw new OperationalError(
      "invalid-target",
      "Personal Module Definition changed during inspection. Retry with the current records.",
    );
  return {
    schemaVersion: 1,
    module,
    outcome: "valid",
    records: [definition, map, tasks, textbooks].map(
      ({ role, path, sha256 }) => ({ role, path, sha256 }),
    ),
    sourceMapUnitOrder,
  };
}
