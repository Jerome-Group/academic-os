import { z } from "zod";
import { finishRequestSchema } from "./request.js";

const schemaOptions = { target: "draft-7", io: "input" } as const;

export function finishRequestJsonSchema(
  action?: string,
  { inline = false } = {},
) {
  if (action === undefined) {
    const schema = z.toJSONSchema(finishRequestSchema, schemaOptions);
    return inline ? schema : shareRepeatedSchemas(schema);
  }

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
type SchemaNode = Schema | boolean;

function mapChildren(schema: Schema, visit: (child: Schema) => Schema): Schema {
  const map = (child: SchemaNode) =>
    typeof child === "boolean" ? child : visit(child);
  const { properties, items, anyOf, oneOf, ...keywords } = schema;
  return {
    ...keywords,
    ...(properties && {
      properties: Object.fromEntries(
        Object.entries(properties).map(([name, child]) => [name, map(child)]),
      ),
    }),
    ...(items !== undefined && {
      items: Array.isArray(items) ? items.map(map) : map(items),
    }),
    ...(anyOf && { anyOf: anyOf.map(visit) }),
    ...(oneOf && { oneOf: oneOf.map(visit) }),
  };
}

// Share complete schema nodes to keep draft-7 keyword constraints together.
function shareRepeatedSchemas(schema: Schema): Schema {
  if (schema.definitions) return schema;
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  const definitions: Record<string, Schema> = {};

  function count(child: Schema): Schema {
    const key = JSON.stringify(child);
    if (key.length >= 40 && !child.$ref && !child.$id)
      counts.set(key, (counts.get(key) ?? 0) + 1);
    mapChildren(child, count);
    return child;
  }

  function share(child: Schema): Schema {
    const key = JSON.stringify(child);
    if ((counts.get(key) ?? 0) < 2) return mapChildren(child, share);
    let name = names.get(key);
    if (!name) {
      name = `s${names.size}`;
      names.set(key, name);
      definitions[name] = mapChildren(child, share);
    }
    return { $ref: `#/definitions/${name}` };
  }

  count(schema);
  return { ...mapChildren(schema, share), definitions };
}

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
