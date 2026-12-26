import { copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sha256Bytes } from "../checksum.js";
import { cheatsheetBuildEvidenceId } from "./measurements.js";
import type {
  CheatsheetArtifactEvidence,
  CheatsheetBuildEvidence,
} from "./types.js";

export async function joinWorkspaceJobs<T extends readonly unknown[] | []>(
  jobs: T,
) {
  try {
    return await Promise.all(jobs);
  } catch (error) {
    await Promise.allSettled(jobs);
    throw error;
  }
}

export async function retainCheatsheetBuild(input: {
  destination: string;
  source: string;
  pdf: string;
  releasedPdf: string;
  aux: string;
  log: string;
  pdfInfo: string;
  fontXml: string;
  fullXml: string;
  renders: CheatsheetBuildEvidence["renders"];
  releasedRenders: CheatsheetBuildEvidence["renders"];
}): Promise<CheatsheetBuildEvidence> {
  const copy = async (
    from: string,
    path: string,
    expectedSha256?: string,
  ): Promise<CheatsheetArtifactEvidence> => {
    const destination = join(input.destination, path);
    await copyFile(from, destination);
    const sha256 = sha256Bytes(await readFile(destination));
    if (expectedSha256 !== undefined && sha256 !== expectedSha256)
      throw new Error(
        `Retained render ${path} differs from its observed SHA-256.`,
      );
    return { path, sha256 };
  };
  const save = async (
    body: string,
    path: string,
  ): Promise<CheatsheetArtifactEvidence> => {
    await writeFile(join(input.destination, path), body, { flag: "wx" });
    return { path, sha256: sha256Bytes(Buffer.from(body, "utf8")) };
  };
  const copyRenders = (
    renders: CheatsheetBuildEvidence["renders"],
    prefix: string,
  ) =>
    joinWorkspaceJobs(
      renders.map(async ({ path, page, sha256 }) => ({
        ...(await copy(path, `${prefix}-page-${page}.png`, sha256)),
        page,
      })),
    );
  const artifacts = {
    source: await copy(input.source, "source.tex"),
    pdf: await copy(input.pdf, "built.pdf"),
    releasedPdf: await copy(input.releasedPdf, "released.pdf"),
    aux: await copy(input.aux, "build.aux"),
    log: await copy(input.log, "build.log"),
    pdfInfo: await save(input.pdfInfo, "pdfinfo.txt"),
    fontXml: await save(input.fontXml, "fonts.xml"),
    fullXml: await save(input.fullXml, "full.xml"),
    renders: await copyRenders(input.renders, "built"),
    releasedRenders: await copyRenders(input.releasedRenders, "released"),
  };
  const build = { id: cheatsheetBuildEvidenceId(artifacts), ...artifacts };
  await save(`${JSON.stringify(build, null, 2)}\n`, "build-identity.json");
  return build;
}
