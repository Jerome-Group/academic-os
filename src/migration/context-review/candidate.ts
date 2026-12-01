import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { Ajv } from "ajv";
import { readStrictJson } from "../../controls/strict-json.js";
import type { ModuleContextReview } from "./generated/module-context-review-1.js";
import { contextReviewSchemas } from "./generated/schemas.js";

const maximumCandidateBytes = 8 * 1024 * 1024;
const ajv = new Ajv({ strict: true });
ajv.addSchema(contextReviewSchemas);
const validate = ajv.compile<ModuleContextReview>({
  $ref: "urn:academic-os:module-context-review:1",
});

export async function readContextReviewCandidate(path: string) {
  const bytes = await readCandidateBytes(path).catch(() => undefined);
  if (bytes === undefined) return { kind: "unreadable" as const };
  const read = readStrictJson(bytes, "Context review candidate");
  if (read.kind !== "read" || !validate(read.value))
    return { kind: "invalid" as const };
  return { kind: "read" as const, candidate: read.value, bytes };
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
