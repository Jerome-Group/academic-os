import { isRecord } from "../conformance/value-shape.js";
import { readStrictJson } from "../controls/strict-json.js";
import {
  moduleVerificationCompileToolName,
  moduleVerificationRunToolName,
} from "../module-verification/tool-name.js";

export function parseTransportJson(bytes: Uint8Array): unknown {
  const source = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(bytes);
  const value: unknown = JSON.parse(source);
  const strictParameters =
    isRecord(value) &&
    value.method === "tools/call" &&
    isRecord(value.params) &&
    (value.params.name === moduleVerificationCompileToolName ||
      value.params.name === moduleVerificationRunToolName);
  const containers: (Set<string> | null)[] = [];
  let parameterStart: number | undefined;
  for (let offset = 0; offset < source.length; offset++) {
    const character = source[offset];
    if (character === "{") containers.push(new Set());
    else if (character === "[") containers.push(null);
    else if (character === "}" || character === "]") {
      containers.pop();
      if (containers.length === 1 && parameterStart !== undefined) {
        const raw = Buffer.from(source.slice(parameterStart, offset + 1));
        if (
          readStrictJson(raw, "verification-operation-parameters").kind !==
          "read"
        )
          throw new Error("Invalid strict verification parameters.");
        parameterStart = undefined;
      }
    } else if (character === '"') {
      const start = offset;
      while (++offset < source.length) {
        if (source[offset] === "\\") offset++;
        else if (source[offset] === '"') break;
      }
      let next = offset + 1;
      while (/\s/u.test(source[next] ?? "x")) next++;
      if (source[next] !== ":") continue;
      const key: unknown = JSON.parse(source.slice(start, offset + 1));
      if (typeof key !== "string") throw new Error("Invalid JSON object key.");
      const keys = containers.at(-1);
      if (!keys || keys.has(key)) throw new Error("Duplicate JSON object key.");
      keys.add(key);
      if (strictParameters && containers.length === 1 && key === "params")
        parameterStart = next + 1;
    }
  }
  return value;
}
