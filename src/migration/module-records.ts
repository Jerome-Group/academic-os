import { isAlias, isScalar, parseDocument, visit } from "yaml";
import { readControlDocument } from "../conformance/control-document.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { readDefinitionIdentity } from "../conformance/definition-shape.js";
import { readSourceMap } from "../conformance/source-map.js";
import { isRecord } from "../conformance/value-shape.js";
import { supportedContractVersion } from "../conformance/validate-definition.js";
import {
  type ControlObservation,
  encodeCanonicalJson,
  moduleHeadPath,
  sha256,
} from "../controls/index.js";
import type { ModuleJsonRecord } from "../controls/generated/module-json-record-1.js";
import { recordSelectorPath } from "../controls/record-selection.js";

const legacyRecords = [
  ["definition", writtenControlPaths.definition],
  ["task-register", writtenControlPaths.taskRegister],
  ["source-map", writtenControlPaths.sourceMap],
  ["textbook-register", writtenControlPaths.textbookRegister],
] as const satisfies readonly [ModuleJsonRecord["kind"], string][];

export type RecordKind = ModuleJsonRecord["kind"];
const recordPaths = legacyRecords.map(([kind, sourcePath]) => ({
  kind,
  sourcePath,
  targetPath: sourcePath.replace(/\.yaml$/u, ".json"),
}));

export const moduleRecordPreviewPaths = [
  moduleHeadPath,
  recordSelectorPath,
  ...recordPaths.flatMap(({ sourcePath, targetPath }) => [
    sourcePath,
    targetPath,
  ]),
];

type ProjectionRefusal =
  | "invalid-yaml"
  | "unsupported-yaml-number"
  | "unsupported-yaml-alias"
  | "invalid-definition-identity"
  | "invalid-source-map"
  | "unsupported-json-value";

type Projection =
  | { outcome: "projected"; bytes: Uint8Array; sourceHasComments: boolean }
  | { outcome: "refused"; code: ProjectionRefusal };

type RecordPlan = (typeof recordPaths)[number] &
  (
    | { outcome: "absent" }
    | {
        outcome: "candidate";
        sourceSha256: string;
        sourceHasComments: boolean;
        candidateSha256: string;
        candidateBytes: number;
      }
    | {
        outcome: "refused";
        code:
          | ProjectionRefusal
          | "canonical-head-present"
          | "target-already-present"
          | "source-unreadable";
      }
  );

export function planModuleJsonRecords(input: {
  module: string;
  files: readonly ControlObservation[];
}) {
  const observed = new Map(input.files.map((file) => [file.path, file]));
  const records: RecordPlan[] = recordPaths.map((paths) => {
    if (observed.has(moduleHeadPath) || observed.has(recordSelectorPath))
      return { ...paths, outcome: "refused", code: "canonical-head-present" };
    if (observed.has(paths.targetPath))
      return { ...paths, outcome: "refused", code: "target-already-present" };
    const source = observed.get(paths.sourcePath);
    if (source === undefined) return { ...paths, outcome: "absent" };
    if (source.kind === "unreadable")
      return { ...paths, outcome: "refused", code: "source-unreadable" };

    const projection = projectModuleRecord(
      paths.kind,
      input.module,
      source.bytes,
    );
    if (projection.outcome === "refused") return { ...paths, ...projection };
    return {
      ...paths,
      outcome: "candidate",
      sourceSha256: sha256(source.bytes),
      sourceHasComments: projection.sourceHasComments,
      candidateSha256: sha256(projection.bytes),
      candidateBytes: projection.bytes.byteLength,
    };
  });

  return {
    schemaVersion: 1,
    module: input.module,
    outcome:
      records.some(({ outcome }) => outcome === "refused") ||
      !records.some(
        ({ kind, outcome }) => kind === "definition" && outcome === "candidate",
      )
        ? "refused"
        : "planned",
    records,
  };
}

export function projectModuleRecord(
  kind: RecordKind,
  module: string,
  bytes: Uint8Array,
): Projection {
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    return { outcome: "refused", code: "invalid-yaml" };
  }
  const document = parseDocument(source, { intAsBigInt: true });
  if (document.errors.length > 0 || document.warnings.length > 0)
    return { outcome: "refused", code: "invalid-yaml" };
  let sourceHasComments = Boolean(document.comment || document.commentBefore);
  let hasAlias = false;
  let unsupportedNumber = false;
  visit(document, (_key, node) => {
    if (
      node !== null &&
      typeof node === "object" &&
      (("comment" in node && node.comment) ||
        ("commentBefore" in node && node.commentBefore))
    )
      sourceHasComments = true;
    if (isAlias(node)) hasAlias = true;
    if (
      isScalar(node) &&
      (typeof node.value === "number" ||
        (typeof node.value === "bigint" &&
          !Number.isSafeInteger(Number(node.value))))
    )
      unsupportedNumber = true;
  });
  if (hasAlias) return { outcome: "refused", code: "unsupported-yaml-alias" };
  if (unsupportedNumber)
    return { outcome: "refused", code: "unsupported-yaml-number" };

  const read = readControlDocument(source);
  if ("problems" in read || !isRecord(read.value))
    return { outcome: "refused", code: "invalid-yaml" };
  const record = read.value;
  if (
    kind === "definition" &&
    (readDefinitionIdentity(record)?.code !== module ||
      record.schema_version !== 2 ||
      typeof record.contract_version !== "number" ||
      record.contract_version < 1 ||
      record.contract_version > supportedContractVersion)
  )
    return { outcome: "refused", code: "invalid-definition-identity" };
  let candidate: Record<string, unknown> = record;
  if (kind === "source-map") {
    const map = readSourceMap(source);
    if (map.kind === "invalid")
      return { outcome: "refused", code: "invalid-source-map" };
    candidate = { ...record, units: map.units };
  }
  try {
    const encoded = Buffer.concat([
      encodeCanonicalJson({ kind, record: candidate, schemaVersion: 1 }),
      Buffer.from("\n"),
    ]);
    if (encoded.byteLength > 8 * 1024 * 1024)
      return { outcome: "refused", code: "unsupported-json-value" };
    return { outcome: "projected", bytes: encoded, sourceHasComments };
  } catch {
    return { outcome: "refused", code: "unsupported-json-value" };
  }
}
