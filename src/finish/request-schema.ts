import { z } from "zod";
import { finishRequestSchema } from "./request.js";

const schemaOptions = { target: "draft-7", io: "input" } as const;

export function finishRequestJsonSchema(action?: string) {
  if (action === undefined)
    return z.toJSONSchema(finishRequestSchema, schemaOptions);

  const branch = finishRequestSchema.options.find((option) =>
    "shape" in option
      ? option.shape.action.safeParse(action).success
      : option.options.some(
          (stage) => stage.shape.action.safeParse(action).success,
        ),
  );
  if (!branch) return;
  const schema = z.toJSONSchema(branch, { ...schemaOptions, reused: "ref" });
  if (schema.properties?.action) schema.properties.action = { const: action };
  return schema;
}

type Field = string | number;
type Schema = z.core.JSONSchema.JSONSchema;

function collectPaths(
  schema: Schema | boolean,
  path: readonly Field[],
  paths: Set<string>,
) {
  if (typeof schema === "boolean") return;
  paths.add(JSON.stringify(path));
  for (const [key, property] of Object.entries(schema.properties ?? {}))
    collectPaths(property, [...path, key], paths);
  if (schema.items && !Array.isArray(schema.items))
    collectPaths(schema.items, [...path, 0], paths);
  for (const variant of [...(schema.anyOf ?? []), ...(schema.oneOf ?? [])])
    collectPaths(variant, path, paths);
}

let knownPaths: Set<string> | undefined;

function* issuePaths(
  issues: readonly z.core.$ZodIssue[],
  prefix: readonly PropertyKey[] = [],
): Generator<PropertyKey[]> {
  for (const issue of issues) {
    const path = [...prefix, ...issue.path];
    if (issue.code === "invalid_union") {
      const candidates = issue.errors.filter((branch) =>
        branch.every((entry) => entry.code !== "unrecognized_keys"),
      );
      if (candidates.length === 1 && candidates[0]?.length) {
        yield* issuePaths(candidates[0], path);
        continue;
      }
    }
    yield path;
  }
}

export function finishRequestErrorMessage(error: z.ZodError): string {
  if (!knownPaths) {
    knownPaths = new Set();
    collectPaths(
      z.toJSONSchema(finishRequestSchema, schemaOptions),
      [],
      knownPaths,
    );
  }
  const fields = new Set<string>();
  for (const path of issuePaths(error.issues)) {
    const known: Field[] = [];
    for (const part of path) {
      if (
        typeof part !== "string" &&
        (typeof part !== "number" || !Number.isSafeInteger(part) || part < 0)
      )
        break;
      const candidate = [...known, part].map((field) =>
        typeof field === "number" ? 0 : field,
      );
      if (!knownPaths.has(JSON.stringify(candidate))) break;
      known.push(part);
    }
    if (known.length)
      fields.add(
        known
          .map((field, index) =>
            typeof field === "number"
              ? `[${field}]`
              : `${index === 0 ? "" : "."}${field}`,
          )
          .join(""),
      );
    if (fields.size === 4) break;
  }
  const at = fields.size ? [...fields].join(", ") : "request root";
  return `Invalid Finish request at ${at}. Check the request shape for the selected action.`;
}
