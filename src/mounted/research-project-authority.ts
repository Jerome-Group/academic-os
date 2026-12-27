import { sha256 } from "../checksum.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { readResearchProjectProfile } from "../conformance/validate-research-project-definition.js";
import { readStrictJson } from "../controls/strict-json.js";
import { OperationalError } from "../operational-error.js";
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
  const path = await findOrdinaryControlFile(
    projectRoot,
    relativePath,
    checkMaterialized,
  );
  if (path === undefined) return undefined;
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
