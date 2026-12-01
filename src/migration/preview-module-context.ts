import { isDeepStrictEqual } from "node:util";
import { readControlDocument } from "../conformance/control-document.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { readDefinitionIdentity } from "../conformance/definition-shape.js";
import {
  semesterNumber,
  supportedContractVersion,
} from "../conformance/validate-definition.js";
import { isRecord } from "../conformance/value-shape.js";
import { digest, sha256 } from "../controls/canonical-json.js";
import {
  readRecordAuthority,
  readSelectedModuleRecords,
  recordAuthorityPaths,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import {
  configuredRecordTarget,
  type RecordRequest,
} from "./activate-module-records.js";
import { contextPreviewSpans } from "./context-preview-spans.js";
import {
  activationRootIdentity,
  readableSource,
  recordSnapshot,
} from "./record-activation-snapshot.js";

const contextPath = writtenControlPaths.context;
const definitionPath = writtenControlPaths.definition;
const contextPaths = [...recordAuthorityPaths, contextPath];
const maximumContextBytes = 256 * 1024;

export async function previewModuleContext(input: RecordRequest) {
  return (await observeModuleContext(input)).report;
}

export async function observeModuleContext(input: RecordRequest) {
  const target = await configuredRecordTarget(input);
  const root = target.moduleRoot;
  const rootIdentity = await activationRootIdentity(root);
  const contextSnapshot = await recordSnapshot(root, contextPaths);
  const authority = readRecordAuthority(target.module, contextSnapshot.files);
  if (authority.kind === "canonical") return refusal("generated-authority");
  const selected = authority.kind === "selected";
  const definitionPaths = selected
    ? selectedRecordReferences(authority.selector).map(({ path }) => path)
    : [definitionPath];
  const definitionSnapshot = await recordSnapshot(root, definitionPaths);
  const observedDefinition = selected
    ? readSelectedModuleRecords(
        authority,
        definitionSnapshot.files,
      ).records.get("definition")
    : readLegacyDefinition(
        readableSource(definitionSnapshot.files, definitionPath),
      );
  const definition =
    observedDefinition && readDefinitionIdentity(observedDefinition);
  const contractVersion = observedDefinition?.contract_version;
  if (
    !definition ||
    definition.code !== target.module ||
    definition.semester !== semesterNumber(target.semester) ||
    observedDefinition?.schema_version !== 2 ||
    typeof contractVersion !== "number" ||
    !Number.isInteger(contractVersion) ||
    contractVersion < 1 ||
    contractVersion > supportedContractVersion
  )
    return refusal("definition-mismatch");
  const original = contextSnapshot.files.find(
    ({ path }) => path === contextPath,
  );
  if (original?.kind !== "file") return refusal("missing-context");
  if (original.bytes.byteLength > maximumContextBytes)
    return refusal("context-too-large");
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      original.bytes,
    );
  } catch {
    return refusal("invalid-context-utf8");
  }
  if (source.length === 0 || source.includes("\0"))
    return refusal("invalid-context-text");

  const spans = contextPreviewSpans(source, definition.code, definition.title);
  const currentTarget = await configuredRecordTarget(input);
  if (!isDeepStrictEqual(currentTarget, target))
    return refusal("preview-input-changed");
  const current = await recordSnapshot(root, [
    ...contextPaths,
    ...definitionPaths,
  ]);
  if (
    !isDeepStrictEqual(current.assertions, [
      ...contextSnapshot.assertions,
      ...definitionSnapshot.assertions,
    ]) ||
    !isDeepStrictEqual(await activationRootIdentity(root), rootIdentity)
  )
    return refusal("preview-input-changed");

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
          definitionSha256: sha256(
            readableSource(definitionSnapshot.files, definitionPath),
          ),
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

function refusal(code: string) {
  return { report: { schemaVersion: 1, outcome: "refused" as const, code } };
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
