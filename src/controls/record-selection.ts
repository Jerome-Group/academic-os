import type { ValidateFunction } from "ajv";
import { readDefinitionIdentity } from "../conformance/definition-shape.js";
import { jsonSourceMapUnitOrder } from "../conformance/source-map.js";
import {
  readDefinitionImporterRoots,
  supportedContractVersion,
} from "../conformance/validate-definition.js";
import { validateTaskRegister } from "../conformance/validate-task-register.js";
import { validateTextbookRegister } from "../conformance/validate-textbook-register.js";
import { isRecord } from "../conformance/value-shape.js";
import { OperationalError } from "../operational-error.js";
import { encodeCanonicalJson, sha256 } from "./canonical-json.js";
import type { ModuleJsonRecord } from "./generated/module-json-record-1.js";
import type { ModuleRecordSelector } from "./generated/module-record-selector-1.js";
import {
  moduleHeadPath,
  moduleRecordDirectory,
  recordSelectorPath,
} from "./authority-paths.js";
export { recordSelectorPath } from "./authority-paths.js";
import {
  validateModuleJsonRecord,
  validateModuleRecordSelector,
} from "./record-schema-registry.js";
import { readStrictJson } from "./strict-json.js";
import type { ControlObservation } from "./types.js";

export const recordAuthorityPaths = [recordSelectorPath, moduleHeadPath];

export function readRecordAuthority(
  module: string,
  files: readonly ControlObservation[],
) {
  const head = files.find((file) => file.path === moduleHeadPath);
  const selected = files.find((file) => file.path === recordSelectorPath);
  if (selected === undefined) {
    if (head === undefined) return { kind: "legacy" as const };
    return {
      kind: "canonical" as const,
      headSha256: head.kind === "file" ? sha256(head.bytes) : null,
    };
  }
  if (head !== undefined)
    throw refuse("Two incompatible Module control selectors are present.");
  const bytes = readable(selected, recordSelectorPath);
  const selector = parseCanonical(
    bytes,
    recordSelectorPath,
    validateModuleRecordSelector,
  );
  if (selector.identity.code !== module)
    throw refuse("Selected record identity differs from the Module root.");
  return { kind: "selected" as const, selector, selectorSha256: sha256(bytes) };
}

export function selectedRecordReferences(selector: ModuleRecordSelector) {
  return Object.entries(selector.records).flatMap(([kind, digest]) =>
    digest === null
      ? []
      : [
          {
            kind,
            digest,
            path: `${moduleRecordDirectory}/${kind}/${digest}.json`,
          },
        ],
  );
}

type Selection = Extract<
  ReturnType<typeof readRecordAuthority>,
  { kind: "selected" }
>;

export function readSelectedModuleRecords(
  selection: Selection,
  files: readonly ControlObservation[],
) {
  const records = new Map<
    ModuleJsonRecord["kind"],
    ModuleJsonRecord["record"]
  >();
  for (const { kind, digest, path } of selectedRecordReferences(
    selection.selector,
  )) {
    const bytes = readable(
      files.find((file) => file.path === path),
      path,
    );
    if (sha256(bytes) !== digest)
      throw refuse(`Selected record bytes differ from the digest for ${kind}.`);
    const { kind: actualKind, record } = parseCanonical(
      bytes,
      path,
      validateModuleJsonRecord,
    );
    if (actualKind !== kind)
      throw refuse(`Selected record declares the wrong role for ${kind}.`);
    records.set(actualKind, record);
  }
  const definition = records.get("definition");
  const expected = selection.selector.identity;
  if (!isRecord(definition)) throw refuse("Selected Definition is missing.");
  const identity = readDefinitionIdentity(definition);
  if (
    identity === undefined ||
    identity.code !== expected.code ||
    identity.academicYear !== expected.academicYear ||
    identity.semester !== expected.semester ||
    definition.schema_version !== 2 ||
    typeof definition.contract_version !== "number" ||
    definition.contract_version < 1 ||
    definition.contract_version > supportedContractVersion
  )
    throw refuse(
      "Selected Definition conflicts with the selector identity or version.",
    );
  const sourceMap = records.get("source-map");
  const unitOrder =
    sourceMap === undefined ? [] : jsonSourceMapUnitOrder(sourceMap);
  if (unitOrder === undefined)
    throw refuse("Selected Source Map does not match the ordered unit schema.");

  const task = records.get("task-register");
  const importerRoots = readDefinitionImporterRoots(JSON.stringify(definition));
  if (
    task !== undefined &&
    validateTaskRegister(JSON.stringify(task), importerRoots).status !== "pass"
  )
    throw refuse("Selected Task Register does not match the task schema.");
  const textbook = records.get("textbook-register");
  if (
    textbook !== undefined &&
    validateTextbookRegister(JSON.stringify(textbook), expected.code).status !==
      "pass"
  )
    throw refuse(
      "Selected Textbook Register does not match the extraction schema.",
    );
  return { records, unitOrder };
}

function readable(
  observed: ControlObservation | undefined,
  path: string,
): Uint8Array {
  if (observed?.kind !== "file")
    throw refuse(`Selected record is missing or unreadable at ${path}.`);
  return observed.bytes;
}

function parseCanonical<T>(
  bytes: Uint8Array,
  path: string,
  validate: ValidateFunction<T>,
): T {
  const read = readStrictJson(bytes, path);
  if (read.kind !== "read" || !validate(read.value))
    throw refuse(`Invalid versioned JSON record at ${path}.`);
  const expected = Buffer.concat([
    encodeCanonicalJson(read.value),
    Buffer.from("\n"),
  ]);
  if (!expected.equals(bytes))
    throw refuse(`Selected record is not canonical JSON at ${path}.`);
  return read.value;
}

function refuse(message: string) {
  return new OperationalError("invalid-target", message);
}
