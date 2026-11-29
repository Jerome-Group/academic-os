import { lstat, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import { sha256Bytes } from "../checksum.js";
import { readCheatsheetModuleText } from "./exact-text.js";
import { parseCheatsheetManifest } from "./manifest.js";
import { resolveModuleFile } from "./module-path.js";

function encode(value: unknown, ancestors: Set<object>): string {
  if (typeof value === "string") {
    for (const character of value) {
      const point = character.codePointAt(0);
      if (point !== undefined && point >= 0xd800 && point <= 0xdfff)
        throw new Error("Manifest JSON requires Unicode scalar strings.");
    }
    return JSON.stringify(value);
  }
  if (value === null || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "number") {
    if (
      !Number.isFinite(value) ||
      (Number.isInteger(value) && !Number.isSafeInteger(value)) ||
      Object.is(value, -0)
    )
      throw new Error(
        "Manifest JSON requires finite numbers without negative zero or unsafe integers.",
      );
    return JSON.stringify(value);
  }
  if (typeof value !== "object" || ancestors.has(value))
    throw new Error("Manifest JSON requires an acyclic JSON value.");
  if (ancestors.size >= 128)
    throw new Error("Manifest JSON exceeds nesting bound.");
  ancestors.add(value);
  try {
    if (Array.isArray(value))
      return `[${value.map((item) => encode(item, ancestors)).join(",")}]`;
    if (
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    )
      throw new Error("Manifest JSON requires plain objects.");
    return `{${Object.entries(value)
      .sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
      .map(
        ([key, item]) => `${encode(key, ancestors)}:${encode(item, ancestors)}`,
      )
      .join(",")}}`;
  } finally {
    ancestors.delete(value);
  }
}

export function encodeCheatsheetManifestJson(source: string): string {
  // YAML's unique-key validation also catches duplicate JSON members before JSON.parse can discard them.
  if (Buffer.byteLength(source) > 8 * 1024 * 1024)
    throw new Error("Manifest exceeds 8 MiB.");
  const value: unknown = parse(source);
  parseCheatsheetManifest(source);
  const result = `${encode(value, new Set())}\n`;
  if (Buffer.byteLength(result) > 8 * 1024 * 1024)
    throw new Error("Canonical manifest exceeds 8 MiB.");
  return result;
}

export async function readCheatsheetManifestDocument(input: {
  moduleRoot: string;
  manifestPath: string;
  requireJson?: boolean;
  conversionPreview?: boolean;
}) {
  const read = await readCheatsheetModuleText(
    input.moduleRoot,
    input.manifestPath,
  );
  if (read.bytes.length > 8 * 1024 * 1024)
    throw new Error("Manifest exceeds 8 MiB.");
  const manifest = parseCheatsheetManifest(read.text);
  const jsonPath = `${manifest.artifact.support}/manifest.json`;
  const yamlPath = `${manifest.artifact.support}/manifest.yaml`;
  const json = input.manifestPath === jsonPath;
  if (!json && input.manifestPath !== yamlPath)
    throw new Error(
      "Manifest path must be the exact artifact support manifest.json or historical manifest.yaml.",
    );
  const other = json ? "manifest.yaml" : "manifest.json";
  const actual = await resolveModuleFile(input.moduleRoot, input.manifestPath);
  const entries = await readdir(dirname(actual));
  const selectedName = json ? "manifest.json" : "manifest.yaml";
  if (
    !entries.includes(selectedName) ||
    entries.some(
      (name) =>
        ["manifest.json", "manifest.yaml"].includes(name.toLowerCase()) &&
        name !== selectedName &&
        name !== other,
    )
  )
    throw new Error("Manifest filename differs from the exact authority path.");
  try {
    await lstat(join(dirname(actual), other));
    throw new Error(
      "Competing active manifest.json and manifest.yaml; reconcile authority before reading or converting.",
    );
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
      throw error;
  }
  if (input.requireJson && !json)
    throw new Error(
      "Current cheatsheet releases require canonical manifest.json; use manifest-json to preview conversion. Historical YAML requires explicit compatibility.",
    );
  if (json) {
    const canonical = encodeCheatsheetManifestJson(read.text);
    try {
      JSON.parse(read.text);
    } catch {
      throw new Error("manifest.json must contain JSON, not YAML syntax.");
    }
    if (!input.conversionPreview && read.text !== canonical)
      throw new Error(
        "manifest.json bytes are not canonical; use manifest-json to preview deterministic encoding.",
      );
  }
  return {
    ...read,
    manifest,
    format: json ? ("json" as const) : ("yaml" as const),
    jsonPath,
  };
}

export async function planCheatsheetManifestJson(input: {
  moduleRoot: string;
  manifestPath: string;
}) {
  const read = await readCheatsheetManifestDocument({
    ...input,
    conversionPreview: true,
  });
  const canonical = encodeCheatsheetManifestJson(read.text);
  const fresh = await readCheatsheetManifestDocument({
    ...input,
    conversionPreview: true,
  });
  if (fresh.sha256 !== read.sha256)
    throw new Error("Manifest changed during conversion preview.");
  return {
    schemaVersion: 1,
    operation: "manifest-json",
    liveWrites: false,
    source: {
      path: input.manifestPath,
      sha256: read.sha256,
      format: read.format,
      bytesBase64: Buffer.from(read.bytes).toString("base64"),
    },
    candidate: {
      path: read.jsonPath,
      sha256: sha256Bytes(Buffer.from(canonical)),
      text: canonical,
    },
    replacement: {
      sourceSha256: read.sha256,
      destination: read.jsonPath,
      destinationState: read.format === "json" ? "same-authority" : "absent",
      preserveOriginalBytes: true,
    },
    scope:
      "Stage candidate outside the Module. Re-prove source digest, destination absence and mounted containment before any caller-managed mounted replacement; preserve frozen histories/packages unchanged.",
  };
}
