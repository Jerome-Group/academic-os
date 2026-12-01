import { Ajv, type ValidateFunction } from "ajv";
import {
  canonicalBase64,
  encodeCanonicalJson,
  sha256,
} from "../controls/canonical-json.js";
import type { PublicationContract_1_ByteBinding } from "../controls/generated/module-verification-1.js";
import { controlSchemas } from "../controls/generated/schemas.js";
import { verificationDependencies } from "../controls/generated/verification-dependencies.js";
import {
  moduleCalendarDate,
  nativeNulFreeBytes,
} from "../controls/module-data-formats.js";
import { readStrictJson } from "../controls/strict-json.js";
import { activitySchemas } from "../module-activity/generated/schemas.js";

export type Binding = PublicationContract_1_ByteBinding;

const ajv = new Ajv({ allErrors: true, strict: true });
ajv.addFormat("publication-base64", canonicalBase64);
ajv.addFormat("module-calendar-date", moduleCalendarDate);
ajv.addFormat("native-nul-free-bytes", nativeNulFreeBytes);
for (const schema of [
  ...controlSchemas,
  ...activitySchemas,
  verificationDependencies,
])
  ajv.addSchema(schema);

export function evaluationValidator<T>(name: string): ValidateFunction<T> {
  const schema = ajv.getSchema<T>(
    `urn:academic-os:module-verification:1#/definitions/${name}`,
  );
  if (!schema) throw new Error(`Missing verification schema ${name}.`);
  return schema;
}

const validBinding = evaluationValidator<Binding>("ByteBinding");

export function readBinding(value: unknown): Binding {
  if (!validBinding(value)) malformed("Invalid byte binding.");
  return value;
}

export function malformed(message: string): never {
  throw new Error(message);
}

export function binding(bytes: Uint8Array): Binding {
  return { byteLength: bytes.byteLength, byteSha256: sha256(bytes) };
}

export function valueBinding(value: unknown): Binding {
  return binding(encodeCanonicalJson(value));
}

export function sameBinding(left: Binding, right: Binding): boolean {
  return (
    left.byteLength === right.byteLength && left.byteSha256 === right.byteSha256
  );
}

export function requireBinding(
  subject: string,
  expected: Binding,
  observed: Binding,
): void {
  if (!sameBinding(expected, observed))
    malformed(`${subject}: exact byte binding differs.`);
}

export function readJson(raw: Uint8Array, subject: string): unknown {
  const result = readStrictJson(raw, subject);
  if (result.kind !== "read")
    malformed(
      `${subject}: ${result.diagnostics.map((d) => d.message).join(" ")}`,
    );
  return result.value;
}
