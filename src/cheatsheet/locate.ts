import { execFile } from "node:child_process";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { sha256Bytes } from "../checksum.js";
import { readCheatsheetManifestDocument } from "./manifest-json.js";
import { resolveModuleFile } from "./module-path.js";
import {
  cheatsheetExecutablePath,
  requireCheatsheetExecutable,
} from "./toolchain.js";
import type { CheatsheetConstraints } from "./types.js";

type Box = [left: number, top: number, right: number, bottom: number];
type Word = { text: string; box: Box };
type Line = {
  words: Word[];
  text: string;
  box: Box;
  column: number | null;
  passageLeft: number;
  passageRight: number;
};
type Page = {
  width: number;
  height: number;
  columns: Box[];
  lines: Line[];
};
type Match = {
  page: number;
  column: number | null;
  text: string;
  nearby: string;
  boxPt: Box;
};
const run = promisify(execFile);
const ptsPerMm = 72 / 25.4;
const cropDpi = 300;
const overviewMaxEdgePx = 720;
const matchLimit = 20;
// Poppler's page and glyph coordinates can be rounded independently of the nominal layout.
const geometryEpsilon = 0.005;

async function inspectPdf(
  tool: "pdftotext" | "pdftoppm" | "pdfinfo",
  args: string[],
  pdf: Buffer,
) {
  const task = run(requireCheatsheetExecutable(tool), args, {
    encoding: "buffer",
    env: { ...process.env, PATH: cheatsheetExecutablePath() },
    maxBuffer: 32 * 1024 * 1024,
    timeout: 15_000,
  });
  // Keep Poppler on the verified bytes even if the release path changes while inspecting it.
  task.child.stdin?.on("error", () => {});
  task.child.stdin?.end(pdf);
  try {
    return (await task).stdout;
  } catch (cause) {
    throw new Error(`${tool} could not inspect the verified PDF.`, { cause });
  }
}

function dimension(attributes: string, name: string) {
  return Number(
    new RegExp(`\\b${name}="(-?[0-9.]+)"`, "u").exec(attributes)?.[1],
  );
}

function decodeWord(text: string) {
  return text.replace(
    /&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|apos|quot);/giu,
    (entity, name: string) => {
      if (!name.startsWith("#"))
        return (
          (
            { amp: "&", lt: "<", gt: ">", apos: "'", quot: '"' } as Record<
              string,
              string
            >
          )[name] ?? entity
        );
      const code = name.startsWith("#x")
        ? Number.parseInt(name.slice(2), 16)
        : Number(name.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    },
  );
}

function bodyColumns(
  width: number,
  constraints: CheatsheetConstraints | undefined,
): Box[] {
  const layout = constraints?.layout;
  if (constraints === undefined || layout === undefined) return [];
  const left = layout.marginsMm.left * ptsPerMm;
  const stride =
    (width - left - layout.marginsMm.right * ptsPerMm) / constraints.columns;
  if (stride <= 0) return [];
  return Array.from({ length: constraints.columns }, (_, index) => [
    left + index * stride,
    layout.headerBottomMm * ptsPerMm,
    left + (index + 1) * stride,
    layout.footerTopMm * ptsPerMm,
  ]);
}

function enclosingBox(boxes: Box[]): Box {
  const result: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [left, top, right, bottom] of boxes) {
    result[0] = Math.min(result[0], left);
    result[1] = Math.min(result[1], top);
    result[2] = Math.max(result[2], right);
    result[3] = Math.max(result[3], bottom);
  }
  return result;
}

function inferColumns(width: number, height: number, lines: Word[][]): Box[] {
  const scale = Math.min(2, 2048 / width);
  const bins = Math.ceil(width * scale);
  const ink = new Int32Array(bins + 1);
  const starts = new Uint32Array(bins);
  const top = height * 0.02;
  const bottom = height * 0.98;
  for (const words of lines) {
    for (const {
      box: [left, y, right, end],
    } of words) {
      if (y < top || end > bottom || left < 0 || right > width) continue;
      const start = Math.floor(left * scale);
      const finish = Math.ceil(right * scale);
      if (start >= finish) continue;
      starts[start] = (starts[start] ?? 0) + 1;
      ink[start] = (ink[start] ?? 0) + 1;
      ink[finish] = (ink[finish] ?? 0) - 1;
    }
  }
  for (let i = 1; i < bins; i += 1) ink[i] = (ink[i] ?? 0) + (ink[i - 1] ?? 0);

  const minimumGutterEvidence = Math.max(3, Math.ceil(lines.length * 0.02));
  const shoulder = Math.ceil(6 * scale);
  const reach = Math.ceil(3 * scale);
  const tolerance = Math.ceil(0.04 * bins);
  for (const count of [4, 3, 2]) {
    const cuts = [0];
    for (let column = 1; column < count; column += 1) {
      const expected = Math.round((bins * column) / count);
      let edge: number | undefined;
      let evidence = minimumGutterEvidence - 1;
      for (let i = expected - tolerance; i <= expected + tolerance; i += 1) {
        const startsHere = starts[i] ?? 0;
        if (startsHere <= evidence) continue;
        for (let cut = i - 1; cut >= i - reach; cut -= 1) {
          if (
            ink[cut] === 0 &&
            (ink[cut - shoulder] ?? 0) >= minimumGutterEvidence &&
            (ink[cut + shoulder] ?? 0) >= minimumGutterEvidence
          ) {
            let start = cut;
            let end = cut + 1;
            while (ink[start - 1] === 0) start -= 1;
            while (ink[end] === 0) end += 1;
            edge = (start + end) / (2 * scale);
            evidence = startsHere;
            break;
          }
        }
      }
      if (edge === undefined) break;
      cuts.push(edge);
    }
    if (cuts.length === count) {
      return cuts.map(
        (left, index): Box => [left, top, cuts[index + 1] ?? width, bottom],
      );
    }
  }
  return [];
}

function readPage(
  attributes: string,
  body: string,
  rotation: number,
  constraints?: CheatsheetConstraints,
): Page {
  // Poppler reports unrotated page extents and displayed word coordinates.
  const sideways = rotation % 180 !== 0;
  const width = dimension(attributes, sideways ? "height" : "width");
  const height = dimension(attributes, sideways ? "width" : "height");
  if (!(width > 0 && height > 0))
    throw new Error("PDF lookup lacked page geometry.");
  const raw: Word[][] = [];
  for (const [, contents = ""] of body.matchAll(
    /<block\b[^>]*>([\s\S]*?)<\/block>/gu,
  )) {
    for (const [, line = ""] of contents.matchAll(
      /<line\b[^>]*>([\s\S]*?)<\/line>/gu,
    )) {
      const words: Word[] = [];
      for (const [, bounds = "", encoded = ""] of line.matchAll(
        /<word\b([^>]*)>([\s\S]*?)<\/word>/gu,
      )) {
        const box: Box = [
          dimension(bounds, "xMin"),
          dimension(bounds, "yMin"),
          dimension(bounds, "xMax"),
          dimension(bounds, "yMax"),
        ];
        if (!box.every(Number.isFinite))
          throw new Error("PDF lookup lacked word geometry.");
        words.push({ text: decodeWord(encoded).normalize("NFC"), box });
      }
      if (words.length > 0) raw.push(words);
    }
  }

  const columns = constraints?.layout
    ? bodyColumns(width, constraints)
    : inferColumns(width, height, raw);
  const lines: Line[] = [];
  for (const original of raw) {
    let words: Word[] = [];
    let column: number | null = null;
    let left = 0;
    const addLine = (right: number) => {
      lines.push({
        words,
        text: words.map((word) => word.text).join(" "),
        box: enclosingBox(words.map((word) => word.box)),
        column,
        passageLeft: left,
        passageRight: right,
      });
    };
    for (const word of original) {
      const { box } = word;
      const index = columns.findIndex(
        (boundary) =>
          box[0] >= boundary[0] - geometryEpsilon &&
          box[1] >= boundary[1] - geometryEpsilon &&
          box[2] <= boundary[2] + geometryEpsilon &&
          box[3] <= boundary[3] + geometryEpsilon,
      );
      const nextColumn = index < 0 ? null : index + 1;
      const previous = words.at(-1)?.box;
      if (previous) {
        const gap = box[0] - previous[2];
        const glyphHeight = Math.min(
          previous[3] - previous[1],
          box[3] - box[1],
        );
        if (
          nextColumn !== column ||
          (column === null && gap > 0.9 * glyphHeight)
        ) {
          const divider = (previous[2] + box[0]) / 2;
          addLine(divider);
          words = [];
          left = divider;
        }
      }
      column = nextColumn;
      words.push(word);
    }
    addLine(width);
  }
  return { width, height, columns, lines };
}

function passage(page: Page, anchor: Line) {
  const column =
    anchor.column === null ? undefined : page.columns[anchor.column - 1];
  const candidates = page.lines
    .filter(
      (line) =>
        line.column === anchor.column &&
        (column !== undefined ||
          (line.box[0] >= anchor.passageLeft &&
            line.box[2] <= anchor.passageRight &&
            line.box[0] < anchor.box[2] &&
            line.box[2] > anchor.box[0])),
    )
    .sort((a, b) => a.box[1] - b.box[1]);
  const index = candidates.indexOf(anchor);
  let start = index;
  let end = index + 1;
  let leftLimit = anchor.passageLeft;
  let rightLimit = anchor.passageRight;
  let content = anchor.box;
  for (const [direction, limit] of [
    [-1, 1],
    [1, column === undefined ? 5 : 10],
  ] as const) {
    let previous = anchor;
    let rows = 0;
    for (let step = 1; ; step += 1) {
      const line = candidates[index + direction * step];
      if (line === undefined) break;
      const [before, after] =
        direction < 0 ? [line, previous] : [previous, line];
      const gap = after.box[1] - before.box[3];
      const height = Math.max(
        before.box[3] - before.box[1],
        after.box[3] - after.box[1],
      );
      const gapLimit =
        column === undefined
          ? Math.min(18, height * 2)
          : Math.min(12, height * 1.25);
      if (gap > gapLimit) break;
      // A single printed equation can be many overlapping Poppler lines.
      if (column === undefined || gap >= -0.3 * height) rows += 1;
      if (rows > limit) break;
      const combined = enclosingBox([content, line.box]);
      const left = Math.max(line.passageLeft, leftLimit);
      const right = Math.min(line.passageRight, rightLimit);
      if (column === undefined && (combined[0] < left || combined[2] > right))
        break;
      content = combined;
      leftLimit = left;
      rightLimit = right;
      if (direction < 0) start -= 1;
      else end += 1;
      previous = line;
    }
  }
  const context = candidates.slice(start, end);
  const [left, top, right, bottom] = content;
  const above = candidates[start - 1]?.box[3] ?? 0;
  const below = candidates[end]?.box[1] ?? page.height;
  return {
    nearby: context.map((line) => line.text).join("\n"),
    crop: {
      width: page.width,
      height: page.height,
      box: [
        column?.[0] ?? Math.max(left - 2, leftLimit),
        Math.max(column?.[1] ?? 0, top - 2, Math.min(top, above)),
        column !== undefined && anchor.column === page.columns.length
          ? Math.min(page.width, right + 2)
          : (column?.[2] ?? Math.min(right + 2, rightLimit)),
        Math.min(
          column?.[3] ?? page.height,
          bottom + 2,
          Math.max(bottom, below),
        ),
      ] satisfies Box,
    },
  };
}

function findMatches(
  xml: string,
  rotations: Map<number, number>,
  query: string,
  constraints?: CheatsheetConstraints,
) {
  const literal = query.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const expression = new RegExp(
    `(?<![\\p{L}\\p{N}\\p{M}])${literal}(?![\\p{L}\\p{N}\\p{M}])`,
    "giu",
  );
  const matches: Match[] = [];
  let page = 0;
  let hasText = false;
  let matchCount = 0;
  let anchor: { geometry: Page; line: Line } | undefined;
  for (const [, attributes = "", body = ""] of xml.matchAll(
    /<page\b([^>]*)>([\s\S]*?)<\/page>/gu,
  )) {
    page += 1;
    const rotation = rotations.get(page);
    if (rotation === undefined || rotation % 90 !== 0)
      throw new Error("PDF lookup lacked page orientation.");
    const pageConstraints = rotation === 0 ? constraints : undefined;
    const geometry = readPage(attributes, body, rotation, pageConstraints);
    hasText ||= geometry.lines.length > 0;
    for (const line of geometry.lines) {
      for (const { 0: text, index } of line.text.matchAll(expression)) {
        matchCount += 1;
        if (matches.length === matchLimit) continue;
        let offset = 0;
        const hit: Box[] = [];
        for (const word of line.words) {
          if (offset < index + text.length && offset + word.text.length > index)
            hit.push(word.box);
          offset += word.text.length + 1;
        }
        if (matchCount === 1) anchor = { geometry, line };
        matches.push({
          page,
          column: pageConstraints?.layout === undefined ? null : line.column,
          text,
          nearby: line.text.slice(
            Math.max(0, index - 80),
            index + text.length + 80,
          ),
          boxPt: enclosingBox(hit),
        });
      }
    }
  }
  if (page === 0)
    throw new Error("PDF lookup lacked extractable page geometry.");
  const [first] = matches;
  const context =
    matchCount === 1 && first && anchor
      ? passage(anchor.geometry, anchor.line)
      : undefined;
  if (first && context) first.nearby = context.nearby;
  return { matches, matchCount, crop: context?.crop, hasText };
}

async function renderPagePng(pdf: Buffer, page: number, options: string[]) {
  const png = await inspectPdf(
    "pdftoppm",
    [
      "-f",
      String(page),
      "-l",
      String(page),
      ...options,
      "-png",
      "-singlefile",
      "-",
    ],
    pdf,
  );
  if (
    png.length < 24 ||
    png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
  )
    throw new Error("Poppler returned no PNG render.");
  return png;
}

async function writeCrop(
  destination: string,
  moduleRoot: string,
  pdf: Buffer,
  page: number,
  geometry: { box: Box; width: number; height: number },
  overviewMatch?: Box,
) {
  const directory = join(
    await realpath(dirname(destination)),
    basename(destination),
  );
  const moduleRelative = relative(await realpath(moduleRoot), directory);
  if (
    moduleRelative !== ".." &&
    !moduleRelative.startsWith(`..${sep}`) &&
    !isAbsolute(moduleRelative)
  )
    throw new Error("Use a new crop directory outside the Module.");
  const scale = cropDpi / 72;
  const [left, top, right, bottom] = geometry.box;
  const x = Math.max(0, Math.ceil(left * scale));
  const y = Math.max(0, Math.floor(top * scale));
  const w =
    Math.min(Math.ceil(geometry.width * scale), Math.floor(right * scale)) - x;
  const h =
    Math.min(Math.ceil(geometry.height * scale), Math.ceil(bottom * scale)) - y;
  if (w <= 0 || h <= 0) throw new Error("PDF lookup crop is outside the page.");
  const [png, overview] = await Promise.all([
    renderPagePng(pdf, page, [
      "-r",
      String(cropDpi),
      "-x",
      String(x),
      "-y",
      String(y),
      "-W",
      String(w),
      "-H",
      String(h),
    ]),
    overviewMatch === undefined
      ? undefined
      : renderPagePng(pdf, page, ["-scale-to", String(overviewMaxEdgePx)]),
  ]);
  await mkdir(directory, { mode: 0o700 });
  const path = join(directory, "match.png");
  await writeFile(path, png, { flag: "wx", mode: 0o600 });
  const crop = {
    path,
    sha256: sha256Bytes(png),
    dpi: cropDpi,
    boundsPx: { x, y, w, h },
  };
  if (overview === undefined || overviewMatch === undefined) return { crop };

  const overviewPath = join(directory, "page-overview.png");
  await writeFile(overviewPath, overview, { flag: "wx", mode: 0o600 });
  const widthPx = overview.readUInt32BE(16);
  const heightPx = overview.readUInt32BE(20);
  const [leftPt, topPt, rightPt, bottomPt] = overviewMatch;
  const scaleX = widthPx / geometry.width;
  const scaleY = heightPx / geometry.height;
  const matchBoxPx: Box = [
    Math.floor(leftPt * scaleX),
    Math.floor(topPt * scaleY),
    Math.ceil(rightPt * scaleX),
    Math.ceil(bottomPt * scaleY),
  ];
  return {
    crop,
    pageOverview: {
      path: overviewPath,
      sha256: sha256Bytes(overview),
      page,
      widthPx,
      heightPx,
      matchBoxPx,
    },
  };
}

export async function locateCheatsheet(input: {
  moduleRoot: string;
  manifestPath?: string;
  pdfPath?: string;
  pdfSha256?: string;
  query: string;
  cropDirectory?: string;
  cropContext?: "page";
}) {
  const {
    moduleRoot,
    manifestPath,
    pdfPath,
    pdfSha256,
    cropDirectory,
    cropContext,
  } = input;
  const query = input.query.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (!isAbsolute(moduleRoot) || !query || query.length > 200)
    throw new Error(
      "Use an absolute Module root and a query of 1–200 characters.",
    );
  if (cropContext === "page" && cropDirectory === undefined)
    throw new Error("--crop-context page requires --crop-directory.");
  if (cropDirectory !== undefined && !isAbsolute(cropDirectory))
    throw new Error("Use an absolute external scratch crop directory.");
  if (
    manifestPath !== undefined
      ? pdfPath !== undefined || pdfSha256 !== undefined
      : pdfPath === undefined || pdfSha256 === undefined
  )
    throw new Error("Supply --manifest or both --pdf and --pdf-sha256.");
  const document =
    manifestPath === undefined
      ? undefined
      : await readCheatsheetManifestDocument({ moduleRoot, manifestPath });
  const path = document?.manifest.artifact.releasePdf ?? pdfPath;
  const expected = document?.manifest.release.pdfSha256 ?? pdfSha256;
  if (
    path === undefined ||
    isAbsolute(path) ||
    !path.toLowerCase().endsWith(".pdf") ||
    expected === undefined ||
    !/^[0-9a-f]{64}$/u.test(expected)
  )
    throw new Error(
      "Use a Module-relative PDF path with an expected lowercase SHA-256.",
    );
  const pdf = await readFile(await resolveModuleFile(moduleRoot, path));
  if (sha256Bytes(pdf) !== expected)
    throw new Error("PDF bytes do not match the expected SHA-256.");
  const [xml, info] = await Promise.all([
    inspectPdf("pdftotext", ["-enc", "UTF-8", "-bbox-layout", "-", "-"], pdf),
    inspectPdf("pdfinfo", ["-f", "1", "-l", "2147483647", "-"], pdf),
  ]);
  const rotations = new Map<number, number>();
  for (const [, page, degrees] of info
    .toString("utf8")
    .matchAll(/^Page\s+(\d+) rot:\s+(-?\d+)$/gmu))
    rotations.set(Number(page), Number(degrees));
  const { matches, matchCount, crop, hasText } = findMatches(
    xml.toString("utf8"),
    rotations,
    query,
    document?.manifest.constraints,
  );
  const [first] = matches;
  return {
    schemaVersion: 1,
    status:
      matchCount > 1
        ? "ambiguous"
        : matchCount === 1
          ? "matched"
          : !hasText
            ? "no-extracted-text"
            : "no-text-match",
    pdf: { path, sha256: expected },
    ...(document === undefined ? {} : { manifestSha256: document.sha256 }),
    query,
    scope:
      "Extracted text can join columns or omit equations. Inspect the rendered passage for column boundaries, conditions and method.",
    columnBasis: matches.every(({ column }) => column === null)
      ? null
      : "declared-equal-width-body",
    matchCount,
    matches,
    ...(cropDirectory !== undefined &&
    matchCount === 1 &&
    first !== undefined &&
    crop !== undefined
      ? await writeCrop(
          cropDirectory,
          moduleRoot,
          pdf,
          first.page,
          crop,
          cropContext === "page" && document === undefined
            ? first.boxPt
            : undefined,
        )
      : {}),
  };
}
