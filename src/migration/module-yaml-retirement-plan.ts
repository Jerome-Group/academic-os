import { Ajv } from "ajv";
import { writtenControlPaths } from "../conformance/control-paths.js";
import type { RecordKind } from "./module-records.js";
import type { SourceAssertion } from "./record-activation-snapshot.js";

export const retirementRoles = [
  ["definition", writtenControlPaths.definition],
  ["source-map", writtenControlPaths.sourceMap],
  ["task-register", writtenControlPaths.taskRegister],
  ["textbook-register", writtenControlPaths.textbookRegister],
] as const;
export type YamlRetirementPlan = {
  schemaVersion: 1;
  sourceFormat: "yaml";
  module: string;
  semester: string;
  moduleRoot: string;
  backupRoot: string;
  rootIdentity: { dev: number; ino: number }[];
  backupIdentity: { dev: number; ino: number };
  selectorSha256: string;
  sources: (SourceAssertion & {
    role: RecordKind;
    recordSha256: string | null;
  })[];
};
const identity = {
  type: "object",
  additionalProperties: false,
  required: ["dev", "ino"],
  properties: { dev: { type: "number" }, ino: { type: "number" } },
};
const digest = { type: "string", pattern: "^[a-f0-9]{64}$" };
export const validateRetirementPlan = new Ajv({
  strict: false,
}).compile<YamlRetirementPlan>({
  type: "object",
  additionalProperties: false,
  required: [
    "schemaVersion",
    "sourceFormat",
    "module",
    "semester",
    "moduleRoot",
    "backupRoot",
    "rootIdentity",
    "backupIdentity",
    "selectorSha256",
    "sources",
  ],
  properties: {
    schemaVersion: { const: 1 },
    sourceFormat: { const: "yaml" },
    module: { type: "string" },
    semester: { type: "string" },
    moduleRoot: { type: "string" },
    backupRoot: { type: "string" },
    rootIdentity: { type: "array", minItems: 2, maxItems: 2, items: identity },
    backupIdentity: identity,
    selectorSha256: digest,
    sources: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["role", "path", "sha256", "metadata", "recordSha256"],
        properties: {
          role: { enum: retirementRoles.map(([role]) => role) },
          path: { type: "string" },
          sha256: { anyOf: [digest, { type: "null" }] },
          recordSha256: { anyOf: [digest, { type: "null" }] },
          metadata: {
            anyOf: [
              { type: "null" },
              {
                type: "object",
                additionalProperties: false,
                required: ["dev", "ino", "size", "mtimeMs", "mode", "uid"],
                properties: {
                  dev: { type: "number" },
                  ino: { type: "number" },
                  size: { type: "number" },
                  mtimeMs: { type: "string" },
                  mode: { type: "number" },
                  uid: { type: "number" },
                },
              },
            ],
          },
        },
      },
    },
  },
});
