import { Ajv } from "ajv";
import { readDefinitionIdentity } from "../conformance/definition-shape.js";
import { semesterNumber } from "../conformance/validate-definition.js";
import type { ModuleRecordSelector } from "../controls/generated/module-record-selector-1.js";
import { encodeCanonicalJson, sha256 } from "../controls/index.js";
import {
  readRecordAuthority,
  readSelectedModuleRecords,
  recordSelectorPath,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { validateModuleRecordSelector } from "../controls/schema-registry.js";
import {
  planModuleJsonRecords,
  projectModuleRecord,
  type RecordKind,
} from "./module-records.js";
import {
  activationRootIdentity,
  readableSource,
  recordSnapshot,
  refusal,
} from "./record-activation-snapshot.js";

export const line = (value: unknown) =>
  Buffer.concat([encodeCanonicalJson(value), Buffer.from("\n")]);
export type ActivationPlan = {
  schemaVersion: 1;
  module: string;
  semester: string;
  rootSha256: string;
  rootIdentity: { dev: number; ino: number }[];
  assertions: Awaited<ReturnType<typeof recordSnapshot>>["assertions"];
  selector: ModuleRecordSelector;
  records: {
    kind: RecordKind;
    sourcePath: string;
    sourceSha256: string;
    candidateSha256: string;
  }[];
};
const hash = { type: "string", pattern: "^[a-f0-9]{64}$" };
const stamp = {
  type: "object",
  additionalProperties: false,
  required: ["dev", "ino", "size", "mtimeMs", "mode", "uid"],
  properties: Object.fromEntries(
    ["dev", "ino", "size", "mtimeMs", "mode", "uid"].map((key) => [
      key,
      { type: key === "mtimeMs" ? "string" : "number" },
    ]),
  ),
};
const validatePlan = new Ajv({ strict: false }).compile<ActivationPlan>({
  type: "object",
  additionalProperties: false,
  required: [
    "schemaVersion",
    "module",
    "semester",
    "rootSha256",
    "rootIdentity",
    "assertions",
    "selector",
    "records",
  ],
  properties: {
    schemaVersion: { const: 1 },
    module: { type: "string" },
    semester: { type: "string" },
    rootSha256: hash,
    rootIdentity: {
      type: "array",
      minItems: 2,
      maxItems: 2,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["dev", "ino"],
        properties: { dev: { type: "number" }, ino: { type: "number" } },
      },
    },
    assertions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["path", "sha256", "metadata"],
        properties: {
          path: { type: "string" },
          sha256: { anyOf: [hash, { type: "null" }] },
          metadata: { anyOf: [stamp, { type: "null" }] },
        },
      },
    },
    selector: { type: "object" },
    records: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "sourcePath", "sourceSha256", "candidateSha256"],
        properties: {
          kind: {
            enum: [
              "definition",
              "task-register",
              "source-map",
              "textbook-register",
            ],
          },
          sourcePath: { type: "string" },
          sourceSha256: hash,
          candidateSha256: hash,
        },
      },
    },
  },
});
export function parseActivationPlan(bytes: Buffer, digest: string) {
  if (sha256(bytes) !== digest)
    throw refusal("Staged plan differs from the confirmed digest.");
  const value: unknown = JSON.parse(bytes.toString("utf8"));
  if (
    !validatePlan(value) ||
    !validateModuleRecordSelector(value.selector) ||
    !line(value).equals(bytes)
  )
    throw refusal("Invalid staged activation plan.");
  return value;
}
export async function buildActivationPlan(
  root: string,
  module: string,
  semester: string,
) {
  const rootIdentity = await activationRootIdentity(root);
  const snapshot = await recordSnapshot(root);
  const preview = planModuleJsonRecords({ module, files: snapshot.files });
  if (preview.outcome !== "planned")
    throw refusal(
      "Module record activation requires supported legacy sources and unused authorities and JSON names.",
    );
  const originals = new Map<string, Buffer>();
  const candidates = new Map<string, Buffer>();
  const records: ActivationPlan["records"] = [];
  const hashes: ModuleRecordSelector["records"] = {
    definition: "",
    "source-map": null,
    "task-register": null,
    "textbook-register": null,
  };
  for (const record of preview.records) {
    if (record.outcome !== "candidate") continue;
    const original = readableSource(snapshot.files, record.sourcePath);
    const projected = projectModuleRecord(record.kind, module, original);
    if (projected.outcome !== "projected")
      throw refusal("Activation projection changed.");
    originals.set(record.kind, original);
    candidates.set(record.kind, Buffer.from(projected.bytes));
    hashes[record.kind] = record.candidateSha256;
    records.push({
      kind: record.kind,
      sourcePath: record.sourcePath,
      sourceSha256: record.sourceSha256,
      candidateSha256: record.candidateSha256,
    });
  }
  const definitionBytes = candidates.get("definition");
  if (definitionBytes === undefined)
    throw refusal("Activation requires a Definition.");
  const definition: { record: Record<string, unknown> } = JSON.parse(
    definitionBytes.toString("utf8"),
  );
  const identity = readDefinitionIdentity(definition.record);
  if (
    identity === undefined ||
    (identity.semester !== 1 && identity.semester !== 2)
  )
    throw refusal("Invalid activation offering.");
  if (identity.semester !== semesterNumber(semester))
    throw refusal(
      `Definition offering differs from configured semester ${semester}.`,
    );
  const selector: ModuleRecordSelector = {
    kind: "module-record-selector",
    schemaVersion: 1,
    identity: {
      code: module,
      academicYear: identity.academicYear,
      semester: identity.semester,
    },
    records: hashes,
  };
  validateActivationCandidates(module, selector, candidates);
  const plan: ActivationPlan = {
    schemaVersion: 1,
    module,
    semester,
    rootSha256: sha256(Buffer.from(root)),
    rootIdentity,
    assertions: snapshot.assertions,
    selector,
    records,
  };
  if (
    !line(await recordSnapshot(root).then((x) => x.assertions)).equals(
      line(plan.assertions),
    ) ||
    !line(await activationRootIdentity(root)).equals(line(rootIdentity))
  )
    throw refusal("Module sources changed during staging.");
  return { plan, originals, candidates };
}
export function validateActivationCandidates(
  module: string,
  selector: ModuleRecordSelector,
  candidates: ReadonlyMap<string, Buffer>,
) {
  const authority = readRecordAuthority(module, [
    { kind: "file", path: recordSelectorPath, bytes: line(selector) },
  ]);
  if (authority.kind !== "selected")
    throw refusal("Invalid activation authority.");
  readSelectedModuleRecords(
    authority,
    selectedRecordReferences(selector).map(({ kind, path }) => ({
      kind: "file",
      path,
      bytes: candidates.get(kind) ?? Buffer.alloc(0),
    })),
  );
}
