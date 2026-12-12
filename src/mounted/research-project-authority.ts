import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../checksum.js";
import {
  type ResearchProjectRecordFormat,
  researchProjectJsonControlPaths,
  researchProjectPaths,
} from "../conformance/research-project-control-paths.js";
import { readResearchProjectProfile } from "../conformance/validate-research-project-definition.js";
import { isRecord } from "../conformance/value-shape.js";
import { readStrictJson } from "../controls/strict-json.js";
import { OperationalError } from "../operational-error.js";

export interface ResearchProjectAuthority {
  kind: ResearchProjectRecordFormat;
  paths: ReturnType<typeof researchProjectPaths>;
  definitionSource: string | undefined;
  definitionSha256: string | undefined;
}

export async function researchProjectFormat(
  projectRoot: string,
): Promise<ResearchProjectRecordFormat> {
  const admin = await optionalMetadata(join(projectRoot, "00 Project Admin"));
  if (admin !== undefined && !admin.isDirectory()) {
    throw new OperationalError(
      "operational-failure",
      "Research Project Admin must be an ordinary directory.",
    );
  }
  const canonical = await optionalMetadata(
    join(projectRoot, researchProjectJsonControlPaths.definition),
  );
  return canonical === undefined ? "legacy-yaml" : "json";
}
export async function readResearchProjectAuthority(
  projectRoot: string,
): Promise<ResearchProjectAuthority> {
  const kind = await researchProjectFormat(projectRoot);
  const paths = researchProjectPaths(kind);
  const definitionSource = await readResearchProjectControl(
    projectRoot,
    paths.definition,
    kind,
  );
  if (kind === "json") {
    const parsed =
      definitionSource === undefined
        ? undefined
        : readStrictJson(Buffer.from(definitionSource), paths.definition);
    if (
      parsed?.kind !== "read" ||
      !isRecord(parsed.value) ||
      parsed.value.contract_version !== 4 ||
      readResearchProjectProfile(definitionSource) === undefined
    ) {
      throw new OperationalError(
        "operational-failure",
        "Canonical Research Definition must use the closed version-4 JSON shape; present JSON authority never falls back to YAML.",
      );
    }
  }
  return {
    kind,
    paths,
    definitionSource,
    definitionSha256:
      definitionSource === undefined ? undefined : sha256(definitionSource),
  };
}

export async function readResearchProjectControl(
  projectRoot: string,
  relativePath: string,
  format: ResearchProjectRecordFormat,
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
  if (format === "json" && relativePath.endsWith(".json")) {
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
