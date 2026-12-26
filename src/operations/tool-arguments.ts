import { OperationalError } from "../operational-error.js";
import { isJsonObject } from "./json-object.js";
import type { OperationTool, OperationToolField } from "./types.js";

export interface ToolInputSchema {
  type: "object";
  properties: Record<
    string,
    {
      type: "string";
      description: string;
      minLength?: number;
      maxLength?: number;
    }
  >;
  required: string[];
  additionalProperties: false;
}

export function toolInputSchema(
  fields: readonly OperationToolField[],
): ToolInputSchema {
  return {
    type: "object",
    properties: Object.fromEntries(
      fields.map(({ name, description, maxLength }) => [
        name,
        {
          type: "string" as const,
          description,
          ...(maxLength !== undefined && { minLength: 1, maxLength }),
        },
      ]),
    ),
    required: fields
      .filter(({ required }) => required === true)
      .map(({ name }) => name),
    additionalProperties: false,
  };
}

export function readToolArguments(
  tool: OperationTool,
  arguments_: unknown,
): ReadonlyMap<string, string> {
  if (arguments_ !== undefined && !isJsonObject(arguments_)) {
    throw new OperationalError(
      "invalid-arguments",
      `${tool.name} takes an arguments object.`,
    );
  }
  const supplied = arguments_ ?? {};
  const declared = new Set(tool.fields.map(({ name }) => name));
  const undeclared = Object.keys(supplied).filter(
    (name) => !declared.has(name),
  );
  if (undeclared.length > 0) {
    throw new OperationalError(
      "invalid-arguments",
      `${tool.name} does not take ${undeclared.join(", ")}.`,
    );
  }
  const values = new Map<string, string>();
  for (const field of tool.fields) {
    const value = supplied[field.name];
    if (value === undefined) {
      if (field.required === true) {
        throw new OperationalError(
          "invalid-arguments",
          `${tool.name} requires ${field.name}.`,
        );
      }
      continue;
    }
    if (typeof value !== "string" || value === "") {
      throw new OperationalError(
        "invalid-arguments",
        `${tool.name} takes ${field.name} as a non-empty string.`,
      );
    }
    if (
      field.maxLength !== undefined &&
      exceedsLength(value, field.maxLength)
    ) {
      throw new OperationalError(
        "invalid-arguments",
        `${tool.name} takes ${field.name} as at most ${field.maxLength} characters.`,
      );
    }
    values.set(field.name, value);
  }
  return values;
}

function exceedsLength(value: string, maxLength: number): boolean {
  if (value.length <= maxLength) return false;
  if (value.length > 2 * maxLength) return true;
  // JSON Schema counts Unicode code points. JavaScript length counts UTF-16 code units.
  let length = 0;
  for (const _ of value) {
    length += 1;
    if (length > maxLength) return true;
  }
  return false;
}
