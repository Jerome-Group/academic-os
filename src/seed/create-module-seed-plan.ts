import { deriveContextualStructure } from "../conformance/contextual-structure.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import type { ModuleContract } from "../conformance/module-contract.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import {
  interpolateModuleCode,
  pinnedDocumentNames,
  pinnedDocumentPaths,
} from "../contract/pinned-documents.js";
import type { SeedOperation, SeedPlan } from "./types.js";

export function createModuleSeedPlan(input: {
  module: string;
  semester: string;
  profile: string;
  definition: string;
  contract: ModuleContract;
}): SeedPlan {
  const definition = validateDefinition(
    input.definition,
    input.module,
    input.semester,
  );
  const contextualStructure = deriveContextualStructure(input.definition);
  const workspaceFiles = new Map(
    Object.entries(input.contract.learningWorkspaceFiles).map(
      ([path, body]): [string, string] => [
        path,
        interpolateModuleCode(body, input.module),
      ],
    ),
  );
  const workspaceStructure = new Set(
    input.contract.learningWorkspace.map(([path]) => path),
  );
  const contentsByPath = new Map<string, string>([
    ["00 Module Admin/00 Module Profile.md", input.profile],
    ["00 Module Admin/20 Curation Register.jsonl", ""],
    [writtenControlPaths.definition, input.definition],
    [writtenControlPaths.taskRegister, '{"tasks":[]}\n'],
    [writtenControlPaths.sourceMap, '{"units":[]}\n'],
    [writtenControlPaths.textbookRegister, '{"extractions":[]}\n'],
    ...pinnedDocumentNames.map((name): [string, string] => [
      pinnedDocumentPaths[name],
      interpolateModuleCode(input.contract.pinnedDocuments[name], input.module),
    ]),
  ]);
  return {
    module: input.module,
    semester: input.semester,
    blockers: definition.findings
      .filter(({ status }) => status !== "pass")
      .map(({ evidence }) => evidence),
    operations: [
      ...structureOperations(input.contract.universalStructure, contentsByPath),
      ...structureOperations(input.contract.learningWorkspace, workspaceFiles),
      ...[...workspaceFiles]
        .filter(([path]) => !workspaceStructure.has(path))
        .map(([path, contents]) => ({ kind: "file" as const, path, contents })),
      ...contextualStructure.paths.map((path) => ({
        kind: "directory" as const,
        path,
      })),
    ],
  };
}

function structureOperations(
  structure: ReadonlyArray<readonly [string, "directory" | "file"]>,
  bodies: ReadonlyMap<string, string>,
): SeedOperation[] {
  return structure.map(([path, kind]) => ({
    kind,
    path,
    ...(kind === "file" ? { contents: bodies.get(path) ?? "" } : {}),
  }));
}
