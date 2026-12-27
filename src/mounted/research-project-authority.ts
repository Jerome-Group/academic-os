import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { readResearchProjectProfile } from "../conformance/validate-research-project-definition.js";
import { readStrictJson } from "../controls/strict-json.js";
import { OperationalError } from "../operational-error.js";
import { ensureMaterialized } from "./ensure-materialized.js";
import { findOrdinaryControlFile } from "./read-optional-control.js";
import { readBytesNoFollow, readNoFollow } from "./read-safe-file.js";

export interface ResearchProjectAuthority {
  definitionSource: string;
  definitionSha256: string;
}

export async function readResearchProjectAuthority(
  projectRoot: string,
  checkMaterialized = false,
): Promise<ResearchProjectAuthority> {
  const adminPath = join(projectRoot, "00 Project Admin");
  const admin = await optionalMetadata(adminPath);
  if (admin !== undefined && !admin.isDirectory()) {
    throw new OperationalError(
      "operational-failure",
      "Research Project Admin must be an ordinary directory.",
    );
  }

  if (checkMaterialized && admin !== undefined)
    await ensureMaterialized(adminPath, "entry");
  const definitionSource = await readResearchProjectControl(
    projectRoot,
    researchProjectControlPaths.definition,
    checkMaterialized,
  );
  if (
    definitionSource === undefined ||
    readResearchProjectProfile(definitionSource) === undefined
  ) {
    throw new OperationalError(
      "operational-failure",
      "Canonical Research Definition must use the closed version-4 JSON shape.",
    );
  }
  return {
    definitionSource,
    definitionSha256: sha256(definitionSource),
  };
}

export async function readResearchProjectControl(
  projectRoot: string,
  relativePath: string,
  checkMaterialized = false,
): Promise<string | undefined> {
  const path = join(projectRoot, relativePath);
  const metadata = await optionalMetadata(path);
  if (metadata === undefined) return undefined;
  if (!metadata.isFile()) {
    throw new OperationalError(
      "operational-failure",
      `Research control must be an ordinary file: ${relativePath}.`,
    );
  }
  if (
    checkMaterialized &&
    (await findOrdinaryControlFile(projectRoot, relativePath, true)) ===
      undefined
  ) {
    throw new OperationalError(
      "operational-failure",
      `Research control must be contained in the project: ${relativePath}.`,
    );
  }
  if (!relativePath.endsWith(".json")) return readNoFollow(path);
  const bytes = await readBytesNoFollow(path);
  const parsed = readStrictJson(bytes, relativePath);
  if (parsed.kind === "invalid") {
    throw new OperationalError(
      "operational-failure",
      parsed.diagnostics.map(({ message }) => message).join(" "),
    );
  }
  return bytes.toString("utf8");
}

async function optionalMetadata(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  }
}
