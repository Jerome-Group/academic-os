import { sha256 } from "../checksum.js";
import {
  components,
  curationEvent,
  type RecordRow,
  refiledPlacement,
  renamedPlacement,
} from "../curation/records.js";
import { decode } from "../imports/records.js";
import { controlFinding, failedControl } from "./control-finding.js";
import { writtenControlPaths } from "./control-paths.js";

export function moduleDecisions(text: string) {
  const events = new Map<string, RecordRow>();
  const checkpoint =
    /^\{"schema_version":4,"history_sha256":"([a-f0-9]{64})"\}\r?$/mu.exec(
      text,
    );
  const history = checkpoint ? text.slice(0, checkpoint.index) : "";
  if (
    checkpoint &&
    (!history ||
      sha256(history) !== checkpoint[1] ||
      history
        .split("\n")
        .slice(0, -1)
        .some((line) => ![1, 2, 3].includes(JSON.parse(line).schema_version)))
  )
    throw new Error("Curation history differs from its verified checkpoint.");
  const lines = (
    checkpoint ? text.slice(history.length + checkpoint[0].length + 1) : text
  ).split(/\r?\n/u);
  if (lines.at(-1) === "") lines.pop();
  for (const [i, line] of lines.entries()) {
    const row = decode(
      line,
      curationEvent,
      `Curation Register line ${i + 1} (use v4 with a verified edition and ISO timestamp)`,
    );
    const prior = events.get(row.edition);
    if ("rename" in row) {
      events.set(row.edition, renamedPlacement(prior, row.rename));
      continue;
    }
    if ("refile" in row) {
      events.set(row.edition, refiledPlacement(prior, row.refile));
      continue;
    }
    if (row.placement) components(row.placement.destination);
    if (prior && (prior.placement || !row.placement))
      throw new Error(`Duplicate edition on line ${i + 1}.`);
    events.set(row.edition, row);
  }
  return events;
}

export function validateCurationRegister(source: string | undefined) {
  const path = writtenControlPaths.curationRegister;
  try {
    if (source === undefined)
      throw new Error("No readable control exists at " + path + ".");
    return controlFinding(
      "MF-CURATION-001",
      path,
      "pass",
      `${moduleDecisions(source).size} verified edition records.`,
      "One current decision per edition.",
    );
  } catch (error) {
    return failedControl("MF-CURATION-001", path, [
      error instanceof Error ? error.message : "Invalid Curation Register.",
    ]);
  }
}
