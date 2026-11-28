import {
  recordSelectorPath,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { OperationalError } from "../operational-error.js";
import { readMountedRecordSelection } from "./read-mounted-record-selection.js";

export type SelectedRecords = Extract<
  Awaited<ReturnType<typeof readMountedRecordSelection>>,
  { kind: "selected" }
>;

export async function readSelectedControls(
  root: string,
  module: string,
  semester?: string,
) {
  const selection = await readMountedRecordSelection(root, module, semester);
  if (selection.kind === "legacy") return undefined;
  if (selection.kind !== "selected")
    throw new OperationalError(
      "invalid-target",
      "Module uses a different control authority; retained YAML is not authoritative.",
    );
  return selection;
}

export function selectedControl(
  selection: SelectedRecords,
  kind: "definition" | "source-map" | "task-register" | "textbook-register",
) {
  const reference = selectedRecordReferences(selection.selector).find(
    (entry) => entry.kind === kind,
  );
  const record = selection.records.get(kind);
  if (reference === undefined || record === undefined)
    throw new OperationalError(
      "invalid-target",
      `Selected ${kind} is missing.`,
    );
  return {
    path: reference.path,
    sha256: reference.digest,
    text:
      kind === "source-map"
        ? orderedSourceMapText(record)
        : JSON.stringify(record),
  };
}

export function selectedControlEvidence(selection: SelectedRecords) {
  return {
    selectorPath: recordSelectorPath,
    selectorSha256: selection.selectorSha256,
    records: selectedRecordReferences(selection.selector).map(
      ({ kind, path, digest }) => ({ kind, path, sha256: digest }),
    ),
    sourceMapUnitOrder: selection.unitOrder,
  };
}

function orderedSourceMapText(record: Record<string, unknown>): string {
  // The mounted reader validated the ordered unit array. Keep textual order,
  // including integer-like unit names, through the native document parser.
  const units = record.units as { unit: string; source: unknown }[];
  return `{"units":{${units.map(({ unit, source }) => `${JSON.stringify(unit)}:${JSON.stringify(source)}`).join(",")}}${record.exercise_sets === undefined ? "" : `,"exercise_sets":${JSON.stringify(record.exercise_sets)}`}}`;
}

export type SelectedControlEvidence = ReturnType<
  typeof selectedControlEvidence
>;
