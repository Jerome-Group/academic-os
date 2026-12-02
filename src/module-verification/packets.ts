import { activitySchemas } from "../module-activity/generated/schemas.js";
import { controlSchemas } from "../controls/generated/schemas.js";
import { verificationDependencies } from "../controls/generated/verification-dependencies.js";
import {
  canonicalBase64,
  encodeCanonicalJson,
  freezeBytes,
} from "../controls/canonical-json.js";
import { safeRelativePath } from "../controls/safe-relative-path.js";
import { readStrictJson } from "../controls/strict-json.js";
import type * as Wire from "../controls/generated/module-verification-1.js";
import {
  binding,
  sameBinding,
  evaluationValidator,
} from "./evaluation-bytes.js";
import type { Binding } from "./evaluation-bytes.js";
export { binding, sameBinding, valueBinding } from "./evaluation-bytes.js";
export type { Binding } from "./evaluation-bytes.js";

export type FrozenBytes = Wire.PublicationContract_1_FrozenBytes;
export function immutable<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value;
}
export const maximumVerificationBytes = 8_388_608;
const schemaId = "urn:academic-os:module-verification:1";
export class VerificationFailure extends Error {
  constructor(readonly refusal: Wire.Refusal) {
    super(JSON.stringify(refusal));
  }
}
export function malformed(message: string): never {
  throw new VerificationFailure({
    kind: "malformed-packet",
    diagnostics: [message],
  });
}
export function requireBinding(
  subject: string,
  expected: Binding,
  observed: Binding,
  kind: "binding-mismatch" | "stale-input" = "binding-mismatch",
): void {
  if (!sameBinding(expected, observed))
    throw new VerificationFailure({
      kind,
      subject,
      expected: {
        byteLength: expected.byteLength,
        byteSha256: expected.byteSha256,
      },
      observed: {
        byteLength: observed.byteLength,
        byteSha256: observed.byteSha256,
      },
    });
}
export function bytes(value: FrozenBytes): Uint8Array {
  if (!canonicalBase64(value.bytesBase64)) malformed("Noncanonical base64.");
  const decoded = Buffer.from(value.bytesBase64, "base64");
  requireBinding("frozen-bytes", value, binding(decoded));
  return decoded;
}
export function logicalFile(
  path: string,
  content: Uint8Array | string,
): Wire.LogicalFile {
  return {
    path,
    content: freezeBytes(
      typeof content === "string" ? Buffer.from(content) : content,
    ),
  };
}
export function jsonFile(path: string, value: unknown): Wire.LogicalFile {
  return logicalFile(path, encodeCanonicalJson(value));
}
export function readJson(bytes: Uint8Array): unknown {
  const read = readStrictJson(bytes, "module-verification");
  if (read.kind !== "read")
    malformed(read.diagnostics.map((d) => d.message).join(" "));
  return read.value;
}
export function parseVerification<T>(
  value: unknown,
  name: string,
  budget = true,
): T {
  if (budget) requireBudget(value, "request");
  const validate = evaluationValidator<T>(name);
  if (!validate(value))
    malformed(
      `Invalid ${name}: ${validate.errors?.map(({ instancePath, message }) => `${instancePath} ${message}`).join("; ") ?? "schema refusal"}.`,
    );
  validateFrozen(value);
  return value;
}
function validateFrozen(value: unknown): void {
  if (!value || typeof value !== "object") return;
  if ("bytesBase64" in value) {
    const validate = evaluationValidator<FrozenBytes>("FrozenBytes");
    if (!validate(value)) malformed("Invalid frozen byte value.");
    bytes(value);
    return;
  }
  for (const item of Object.values(value)) validateFrozen(item);
}
export function requireBudget(
  value: unknown,
  direction: "request" | "response",
): number {
  const length = encodeCanonicalJson(value).byteLength;
  if (length > maximumVerificationBytes)
    throw new VerificationFailure({
      kind: "packet-overflow",
      direction,
      actualBytes: length,
      limitBytes: maximumVerificationBytes,
    });
  return length;
}
export function verificationProblem(error: unknown): {
  kind: "refused";
  refusal: Wire.Refusal;
} {
  return {
    kind: "refused",
    refusal:
      error instanceof VerificationFailure
        ? error.refusal
        : {
            kind: "malformed-packet",
            diagnostics: [
              error instanceof Error ? error.message : String(error),
            ],
          },
  };
}
export const safePath = safeRelativePath;
export function verificationWireSchema(name: string): {
  type: "object";
  [key: string]: unknown;
} {
  const definitions: Record<string, unknown> = {};
  const registered = [
    ...controlSchemas,
    ...activitySchemas,
    verificationDependencies,
  ];
  const rewrite = (value: unknown, owner: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => rewrite(item, owner));
    if (!value || typeof value !== "object") return value;
    if ("$ref" in value && typeof value.$ref === "string") {
      const [external, fragment = ""] = value.$ref.split("#");
      const id = external || owner;
      const target = fragment.replace(/^\/definitions\//u, "");
      const key = `${id.replaceAll(/[^A-Za-z0-9]/gu, "_")}_${target}`;
      if (!(key in definitions)) {
        const schema = registered.find((schema) => schema.$id === id);
        if (!schema || !("definitions" in schema))
          malformed(`Unknown wire schema ${id}.`);
        const entries = Object.entries(schema.definitions);
        const found = entries.find(([name]) => name === target)?.[1];
        if (!found) malformed(`Unknown wire definition ${target}.`);
        definitions[key] = {};
        definitions[key] = rewrite(found, id);
      }
      return { $ref: `#/definitions/${key}` };
    }
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !["$id", "$schema", "definitions"].includes(key))
        .map(([key, child]) => [key, rewrite(child, owner)]),
    );
  };
  const root = rewrite({ $ref: `${schemaId}#/definitions/${name}` }, schemaId);
  return {
    type: "object",
    $id: `${schemaId}:wire:${name}`,
    allOf: [root],
    definitions,
  };
}
