import { readControlDocument } from "../conformance/control-document.js";
import { isRecord } from "../conformance/value-shape.js";

export * from "./numbered-record-identity.js";

export function readRecordHeader(body: string) {
  const frontmatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(
    body,
  );
  if (!frontmatter) return undefined;
  const parsed = readControlDocument(frontmatter[1] ?? "");
  if (!("value" in parsed) || !isRecord(parsed.value)) return undefined;
  return { fields: parsed.value, content: body.slice(frontmatter[0].length) };
}
