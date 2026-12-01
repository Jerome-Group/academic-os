import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { Ajv, type ValidateFunction } from "ajv";
import { readStrictJson } from "../../controls/strict-json.js";
import type { ModuleContextReview } from "./generated/module-context-review-1.js";
import type { ModuleContextTransitionPlan } from "./generated/module-context-transition-plan-1.js";
import { contextReviewSchemas } from "./generated/schemas.js";

const maximumCandidateBytes = 8 * 1024 * 1024;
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
  const bytes = await readCandidateBytes(path).catch(() => undefined);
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

async function readCandidateBytes(path: string) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const before = await file.stat({ bigint: true });
    if (!before.isFile() || before.size > maximumCandidateBytes)
      return undefined;
    const bytes = Buffer.alloc(Number(before.size) + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(
        bytes,
        length,
        bytes.length - length,
      );
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    const after = await file.stat({ bigint: true });
    if (
      BigInt(length) !== before.size ||
      after.size !== before.size ||
      after.mtimeNs !== before.mtimeNs ||
      after.ctimeNs !== before.ctimeNs
    )
      return undefined;
    return bytes.subarray(0, length);
  } finally {
    await file.close();
  }
}
