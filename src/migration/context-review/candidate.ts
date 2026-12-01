import { Ajv, type ValidateFunction } from "ajv";
import { readStrictJson } from "../../controls/strict-json.js";
import { readMigrationPacketBytes } from "../read-migration-packet.js";
import type { ModuleContextReview } from "./generated/module-context-review-1.js";
import type { ModuleContextTransitionPlan } from "./generated/module-context-transition-plan-1.js";
import { contextReviewSchemas } from "./generated/schemas.js";

const ajv = new Ajv({ strict: true });
ajv.addSchema(contextReviewSchemas);
const validate = ajv.compile<ModuleContextReview>({
  $ref: "urn:academic-os:module-context-review:1",
});
const validateTransitionPlan = ajv.compile<ModuleContextTransitionPlan>({
  $ref: "urn:academic-os:module-context-transition-plan:1",
});

export function readContextReviewCandidate(path: string) {
  return readContextDocument(path, parseContextReviewCandidate);
}

export function parseContextReviewCandidate(bytes: Uint8Array) {
  const read = parseContextDocument(bytes, validate);
  if (read.kind !== "read") return read;
  return { kind: "read" as const, candidate: read.value, bytes };
}

export function readContextTransitionPlan(path: string) {
  return readContextDocument(path, (bytes) =>
    parseContextDocument(bytes, validateTransitionPlan),
  );
}

async function readContextDocument<T>(
  path: string,
  parse: (bytes: Uint8Array) => T,
) {
  const bytes = await readMigrationPacketBytes(path).catch(() => undefined);
  return bytes === undefined ? { kind: "unreadable" as const } : parse(bytes);
}

function parseContextDocument<T>(
  bytes: Uint8Array,
  validator: ValidateFunction<T>,
) {
  const read = readStrictJson(bytes, "Context migration input");
  if (read.kind !== "read" || !validator(read.value))
    return { kind: "invalid" as const };
  return { kind: "read" as const, value: read.value, bytes };
}
