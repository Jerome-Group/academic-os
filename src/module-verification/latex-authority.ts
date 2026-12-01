import { delimiter, isAbsolute, join } from "node:path";
import { isRecord } from "../conformance/value-shape.js";
import type { ToolRecipe } from "../controls/generated/module-verification-1.js";
import type { ObservedLatexExecutable } from "./observe-latex-command.js";
import {
  bytes,
  malformed,
  parseVerification,
  readJson,
  requireBinding,
  type Binding,
} from "./packets.js";

const toolNames = ["kpsewhich", "latexmk", "pdflatex", "perl"] as const;
type ToolName = (typeof toolNames)[number];

export function readLatexAuthority(
  recipe: Extract<ToolRecipe, { kind: "latex-portable/1" }>,
) {
  const manifest = readJson(bytes(recipe.distributionManifest.content));
  if (
    !isRecord(manifest) ||
    manifest.protocol !== "module-verification-latex-toolchain/1" ||
    !Array.isArray(manifest.directories) ||
    !manifest.directories.length ||
    !manifest.directories.every(
      (path: unknown): path is string =>
        typeof path === "string" &&
        isAbsolute(path) &&
        !path.includes(delimiter),
    ) ||
    !isRecord(manifest.tools) ||
    !Array.isArray(manifest.resources)
  )
    malformed("The fixed TeX authority has an invalid shape.");
  const tools = new Map<ToolName, ObservedLatexExecutable>();
  for (const name of toolNames) {
    const tool = manifest.tools[name];
    if (
      !isRecord(tool) ||
      typeof tool.invocationPath !== "string" ||
      typeof tool.resolvedPath !== "string" ||
      !isAbsolute(tool.resolvedPath) ||
      !manifest.directories.some(
        (directory) => join(directory, name) === tool.invocationPath,
      )
    )
      malformed(
        "The fixed TeX tool is missing or outside its executable path.",
      );
    tools.set(name, {
      invocationPath: tool.invocationPath,
      resolvedPath: tool.resolvedPath,
      binary: parseVerification<Binding>(tool.binary, "ByteBinding"),
    });
  }
  const pdf = tools.get("pdflatex");
  if (!pdf) malformed("The fixed PDF compiler is missing.");
  requireBinding("TeX engine release bytes", recipe.binary, pdf.binary);
  const resources = new Map<string, Binding>();
  for (const resource of manifest.resources as unknown[]) {
    if (
      !isRecord(resource) ||
      typeof resource.path !== "string" ||
      !isAbsolute(resource.path) ||
      resources.has(resource.path)
    )
      malformed(
        "The fixed TeX resource list contains an invalid or repeated path.",
      );
    resources.set(
      resource.path,
      parseVerification<Binding>(resource.binding, "ByteBinding"),
    );
  }
  return { toolPath: manifest.directories.join(delimiter), tools, resources };
}
