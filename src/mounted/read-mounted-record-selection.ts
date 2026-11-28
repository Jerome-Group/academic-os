import {
  recordAuthorityPaths,
  readRecordAuthority,
  readSelectedModuleRecords,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { OperationalError } from "../operational-error.js";
import { observeControlFiles } from "./observe-module-controls.js";

export async function readMountedRecordReport(root: string, module: string) {
  const read = await readMountedRecordSelection(root, module);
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

export async function readMountedRecordSelection(root: string, module: string) {
  const observeAuthority = async () =>
    readRecordAuthority(
      module,
      await observeControlFiles(root, recordAuthorityPaths),
    );
  const authority = await observeAuthority();
  if (authority.kind !== "selected") return authority;

  const paths = selectedRecordReferences(authority.selector).map(
    ({ path }) => path,
  );
  const selected = readSelectedModuleRecords(
    authority,
    await observeControlFiles(root, paths),
  );
  const after = await observeAuthority();
  if (
    after.kind !== "selected" ||
    after.selectorSha256 !== authority.selectorSha256
  )
    throw new OperationalError(
      "invalid-target",
      "Module record authority changed during observation.",
    );
  return { ...authority, ...selected };
}
