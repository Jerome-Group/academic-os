import { semesterNumber } from "../conformance/validate-definition.js";
import {
  readRecordAuthority,
  readSelectedModuleRecords,
  recordAuthorityPaths,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { controlEvidence } from "../controls/evidence.js";
import { OperationalError } from "../operational-error.js";
import { observeControlFiles } from "./observe-module-controls.js";

export async function readMountedRecordReport(
  root: string,
  module: string,
  expectedSemester?: string,
) {
  const read = await readMountedRecordSelection(root, module, expectedSemester);
  return read.kind === "selected"
    ? {
        schemaVersion: 1,
        outcome: "selected",
        module,
        selectorSha256: read.selectorSha256,
        hashes: read.selector.records,
        sourceMapUnitOrder: read.unitOrder,
      }
    : { schemaVersion: 1, outcome: read.kind, module };
}

export async function readMountedRecordSelection(
  root: string,
  module: string,
  expectedSemester?: string,
) {
  const observeAuthority = async () =>
    readRecordAuthority(
      module,
      await observeControlFiles(root, recordAuthorityPaths),
    );
  const authority = await observeAuthority();
  if (authority.kind !== "selected") return authority;
  if (
    expectedSemester !== undefined &&
    authority.selector.identity.semester !== semesterNumber(expectedSemester)
  )
    throw new OperationalError(
      "invalid-target",
      `Selected record identity differs from configured semester ${expectedSemester}.`,
    );

  const paths = selectedRecordReferences(authority.selector).map(
    ({ path }) => path,
  );
  const files = await observeControlFiles(root, paths);
  const selected = readSelectedModuleRecords(authority, files);
  const after = await observeAuthority();
  if (
    after.kind !== "selected" ||
    after.selectorSha256 !== authority.selectorSha256
  )
    throw new OperationalError(
      "invalid-target",
      "Module record authority changed during observation.",
    );
  return { ...authority, ...selected, evidence: controlEvidence(files) };
}
