import { createHash } from "node:crypto";
import { readStrictJson } from "./strict-json.js";

export function encodeCanonicalJson(value: unknown): Uint8Array {
  const bytes = Buffer.from(encode(value, new Set()), "utf8");
  if (bytes.byteLength > 8 * 1024 * 1024) return bytes;
  const checked = readStrictJson(bytes, "repository-evidence/1");
  if (checked.kind !== "read")
    throw new Error("Invalid repository JSON value.");
  return bytes;
}

function encode(value: unknown, parents: Set<object>): string {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || Object.is(value, -0))
      throw new Error("Repository numbers must be safe integers.");
    return String(value);
  }
  if (typeof value !== "object" || parents.has(value))
    throw new Error("Unsupported repository JSON value.");
  parents.add(value);
  try {
    if (Array.isArray(value))
      return `[${value.map((item) => encode(item, parents)).join(",")}]`;
    if (
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    )
      throw new Error("Repository JSON requires plain objects.");
    return `{${Object.entries(value)
      .sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
      .map(([key, item]) => `${JSON.stringify(key)}:${encode(item, parents)}`)
      .join(",")}}`;
  } finally {
    parents.delete(value);
  }
}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function digest(value: unknown): string {
  return sha256(encodeCanonicalJson(value));
}
