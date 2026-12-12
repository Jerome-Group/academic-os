import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { readResearchProjectProfile } from "../conformance/validate-research-project-definition.js";
import { readStrictJson } from "../controls/strict-json.js";
import { OperationalError } from "../operational-error.js";

export interface ResearchProjectAuthority {
  definitionSource: string;
  definitionSha256: string;
}

export async function readResearchProjectAuthority(
  projectRoot: string,
): Promise<ResearchProjectAuthority> {
  const admin = await optionalMetadata(join(projectRoot, "00 Project Admin"));
  if (admin !== undefined && !admin.isDirectory()) {
    throw new OperationalError(
      "operational-failure",
      "Research Project Admin must be an ordinary directory.",
    );
  }

  const definitionSource = await readResearchProjectControl(
    projectRoot,
    researchProjectControlPaths.definition,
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
  const bytes = await readFile(path);
  if (relativePath.endsWith(".json")) {
    const parsed = readStrictJson(bytes, relativePath);
    if (parsed.kind === "invalid") {
      throw new OperationalError(
        "operational-failure",
        parsed.diagnostics.map(({ message }) => message).join(" "),
      );
    }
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
