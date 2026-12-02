import { isRecord } from "../conformance/value-shape.js";
import { moduleGenerationDirectory } from "./authority-paths.js";
import type { ModuleHead } from "./generated/module-head-1.js";
import type { Contract9ModuleHead } from "./generated/module-head-2.js";
import {
  contract9HeadSchemaId,
  headSchemaId,
  schemaDiagnostics,
  validateContract9Head,
  validateHead,
} from "./schema-registry.js";
import { readStrictJson } from "./strict-json.js";
import {
  type ControlDiagnostic,
  type ControlObservation,
  diagnostic,
} from "./types.js";

export type CanonicalModuleHead = ModuleHead | Contract9ModuleHead;

type ModuleHeadRead =
  | { kind: "read"; value: CanonicalModuleHead }
  | { kind: "invalid"; diagnostics: readonly ControlDiagnostic[] };

export function readModuleHead(file: ControlObservation): ModuleHeadRead {
  if (file.kind === "unreadable")
    return {
      kind: "invalid",
      diagnostics: [
        diagnostic(
          "unreadable-canonical-control",
          file.path,
          file.reason,
          "Restore a safe regular UTF-8 Module head at this exact path.",
        ),
      ],
    };
  const parsed = readStrictJson(file.bytes, file.path);
  if (parsed.kind === "invalid") return parsed;
  const value = parsed.value;
  const schema = isRecord(value) ? value.$schema : undefined;
  if (schema === contract9HeadSchemaId) {
    if (validateContract9Head(value))
      return checkGenerationPath(value, file.path);
    return {
      kind: "invalid",
      diagnostics: schemaDiagnostics(validateContract9Head, file.path),
    };
  }
  if (validateHead(value)) return checkGenerationPath(value, file.path);
  const diagnostics = schemaDiagnostics(validateHead, file.path);
  if (isRecord(value) && schema !== headSchemaId)
    diagnostics.unshift(
      diagnostic(
        "unsupported-control-schema",
        file.path,
        typeof schema === "string"
          ? `Unsupported referenced schema ${JSON.stringify(schema)}.`
          : "Module head schema must be a string.",
        "Use a supported Module head or install a reviewed compatible reader.",
      ),
    );
  return { kind: "invalid", diagnostics };
}

function checkGenerationPath(
  value: CanonicalModuleHead,
  headPath: string,
): ModuleHeadRead {
  const path = `${moduleGenerationDirectory}/${value.generation.id}/generation.json`;
  if (value.generation.file === path) return { kind: "read", value };
  return {
    kind: "invalid",
    diagnostics: [
      diagnostic(
        "invalid-generation-path",
        headPath,
        "Head generation path must select its exact immutable generation.json.",
        `Use ${path}.`,
        "/generation/file",
      ),
    ],
  };
}
