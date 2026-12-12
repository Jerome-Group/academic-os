import { readControlDocument } from "../conformance/control-document.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { readDefinitionIdentity } from "../conformance/definition-shape.js";
import {
  semesterNumber,
  supportedContractVersion,
} from "../conformance/validate-definition.js";
import { isRecord } from "../conformance/value-shape.js";
import { historicalContextPath as contextPath } from "../contract/instruction-paths.js";
import { digest, sha256 } from "../controls/canonical-json.js";
import {
  readRecordAuthority,
  readSelectedModuleRecords,
  recordAuthorityPaths,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import type { ControlObservation } from "../controls/types.js";
import { OperationalError } from "../operational-error.js";
import { contextPreviewSpans } from "./context-preview-spans.js";

const definitionPath = writtenControlPaths.definition;
export const contextPreviewPaths = [...recordAuthorityPaths, contextPath];
const maximumContextBytes = 256 * 1024;

export interface ContextSourceObservation {
  readonly target: {
    readonly module: string;
    readonly semester: string;
    readonly academicYear?: string;
  };
  readonly files: readonly ControlObservation[];
}

type ContextAuthority = ReturnType<typeof readRecordAuthority>;

export function contextRecordPaths(
  authority: Exclude<ContextAuthority, { kind: "canonical" }>,
) {
  return authority.kind === "selected"
    ? selectedRecordReferences(authority.selector).map(({ path }) => path)
    : [definitionPath];
}

export function projectContextPreview({
  target,
  files,
}: ContextSourceObservation) {
  if (new Set(files.map(({ path }) => path)).size !== files.length)
    return contextPreviewRefusal("ambiguous-context-observations");
  const authority = readRecordAuthority(target.module, files);
  if (authority.kind === "canonical")
    return contextPreviewRefusal("generated-authority");
  const selected = authority.kind === "selected";
  const observedDefinition = selected
    ? readSelectedModuleRecords(authority, files).records.get("definition")
    : readLegacyDefinition(legacyDefinitionBytes(files));
  const definition =
    observedDefinition && readDefinitionIdentity(observedDefinition);
  const contractVersion = observedDefinition?.contract_version;
  if (
    !definition ||
    definition.code !== target.module ||
    definition.semester !== semesterNumber(target.semester) ||
    (target.academicYear !== undefined &&
      definition.academicYear !== target.academicYear) ||
    observedDefinition?.schema_version !== 2 ||
    typeof contractVersion !== "number" ||
    !Number.isInteger(contractVersion) ||
    contractVersion < 1 ||
    contractVersion > supportedContractVersion
  )
    return contextPreviewRefusal("definition-mismatch");
  const original = files.find(({ path }) => path === contextPath);
  if (original?.kind !== "file")
    return contextPreviewRefusal("missing-context");
  if (original.bytes.byteLength > maximumContextBytes)
    return contextPreviewRefusal("context-too-large");
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      original.bytes,
    );
  } catch {
    return contextPreviewRefusal("invalid-context-utf8");
  }
  if (source.length === 0 || source.includes("\0"))
    return contextPreviewRefusal("invalid-context-text");

  const spans = contextPreviewSpans(source, definition.code, definition.title);
  const plan = {
    schemaVersion: 1,
    target: {
      module: target.module,
      semester: target.semester,
      academicYear: definition.academicYear,
      contractVersion,
    },
    authority: selected
      ? {
          kind: "selected",
          selectorSha256: authority.selectorSha256,
          definitionSha256: authority.selector.records.definition,
        }
      : {
          kind: "legacy",
          definitionSha256: sha256(legacyDefinitionBytes(files)),
        },
    source: {
      path: contextPath,
      byteLength: original.bytes.byteLength,
      sha256: sha256(original.bytes),
    },
    spans,
  };
  return {
    report: {
      ...plan,
      outcome: spans.some(({ kind }) => kind === "unresolved")
        ? ("needs-review" as const)
        : ("previewed" as const),
      planSha256: digest(plan),
    },
    selector: selected ? authority.selector : undefined,
  };
}

export function contextPreviewRefusal(code: string) {
  return { report: { schemaVersion: 1, outcome: "refused" as const, code } };
}

function legacyDefinitionBytes(files: readonly ControlObservation[]) {
  const file = files.find(({ path }) => path === definitionPath);
  if (file?.kind !== "file")
    throw new OperationalError(
      "invalid-target",
      `Missing activation source ${definitionPath}.`,
    );
  return file.bytes;
}

function readLegacyDefinition(bytes: Uint8Array) {
  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
  const read = readControlDocument(decoded);
  return "value" in read && isRecord(read.value) ? read.value : undefined;
}
