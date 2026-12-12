import { type ControlDiagnostic, diagnostic } from "./types.js";

const maximumControlBytes = 8 * 1024 * 1024;

export type JsonRead =
  | { readonly kind: "read"; readonly value: unknown }
  | {
      readonly kind: "invalid";
      readonly diagnostics: readonly ControlDiagnostic[];
    };

export function readStrictJson(
  bytes: Uint8Array,
  path: string,
  maximumBytes = maximumControlBytes,
): JsonRead {
  try {
    if (bytes.byteLength > maximumBytes)
      throw new Error(`JSON control exceeds ${maximumBytes} bytes.`);
    const source = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    return { kind: "read", value: parseJsonText(source, "safe-integers") };
  } catch (error) {
    return {
      kind: "invalid",
      diagnostics: [
        diagnostic(
          "invalid-json-bytes",
          path,
          error instanceof Error ? error.message : String(error),
          "Supply UTF-8 JSON with unique keys, Unicode scalar strings and safe integer literals; preserve the refused bytes for review.",
        ),
      ],
    };
  }
}

export function readModuleRecord(
  source: string,
): { problems: string[] } | { value: unknown } {
  try {
    if (new TextEncoder().encode(source).byteLength > maximumControlBytes)
      throw new Error(`JSON control exceeds ${maximumControlBytes} bytes.`);
    return { value: parseJsonText(source, "safe-integers") };
  } catch (error) {
    return {
      problems: [
        error instanceof Error
          ? `JSON parser reported: ${error.message}`
          : "Invalid JSON control.",
      ],
    };
  }
}

type Numbers = "safe-integers" | "finite";

export function parseJsonText(source: string, numbers: Numbers): unknown {
  if (!source.isWellFormed())
    throw new Error("JSON contains an unpaired Unicode surrogate.");
  new JsonLexicalCheck(source, numbers).check();
  return JSON.parse(source);
}

class JsonLexicalCheck {
  private offset = 0;
  constructor(
    private readonly source: string,
    private readonly numbers: Numbers,
  ) {}

  check(): void {
    this.value(0);
    this.space();
    if (this.offset !== this.source.length)
      this.fail("Unexpected trailing input");
  }

  private value(depth: number): void {
    if (depth > 128) this.fail("JSON nesting exceeds 128");
    this.space();
    const character = this.source[this.offset];
    if (character === '"') {
      this.string();
      return;
    }
    if (character === "{") {
      this.offset++;
      this.space();
      if (this.take("}")) return;
      const keys = new Set<string>();
      while (this.offset < this.source.length) {
        this.space();
        const key = this.string();
        if (keys.has(key))
          this.fail(`Duplicate object key ${JSON.stringify(key)}`);
        keys.add(key);
        this.space();
        this.require(":");
        this.value(depth + 1);
        this.space();
        if (this.take("}")) return;
        this.require(",");
      }
      this.fail("Unterminated JSON container");
    }
    if (character === "[") {
      this.offset++;
      this.space();
      if (this.take("]")) return;
      while (this.offset < this.source.length) {
        this.value(depth + 1);
        this.space();
        if (this.take("]")) return;
        this.require(",");
      }
      this.fail("Unterminated JSON container");
    }
    for (const literal of ["true", "false", "null"]) {
      if (this.source.startsWith(literal, this.offset)) {
        this.offset += literal.length;
        return;
      }
    }
    const token = this.source
      .slice(this.offset)
      .match(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/u)?.[0];
    if (token === undefined) this.fail("Expected a JSON value");
    const number = Number(token);
    if (this.numbers === "safe-integers") {
      if (
        !/^-?(?:0|[1-9][0-9]*)$/u.test(token) ||
        !Number.isSafeInteger(number) ||
        Object.is(number, -0)
      )
        this.fail(
          "Numbers must be safe integer literals, excluding negative zero",
        );
    } else if (
      !Number.isFinite(number) ||
      Object.is(number, -0) ||
      (Number.isInteger(number) && !Number.isSafeInteger(number))
    ) {
      this.fail(
        "JSON numbers must be finite, without unsafe integers or negative zero",
      );
    }
    this.offset += token.length;
  }

  private string(): string {
    const start = this.offset;
    this.require('"');
    let escaped = false;
    while (this.offset < this.source.length) {
      const character = this.source[this.offset++];
      if (!escaped && character === '"') {
        const value: unknown = JSON.parse(
          this.source.slice(start, this.offset),
        );
        if (typeof value !== "string") this.fail("Expected a string");
        for (const scalar of value) {
          const code = scalar.codePointAt(0);
          if (code !== undefined && code >= 0xd800 && code <= 0xdfff)
            this.fail("Unpaired Unicode surrogate");
        }
        return value;
      }
      escaped = !escaped && character === "\\";
    }
    return this.fail("Unterminated JSON string");
  }

  private space(): void {
    while (/[\t\n\r ]/u.test(this.source[this.offset] ?? "x")) this.offset++;
  }
  private take(character: string): boolean {
    if (this.source[this.offset] !== character) return false;
    this.offset++;
    return true;
  }
  private require(character: string): void {
    if (!this.take(character))
      this.fail(`Expected ${JSON.stringify(character)}`);
  }
  private fail(message: string): never {
    throw new Error(`${message} at character ${this.offset}.`);
  }
}
