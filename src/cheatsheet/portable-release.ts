import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { sha256Bytes } from "../checksum.js";
import {
  assertCanonicalCheatsheetTemplate,
  denseColumnEdgeToleranceMm,
  usesDenseFinals,
} from "./canonical-template.js";
import {
  assertDenseColumnFill,
  assertDenseColumnInteriors,
  denseInternalBandLimitMm,
  dominantBodyPointSize,
  fontMeasurementTolerance,
  fontMeasurementZoom,
  inspectPdfBoundaries,
} from "./pdf-inspection.js";
import { compilePortableSource } from "./portable-build.js";
import { joinWorkspaceJobs, retainCheatsheetBuild } from "./retained-build.js";
import {
  assertCheatsheetExplanationCues,
  assertCheatsheetParagraphStructure,
} from "./structure.js";
import {
  cheatsheetExecutablePath,
  requireCheatsheetExecutable,
} from "./toolchain.js";
import type {
  CheatsheetConstraints,
  CheatsheetReleaseVerification,
} from "./types.js";

const run = promisify(execFile);

async function command(
  executable: string,
  arguments_: string[],
  cwd: string,
): Promise<string> {
  const result = await run(
    requireCheatsheetExecutable(executable),
    arguments_,
    {
      env: { ...process.env, PATH: cheatsheetExecutablePath() },
      cwd,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  return result.stdout;
}

function pagesFrom(pdfinfo: string): number {
  const match = /^Pages:\s+(\d+)$/mu.exec(pdfinfo);
  if (match?.[1] === undefined) {
    throw new Error("pdfinfo did not report a page count.");
  }
  return Number(match[1]);
}

async function portraitA4Info({
  pdf,
  cwd,
  label,
}: {
  pdf: string;
  cwd: string;
  label: "Rebuilt PDF" | "Released PDF";
}): Promise<{ pdfinfo: string; pageCount: number }> {
  const pageCount = pagesFrom(await command("pdfinfo", [pdf], cwd));
  if (pageCount < 1) throw new Error(`${label} has no pages.`);
  const pdfinfo = await command(
    "pdfinfo",
    ["-f", "1", "-l", String(pageCount), "-box", pdf],
    cwd,
  );
  const sizes = [...pdfinfo.matchAll(/^Page\s+(\d+) size:\s+(.+)$/gmu)];
  const rotations = [...pdfinfo.matchAll(/^Page\s+(\d+) rot:\s+(-?\d+)$/gmu)];
  if (sizes.length !== pageCount || rotations.length !== pageCount)
    throw new Error(`${label} has incomplete per-page geometry evidence.`);
  for (let index = 0; index < pageCount; index += 1) {
    const page = String(index + 1);
    if (
      sizes[index]?.[1] !== page ||
      rotations[index]?.[1] !== page ||
      !/^595\.\d+ x 841\.\d+ pts \(A4\)$/u.test(sizes[index]?.[2] ?? "") ||
      Number(rotations[index]?.[2]) % 180 !== 0
    )
      throw new Error(`${label} page ${page} is not portrait A4.`);
  }
  return { pdfinfo, pageCount };
}

function assertPageLimit(
  pages: number,
  constraints: CheatsheetConstraints,
): void {
  if (
    constraints.pages.exact !== undefined &&
    pages !== constraints.pages.exact
  ) {
    throw new Error(
      `Release has ${pages} pages; expected exactly ${constraints.pages.exact}.`,
    );
  }
  if (
    constraints.pages.maximum !== undefined &&
    pages > constraints.pages.maximum
  ) {
    throw new Error(
      `Release has ${pages} pages; maximum is ${constraints.pages.maximum}.`,
    );
  }
}

function fontsAreEmbedded(pdffonts: string): boolean {
  const resources = pdffonts.trimEnd().split(/\r?\n/u).slice(2);
  return (
    resources.length > 0 &&
    resources.every((line) =>
      /\s+yes\s+(?:yes|no)\s+(?:yes|no)\s+\d+\s+\d+\s*$/u.test(line),
    )
  );
}

function numberedRenderPaths(
  names: string[],
  root: string,
  prefix: string,
  extension: "png" | "ppm",
  pageCount: number,
): string[] {
  const start = `${prefix}-`;
  const end = `.${extension}`;
  const numbered = names
    .filter((name) => name.startsWith(start) && name.endsWith(end))
    .map((name) => ({
      name,
      page: Number(/^\d+$/u.exec(name.slice(start.length, -end.length))?.[0]),
    }));
  numbered.sort((left, right) => left.page - right.page);
  if (
    numbered.length !== pageCount ||
    numbered.some(({ page }, index) => page !== index + 1)
  )
    throw new Error(
      `Incomplete ${prefix} render: expected pages 1 through ${pageCount}.`,
    );
  return numbered.map(({ name }) => join(root, name));
}

function readRenderedPages(paths: string[]) {
  return joinWorkspaceJobs(
    paths.map(async (path, index) => ({
      page: index + 1,
      path,
      sha256: sha256Bytes(await readFile(path)),
    })),
  );
}

async function verifyRenderedBody(
  root: string,
  pdf: string,
  pageCount: number,
  layout: CheatsheetConstraints["layout"],
  checkDenseInteriors: boolean,
): Promise<void> {
  await command("pdftoppm", ["-r", "90", pdf, "body-proof"], root);
  const paths = numberedRenderPaths(
    await readdir(root),
    root,
    "body-proof",
    "ppm",
    pageCount,
  );
  for (const [index, path] of paths.entries()) {
    const raster = await readFile(path);
    const header = /^P6\n(\d+) (\d+)\n255\n/u.exec(
      raster.subarray(0, 64).toString("ascii"),
    );
    const width = Number(header?.[1]);
    const height = Number(header?.[2]);
    const start = header?.[0].length ?? 0;
    if (
      !header ||
      width < 1 ||
      height < 1 ||
      raster.length !== start + width * height * 3
    ) {
      throw new Error(`Invalid body render for PDF page ${index + 1}.`);
    }
    if (checkDenseInteriors)
      assertDenseColumnInteriors(
        raster.subarray(start),
        width,
        height,
        index + 1,
      );
    const top = Math.round(((layout?.marginsMm.top ?? 0) * height) / 297);
    const bottom =
      height - Math.round(((layout?.marginsMm.bottom ?? 0) * height) / 297);
    const left = Math.round(((layout?.marginsMm.left ?? 0) * width) / 210);
    const right =
      width - Math.round(((layout?.marginsMm.right ?? 0) * width) / 210);
    let hasColor = false;
    for (let y = top; y < bottom && !hasColor; y++) {
      for (let x = left; x < right; x++) {
        const offset = start + (y * width + x) * 3;
        const r = raster[offset]!;
        const g = raster[offset + 1]!;
        const b = raster[offset + 2]!;
        if (Math.max(r, g, b) - Math.min(r, g, b) > 12) {
          hasColor = true;
          break;
        }
      }
    }
    if (!hasColor)
      throw new Error(
        `PDF page ${index + 1} has no visible color in its checked area.`,
      );
  }
}

export async function verifyPortableCheatsheetRelease(input: {
  source: string;
  releasedPdf: Uint8Array;
  filename: string;
  constraints: CheatsheetConstraints;
  requiredLabels?: string[];
  evidenceDestination?: string;
  requireCanonicalTemplate?: boolean;
}): Promise<CheatsheetReleaseVerification> {
  const template = assertCanonicalCheatsheetTemplate({
    source: input.source,
    constraints: input.constraints,
    required: input.requireCanonicalTemplate ?? true,
  });
  assertCheatsheetParagraphStructure(input.source);
  if (input.constraints.color === "color")
    assertCheatsheetExplanationCues(input.source);
  if (/\\(?:resizebox|scalebox)\b/u.test(input.source)) {
    throw new Error("Release source uses hidden geometric scaling.");
  }
  if (input.evidenceDestination !== undefined)
    await mkdir(input.evidenceDestination);
  const workspace = await mkdtemp(join(tmpdir(), "cheatsheet-portable-"));
  try {
    const buildRoot = join(workspace, "build");
    const referenceRoot = join(workspace, "reference");
    const renderRoot = join(workspace, "renders");
    const texName = basename(input.filename);
    if (!texName.endsWith(".tex")) {
      throw new Error("Release filename must end in .tex.");
    }
    const builtPdfName = texName.replace(/\.tex$/u, ".pdf");
    await joinWorkspaceJobs([
      mkdir(join(buildRoot, "aux"), { recursive: true }),
      mkdir(referenceRoot),
      mkdir(renderRoot),
    ]);
    const referencePdf = join(referenceRoot, "released.pdf");
    await joinWorkspaceJobs([
      writeFile(join(buildRoot, texName), input.source, "utf8"),
      writeFile(referencePdf, input.releasedPdf),
    ]);
    const recordedInputs = await compilePortableSource(buildRoot, texName);
    const latexLog = await readFile(
      join(buildRoot, "aux", texName.replace(/\.tex$/u, ".log")),
      "utf8",
    );
    if ((input.requiredLabels?.length ?? 0) > 0) {
      const auxiliary = await readFile(
        join(buildRoot, "aux", texName.replace(/\.tex$/u, ".aux")),
        "utf8",
      );
      const compiledLabels = new Set(
        [...auxiliary.matchAll(/\\newlabel\{([^{}]+)\}/gu)].map(
          (match) => match[1],
        ),
      );
      for (const label of input.requiredLabels ?? []) {
        if (!compiledLabels.has(label))
          throw new Error(
            `Included artifact label ${label} is absent from compiled auxiliary evidence.`,
          );
      }
    }
    if (/Overfull \\[hv]box|Missing character:/u.test(latexLog)) {
      throw new Error(
        "Isolated build reports an overfull box or missing glyph.",
      );
    }
    if (
      /undefined references|Reference .+ undefined|pdfTeX warning \(dest\):/u.test(
        latexLog.replace(/\s+/gu, " "),
      )
    )
      throw new Error(
        "Isolated build has unresolved references or PDF destinations.",
      );
    const declaredBodyPointSize =
      /^CHEATSHEET-BODY-PT=([0-9]+(?:\.[0-9]+)?)$/mu.exec(latexLog)?.[1];
    if (input.constraints.mode !== undefined) {
      const declarations = [
        ["LAYOUT", input.constraints.mode],
        ["COLUMNS", String(input.constraints.columns)],
      ];
      for (const [field, expected] of declarations) {
        const values = [
          ...latexLog.matchAll(new RegExp(`^CHEATSHEET-${field}=(.+)$`, "gmu")),
        ].map((match) => match[1]);
        if (values.length === 0 || values.some((value) => value !== expected))
          throw new Error(
            `Isolated build must report CHEATSHEET-${field}=${expected}.`,
          );
      }
      const nativeSize = Number(declaredBodyPointSize);
      if (
        !Number.isFinite(nativeSize) ||
        nativeSize < input.constraints.bodyPt.floor ||
        nativeSize > input.constraints.bodyPt.preferred
      )
        throw new Error(
          "Isolated build must declare a native size within its layout constraints.",
        );
    }
    const builtPdf = join(buildRoot, builtPdfName);
    const fontXml = await command(
      "pdftohtml",
      [
        "-xml",
        "-i",
        "-q",
        "-zoom",
        String(fontMeasurementZoom),
        "-noroundcoord",
        "-stdout",
        builtPdf,
      ],
      buildRoot,
    );
    const bodyPointSize = dominantBodyPointSize(fontXml);
    const mathFontLines = [
      ...latexLog.matchAll(
        /^CHEATSHEET-(TEXT|SCRIPT|SCRIPTSCRIPT)FONT3=(.+)$/gmu,
      ),
    ];
    const mathSizes = mathFontLines
      .slice(-3)
      .map((match) =>
        Number(/ at ([0-9.]+)pt$/u.exec(match[2] ?? "")?.[1] ?? 10),
      );
    if (
      mathFontLines.length > 0 &&
      (mathSizes.length !== 3 ||
        Math.abs((mathSizes[0] ?? 0) - bodyPointSize) >
          fontMeasurementTolerance ||
        (mathSizes[1] ?? 0) > (mathSizes[0] ?? 0) ||
        (mathSizes[2] ?? 0) > (mathSizes[1] ?? 0) ||
        mathSizes.some((size) => !Number.isFinite(size) || size <= 0))
    )
      throw new Error(
        "Reported native mathematics extension fonts do not match body/script sizing.",
      );

    const fullXml = await command(
      "pdftohtml",
      [
        "-xml",
        "-hidden",
        "-i",
        "-q",
        "-zoom",
        String(fontMeasurementZoom),
        "-noroundcoord",
        "-stdout",
        builtPdf,
      ],
      buildRoot,
    );
    const boundaries = inspectPdfBoundaries(fullXml, input.constraints.layout);
    if (
      declaredBodyPointSize !== undefined &&
      Math.abs(bodyPointSize - Number(declaredBodyPointSize)) >
        fontMeasurementTolerance
    ) {
      throw new Error(
        `Declared body size ${declaredBodyPointSize}pt does not match the PDF's dominant text size ${bodyPointSize}pt.`,
      );
    }
    if (
      bodyPointSize + fontMeasurementTolerance <
      input.constraints.bodyPt.floor
    ) {
      throw new Error(
        `Release body size ${bodyPointSize}pt is below the ${input.constraints.bodyPt.floor}pt floor.`,
      );
    }
    const { pdfinfo, pageCount } = await portraitA4Info({
      pdf: builtPdf,
      cwd: buildRoot,
      label: "Rebuilt PDF",
    });
    assertPageLimit(pageCount, input.constraints);
    const filledColumns = usesDenseFinals(template, input.constraints.mode)
      ? assertDenseColumnFill(
          await command("pdftotext", ["-bbox", builtPdf, "-"], buildRoot),
          pageCount,
        )
      : undefined;
    const releasedGeometry = await portraitA4Info({
      pdf: referencePdf,
      cwd: referenceRoot,
      label: "Released PDF",
    });
    if (releasedGeometry.pageCount !== pageCount)
      throw new Error("Released PDF does not match the isolated source build.");
    const [builtFonts, releasedFonts] = await joinWorkspaceJobs([
      command("pdffonts", [builtPdf], buildRoot),
      command("pdffonts", [referencePdf], referenceRoot),
    ]);
    if (!fontsAreEmbedded(builtFonts))
      throw new Error(
        "The isolated PDF has no font evidence or an unembedded font.",
      );
    if (!fontsAreEmbedded(releasedFonts))
      throw new Error(
        "The released PDF has no font evidence or an unembedded font.",
      );
    const [builtText, releasedText] = await joinWorkspaceJobs([
      command("pdftotext", ["-layout", builtPdf, "-"], buildRoot),
      command("pdftotext", ["-layout", referencePdf, "-"], referenceRoot),
    ]);
    await joinWorkspaceJobs([
      command("pdftoppm", ["-png", "-r", "180", builtPdf, "built"], renderRoot),
      command(
        "pdftoppm",
        ["-png", "-r", "180", referencePdf, "released"],
        renderRoot,
      ),
    ]);
    const renderNames = await readdir(renderRoot);
    const builtPaths = numberedRenderPaths(
      renderNames,
      renderRoot,
      "built",
      "png",
      pageCount,
    );
    const releasedPaths = numberedRenderPaths(
      renderNames,
      renderRoot,
      "released",
      "png",
      releasedGeometry.pageCount,
    );
    const [builtRenders, releasedRenders] = await joinWorkspaceJobs([
      readRenderedPages(builtPaths),
      readRenderedPages(releasedPaths),
    ]);
    const textMatches = builtText === releasedText;
    const rendersMatch = builtRenders.every(
      ({ sha256 }, index) => sha256 === releasedRenders[index]?.sha256,
    );
    if (!textMatches || !rendersMatch) {
      throw new Error("Released PDF does not match the isolated source build.");
    }
    const checkDenseInteriors =
      filledColumns !== undefined && template.status === "canonical";
    if (input.constraints.color === "color") {
      await verifyRenderedBody(
        renderRoot,
        referencePdf,
        pageCount,
        input.constraints.layout,
        checkDenseInteriors,
      );
    }
    const builtPdfBytes = await readFile(builtPdf);
    const buildEvidence =
      input.evidenceDestination === undefined
        ? undefined
        : await retainCheatsheetBuild({
            destination: input.evidenceDestination,
            source: join(buildRoot, texName),
            pdf: builtPdf,
            releasedPdf: referencePdf,
            aux: join(buildRoot, "aux", texName.replace(/\.tex$/u, ".aux")),
            log: join(buildRoot, "aux", texName.replace(/\.tex$/u, ".log")),
            pdfInfo: pdfinfo,
            fontXml,
            fullXml,
            renders: builtRenders,
            releasedRenders,
          });
    const verification: CheatsheetReleaseVerification = {
      ...(buildEvidence === undefined ? {} : { buildEvidence }),
      texSha256: sha256Bytes(Buffer.from(input.source, "utf8")),
      pdfSha256: sha256Bytes(input.releasedPdf),
      pageCount,
      fontsEmbedded: true,
      textMatches,
      rendersMatch,
      isolatedBuild: true,
      evidence: [
        ...(filledColumns === undefined
          ? []
          : [
              `${filledColumns} dense columns fill both edges within ${denseColumnEdgeToleranceMm} mm`,
            ]),
        ...(checkDenseInteriors
          ? [
              `${filledColumns} dense column interiors checked at 90 dpi for blank bands over ${denseInternalBandLimitMm.toFixed(1)} mm`,
            ]
          : []),
        template.status === "canonical"
          ? `canonical template ${template.id} SHA-256 ${template.sha256}`
          : "Historical compatibility: canonical-template adoption is not established",
        `isolated ${texName} compiled`,
        `${recordedInputs} recorded inputs confined to the release workspace and installed TeX distribution`,
        `${pageCount} portrait A4 page${pageCount === 1 ? "" : "s"}`,
        "all rebuilt PDF fonts embedded",
        "all released PDF fonts embedded",
        mathFontLines.length === 0
          ? "Native mathematics extension-font diagnostics absent; requires font/visual inspection"
          : mathFontLines.map((match) => match[0]).join("; "),
        `${boundaries.textBoxes} full XML text boxes checked against page bounds; header/footer geometry ${boundaries.furnitureChecked ? "checked" : "not declared, requires visual review"}`,
        `${input.requiredLabels?.length ?? 0} declared included labels checked against compiled auxiliary evidence`,
        declaredBodyPointSize === undefined
          ? `PDF dominant text size ${bodyPointSize}pt (measurement tolerance ${fontMeasurementTolerance}pt)`
          : `PDF dominant text size ${bodyPointSize}pt corroborates declared body size ${declaredBodyPointSize}pt`,
        "extracted text and 180 dpi renders match released PDF",
        ...(input.constraints.color === "color"
          ? [
              `visible color found on every page${input.constraints.layout ? " within declared body margins" : ""}`,
            ]
          : []),
        `rebuilt PDF bytes ${sha256Bytes(builtPdfBytes)}`,
      ],
    };
    if (input.evidenceDestination !== undefined)
      await writeFile(
        join(input.evidenceDestination, "verification.json"),
        `${JSON.stringify(verification, null, 2)}\n`,
        { flag: "wx" },
      );
    return verification;
  } catch (error) {
    if (input.evidenceDestination !== undefined)
      await writeFile(
        join(input.evidenceDestination, "failure.json"),
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
        }),
        { flag: "wx" },
      );
    throw error;
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
