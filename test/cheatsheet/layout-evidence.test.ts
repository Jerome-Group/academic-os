import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";
import {
  assertDenseColumnFill,
  inspectPdfBoundaries,
} from "../../src/cheatsheet/pdf-inspection.js";
import { verifyPortableCheatsheetRelease } from "../../src/cheatsheet/portable-release.js";
import { assertCheatsheetParagraphStructure } from "../../src/cheatsheet/structure.js";
import { findCheatsheetExecutable } from "../../src/cheatsheet/toolchain.js";
import { sha256Bytes } from "../../src/checksum.js";

import { cheatsheetToolchainSkip } from "../support/cheatsheet-toolchain.js";

const run = promisify(execFile);
const toolchainSkip = await cheatsheetToolchainSkip();

const constraints = {
  paper: "A4",
  pages: { exact: 1 },
  color: "monochrome",
  columns: 1,
  bodyPt: { preferred: 10, floor: 9 },
} as const;
const source = String.raw`\documentclass[a4paper]{article}
\usepackage{lmodern,eso-pic}
\pagestyle{empty}
\begin{document}
\fontsize{10}{12}\selectfont
Visible synthetic mathematics: $x^2\ge0$ for every real $x$.
\end{document}
`;

it("identifies the nested noindent paragraph cause before proposing smaller type", () => {
  const unsafe = String.raw`\newcommand{\KeepBlock}[1]{\par\noindent#1\par}
\KeepBlock{\label{one}\KeepBlock{A statement.}}`;
  assert.throws(
    () => assertCheatsheetParagraphStructure(unsafe),
    /empty paragraph before fitting/u,
  );
  assert.doesNotThrow(() =>
    assertCheatsheetParagraphStructure(
      unsafe.replace("\\par\\noindent", "\\par"),
    ),
  );
});

it("checks full XML for off-page text and declared furniture clearances", () => {
  const xml = (top: number, left = 30, width = 90) =>
    `<pdf2xml><page width="1785" height="2526"><text top="${top}" left="${left}" width="${width}" height="30">Synthetic</text></page></pdf2xml>`;
  assert.throws(() => inspectPdfBoundaries(xml(2540)), /Off-page/u);
  assert.throws(() => inspectPdfBoundaries(xml(20, -40)), /Off-page/u);
  const layout = {
    marginsMm: { left: 5, right: 5, top: 10, bottom: 10 },
    headerBottomMm: 8,
    footerTopMm: 289,
  };
  assert.throws(
    () => inspectPdfBoundaries(xml(60), layout),
    /header\/footer clearance/u,
  );
  assert.throws(
    () => inspectPdfBoundaries(xml(90, 0), layout),
    /body text crosses/u,
  );
  assert.equal(
    inspectPdfBoundaries(xml(120, 60), layout).furnitureChecked,
    true,
  );
  assert.equal(inspectPdfBoundaries(xml(120)).furnitureChecked, false);
});

it("requires each dense column to reach both body edges independently of the guides", () => {
  const word = (x: number, y: number) =>
    `<word xMin="${x}" yMin="${y}" xMax="${x + 9}" yMax="${y + 3}">Test</word>`;
  const sheet = (top: number, bottom: number) =>
    `<page width="595.276000" height="841.890000">${[5, 152, 299, 446]
      .map((x, index) =>
        [
          word(x, 8),
          word(x, index === 2 ? top : 15),
          word(x, index === 2 ? bottom : 824),
          word(x, 833),
        ].join(""),
      )
      .join("")}</page>`;
  assert.equal(assertDenseColumnFill(sheet(15, 824), 1), 4);
  assert.throws(
    () => assertDenseColumnFill(sheet(22, 824), 1),
    /column 3 leaves a top gap/u,
  );
  assert.throws(
    () => assertDenseColumnFill(sheet(15, 817), 1),
    /column 3 leaves a bottom gap/u,
  );
});

it("honors an explicitly incomplete toolchain instead of silently finding host tools", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-tool-discovery-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const sentinel = join(root, "pdfinfo");
  await writeFile(sentinel, "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  assert.equal(findCheatsheetExecutable("pdfinfo", { PATH: root }), sentinel);
  assert.equal(
    findCheatsheetExecutable("pdfinfo", {
      PATH: root,
      ACADEMIC_OS_TOOL_PATH: join(root, "missing-toolchain"),
    }),
    undefined,
  );
});

it("retains the selected build's AUX, XML, logs and renders exclusively", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-build-retention-"));
  try {
    await writeFile(join(root, "sheet.tex"), source);
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "sheet.tex",
      ],
      { cwd: root },
    );
    const input = {
      requireCanonicalTemplate: false,
      source,
      releasedPdf: await readFile(join(root, "sheet.pdf")),
      filename: "sheet.tex",
      constraints,
      evidenceDestination: join(root, "evidence"),
    };
    const result = await verifyPortableCheatsheetRelease(input);
    const build = result.buildEvidence;
    assert.ok(build);
    for (const [artifact, name] of [
      [build.source, "source.tex"],
      [build.pdf, "built.pdf"],
      [build.releasedPdf, "released.pdf"],
      [build.aux, "build.aux"],
      [build.log, "build.log"],
      [build.pdfInfo, "pdfinfo.txt"],
      [build.fontXml, "fonts.xml"],
      [build.fullXml, "full.xml"],
      [build.renders[0], "built-page-1.png"],
      [build.releasedRenders[0], "released-page-1.png"],
    ] as const) {
      assert.equal(artifact?.path, name);
      const bytes = await readFile(join(input.evidenceDestination, name));
      assert.ok(bytes.length > 0, name);
      assert.equal(sha256Bytes(bytes), artifact.sha256, name);
    }
    assert.equal(build.source.sha256, result.texSha256);
    assert.equal(build.releasedPdf.sha256, result.pdfSha256);
    assert.ok(
      result.evidence.includes(`rebuilt PDF bytes ${build.pdf.sha256}`),
    );
    assert.deepEqual(
      build.renders.map(({ page }) => page),
      [1],
    );
    assert.deepEqual(
      build.releasedRenders.map(({ page }) => page),
      [1],
    );
    assert.equal(build.renders[0]?.sha256, build.releasedRenders[0]?.sha256);
    assert.match(
      await readFile(
        join(input.evidenceDestination, build.fullXml.path),
        "utf8",
      ),
      /<text\b/u,
    );
    assert.deepEqual(
      JSON.parse(
        await readFile(
          join(input.evidenceDestination, "build-identity.json"),
          "utf8",
        ),
      ),
      build,
    );
    const before = await readFile(
      join(input.evidenceDestination, "verification.json"),
    );
    await assert.rejects(verifyPortableCheatsheetRelease(input), /EEXIST/u);
    assert.deepEqual(
      await readFile(join(input.evidenceDestination, "verification.json")),
      before,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses missing page renders and nonembedded release fonts after a real rebuild", {
  skip: toolchainSkip,
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-render-assurance-"));
  const originalPath = process.env.ACADEMIC_OS_TOOL_PATH;
  t.after(async () => {
    if (originalPath === undefined) delete process.env.ACADEMIC_OS_TOOL_PATH;
    else process.env.ACADEMIC_OS_TOOL_PATH = originalPath;
    await rm(root, { recursive: true, force: true });
  });
  await writeFile(join(root, "sheet.tex"), source);
  await run(
    "latexmk",
    [
      "-norc",
      "-pdf",
      "-interaction=nonstopmode",
      "-halt-on-error",
      "sheet.tex",
    ],
    { cwd: root },
  );
  const input = {
    requireCanonicalTemplate: false,
    source,
    releasedPdf: await readFile(join(root, "sheet.pdf")),
    filename: "sheet.tex",
    constraints,
  };
  process.env.ACADEMIC_OS_TOOL_PATH = [
    root,
    originalPath ?? process.env.PATH,
  ].join(delimiter);
  const rasterTool = join(root, "pdftoppm");
  await writeFile(rasterTool, "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  await assert.rejects(
    verifyPortableCheatsheetRelease(input),
    /Incomplete built render: expected pages 1 through 1/u,
  );
  await writeFile(
    rasterTool,
    `#!/bin/sh
if [ "$5" = built ]; then
  echo "injected render failure" >&2
  exit 42
fi
sleep 0.15
test -d "$PWD" && touch "$(dirname "$0")/finished"
`,
  );
  await assert.rejects(
    verifyPortableCheatsheetRelease(input),
    /injected render failure/u,
  );
  await readFile(join(root, "finished"));
  await rm(rasterTool);

  const actualPdffonts = findCheatsheetExecutable("pdffonts");
  assert.ok(actualPdffonts);
  await writeFile(
    join(root, "pdffonts"),
    `#!/bin/sh
case "$1" in
  */reference/released.pdf)
    printf '%s\\n' 'name type encoding emb sub uni object ID' '---------------------------------------' 'Helvetica Type1 WinAnsi no no no 1 0'
    ;;
  *) exec '${actualPdffonts.replaceAll("'", "'\\''")}' "$@" ;;
esac
`,
    { mode: 0o700 },
  );
  await assert.rejects(
    verifyPortableCheatsheetRelease(input),
    /released PDF has no font evidence or an unembedded font/u,
  );
});

it("rejects fully off-page text from the actual compiled PDF XML", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-offpage-"));
  try {
    const offpage = source.replace(
      "\\begin{document}",
      String.raw`\AddToShipoutPictureFG{\AtPageUpperLeft{\put(30,-900){\fontsize{10}{12}\selectfont Offpage sentinel}}}
\begin{document}`,
    );
    await writeFile(join(root, "sheet.tex"), offpage);
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "sheet.tex",
      ],
      { cwd: root },
    );
    await assert.rejects(
      verifyPortableCheatsheetRelease({
        requireCanonicalTemplate: false,
        source: offpage,
        releasedPdf: await readFile(join(root, "sheet.pdf")),
        filename: "sheet.tex",
        constraints,
      }),
      /Off-page PDF text/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("rejects a compiled unresolved reference for its actual destination warning", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(
    join(tmpdir(), "cheatsheet-unresolved-reference-"),
  );
  try {
    const changed = source.replace(
      "\\end{document}",
      "See \\ref{missing-result}.\\end{document}",
    );
    await writeFile(join(root, "sheet.tex"), changed);
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "sheet.tex",
      ],
      { cwd: root },
    );
    await assert.rejects(
      verifyPortableCheatsheetRelease({
        requireCanonicalTemplate: false,
        source: changed,
        releasedPdf: await readFile(join(root, "sheet.pdf")),
        filename: "sheet.tex",
        constraints,
      }),
      /unresolved references or PDF destinations/u,
    );
    await writeFile(join(root, "sheet.tex"), source);
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "sheet.tex",
      ],
      { cwd: root },
    );
    assert.equal(
      (
        await verifyPortableCheatsheetRelease({
          requireCanonicalTemplate: false,
          source,
          releasedPdf: await readFile(join(root, "sheet.pdf")),
          filename: "sheet.tex",
          constraints,
        })
      ).isolatedBuild,
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("rejects a missing hyperlink destination even when TeX hard-wraps its warning", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-missing-destination-"));
  try {
    const changed = source
      .replace("lmodern,eso-pic", "lmodern,eso-pic,hyperref")
      .replace(
        "\\end{document}",
        "\\hyperlink{missing-target}{broken destination}.\\end{document}",
      );
    await writeFile(join(root, "sheet.tex"), changed);
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "sheet.tex",
      ],
      { cwd: root },
    );
    assert.match(
      await readFile(join(root, "sheet.log"), "utf8"),
      /pdfTeX warning \(dest\):/u,
    );
    await assert.rejects(
      verifyPortableCheatsheetRelease({
        requireCanonicalTemplate: false,
        source: changed,
        releasedPdf: await readFile(join(root, "sheet.pdf")),
        filename: "sheet.tex",
        constraints,
      }),
      /unresolved references or PDF destinations/u,
    );
    const restored = changed.replace(
      "\\hyperlink{missing-target}",
      "\\hypertarget{missing-target}{}\\hyperlink{missing-target}",
    );
    await writeFile(join(root, "sheet.tex"), restored);
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "sheet.tex",
      ],
      { cwd: root },
    );
    assert.equal(
      (
        await verifyPortableCheatsheetRelease({
          requireCanonicalTemplate: false,
          source: restored,
          releasedPdf: await readFile(join(root, "sheet.pdf")),
          filename: "sheet.tex",
          constraints,
        })
      ).isolatedBuild,
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
