import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { it } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { verifyPortableCheatsheetRelease } from "../../src/cheatsheet/index.js";
import { assertCheatsheetExplanationCues } from "../../src/cheatsheet/structure.js";
import { cheatsheetToolchainSkip } from "../support/cheatsheet-toolchain.js";
import { recordBehaviorEvidence } from "../support/rule-evidence.js";

const run = promisify(execFile);
const toolchainSkip = await cheatsheetToolchainSkip();

const constraints = {
  paper: "A4" as const,
  pages: { exact: 1 },
  color: "monochrome" as const,
  columns: 1,
  bodyPt: { preferred: 10, floor: 9 },
};
const source = String.raw`\documentclass[a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\pagestyle{empty}
\begin{document}
\typeout{CHEATSHEET-BODY-PT=10}
{\fontsize{14}{16}\selectfont Heading}\par
\fontsize{10}{12}\selectfont Portable mathematical source: $a^2+b^2=c^2$.
\end{document}
`;

it("requires a cue in each structured explanation and keeps a numbered tag whole", () => {
  const body = String.raw`
\begin{document}
\TaggedStatement{term}{Def.}{2.28}{A definition.}
\Worked{Q1}{\HighlightTag{exercise}{Title}}{Prompt.}{Start with \KeyTerm{the boundary}.}
\Proof{Use \KeyTerm*{the image} to conclude.}
\QuestionPart{a}{Method}{Paper}{Setup}{\HighlightTag{exercise}{Change variables.}}
\end{document}
`;
  assert.doesNotThrow(() => assertCheatsheetExplanationCues(body));
  for (const [cue, ordinary] of [
    [String.raw`\KeyTerm{the boundary}`, "the boundary"],
    [String.raw`\KeyTerm*{the image}`, "the image"],
    [
      String.raw`\HighlightTag{exercise}{Change variables.}`,
      "Change variables.",
    ],
  ] as const) {
    assert.throws(
      () =>
        assertCheatsheetExplanationCues(
          body.replace(cue, `% ${cue}\n${ordinary}`),
        ),
      /needs a semantic color cue inside the explanation body/u,
    );
  }
  assert.throws(
    () =>
      assertCheatsheetExplanationCues(
        body.replace(
          String.raw`\TaggedStatement{term}{Def.}{2.28}`,
          String.raw`Def. \HighlightTag{term}{2.28}`,
        ),
      ),
    /including its type/u,
  );
  assert.throws(
    () =>
      assertCheatsheetExplanationCues(
        body.replace(
          String.raw`\KeyTerm*{the image}`,
          String.raw`\HighlightTag{term}{Pf.}`,
        ),
      ),
    /needs a semantic color cue inside the explanation body/u,
  );
});

it("ships a filled specimen that passes the explanation cue check", async () => {
  const specimen = await readFile(
    new URL(
      "../../../seed-templates/70%20Learning/templates/mathematics-cheatsheet.template.tex",
      import.meta.url,
    ),
    "utf8",
  );
  assert.doesNotThrow(() => assertCheatsheetExplanationCues(specimen));
});

it("checks rendered color on each page of a color release", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-rendered-color-"));
  try {
    const colorSource = source
      .replace("\\pagestyle", "\\usepackage{xcolor}\n\\pagestyle")
      .replace(
        "Portable mathematical source:",
        "\\textcolor{blue}{Portable mathematical source:}",
      );
    const twoPages = colorSource.replace(
      "\\end{document}",
      "\\newpage\n\\fontsize{10}{12}\\selectfont Portable second page.\n\\end{document}",
    );
    for (const [tex, colorOnBoth] of [
      [twoPages, false],
      [
        twoPages.replace(
          "Portable second page.",
          "\\textcolor{blue}{Portable second page.}",
        ),
        true,
      ],
    ] as const) {
      await writeFile(join(root, "sheet.tex"), tex);
      await run("latexmk", ["-norc", "-pdf", "-halt-on-error", "sheet.tex"], {
        cwd: root,
      });
      const action = verifyPortableCheatsheetRelease({
        requireCanonicalTemplate: false,
        source: tex,
        releasedPdf: await readFile(join(root, "sheet.pdf")),
        filename: "sheet.tex",
        constraints: { ...constraints, pages: { exact: 2 }, color: "color" },
      });
      if (colorOnBoth) {
        const result = await action;
        assert.ok(
          result.evidence.includes("visible color found on every page"),
        );
      } else {
        await assert.rejects(action, /PDF page 2 has no visible color/u);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses an absolute host input even while that dependency remains available", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-host-dependency-"));
  try {
    const dependency = join(root, "host.tex");
    await writeFile(dependency, "This text exists only on the author host.");
    const dependent = source.replace(
      "\\end{document}",
      `\\input{${dependency}}\n\\end{document}`,
    );
    await writeFile(join(root, "sheet.tex"), dependent);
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
        source: dependent,
        releasedPdf: await readFile(join(root, "sheet.pdf")),
        filename: "sheet.tex",
        constraints,
      }),
      /Portable release depends on an external input: .*[/\\]host\.tex/u,
    );
    assert.equal(
      await readFile(dependency, "utf8"),
      "This text exists only on the author host.",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("verifies a self-contained release without executing the user's latexmk configuration", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-user-configuration-"));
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
    await writeFile(
      join(root, ".latexmkrc"),
      'die "unexpected user rc fixture";\n',
    );
    const verifier = pathToFileURL(
      join(process.cwd(), "dist/src/cheatsheet/index.js"),
    ).href;
    const child = await run(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { readFile } from "node:fs/promises"; import { verifyPortableCheatsheetRelease } from ${JSON.stringify(verifier)}; console.log(JSON.stringify(await verifyPortableCheatsheetRelease({ requireCanonicalTemplate: false,source: await readFile("sheet.tex", "utf8"), releasedPdf: await readFile("sheet.pdf"), filename: "sheet.tex", constraints: ${JSON.stringify(constraints)}})));`,
      ],
      { cwd: root, env: { ...process.env, HOME: root } },
    );
    assert.equal(JSON.parse(child.stdout).isolatedBuild, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses a release that relies on the caller's TEXINPUTS search path", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-input-environment-"));
  try {
    const dependent = source.replace(
      "\\end{document}",
      "\\input{private-portable-input}\n\\end{document}",
    );
    const dependencyRoot = join(root, "caller-inputs");
    const dependency = join(dependencyRoot, "private-portable-input.tex");
    await mkdir(dependencyRoot);
    await writeFile(
      dependency,
      "Input found only through the caller's search path.",
    );
    const env = { ...process.env, TEXINPUTS: `${dependencyRoot}${delimiter}` };
    for (const [filename, tex] of [
      ["sheet.tex", dependent],
      ["sibling.tex", source],
    ] as const) {
      await writeFile(join(root, filename), tex);
      await run(
        "latexmk",
        [
          "-norc",
          "-pdf",
          "-interaction=nonstopmode",
          "-halt-on-error",
          filename,
        ],
        { cwd: root, env },
      );
    }
    const verifier = pathToFileURL(
      join(process.cwd(), "dist/src/cheatsheet/index.js"),
    ).href;
    await run(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
          import assert from "node:assert/strict";
          import { readFile } from "node:fs/promises";
          import { verifyPortableCheatsheetRelease } from ${JSON.stringify(verifier)};
          const verify = async (name) => verifyPortableCheatsheetRelease({
            requireCanonicalTemplate: false,
            source: await readFile(name + ".tex", "utf8"),
            releasedPdf: await readFile(name + ".pdf"),
            filename: name + ".tex",
            constraints: ${JSON.stringify(constraints)},
          });
          await assert.rejects(verify("sheet"), (error) => {
            assert.match(error.stdout ?? "", /File .*private-portable-input[^\\n]*not found/u);
            return true;
          });
          assert.equal((await verify("sibling")).isolatedBuild, true);
        `,
      ],
      { cwd: root, env },
    );
    assert.equal(
      await readFile(dependency, "utf8"),
      "Input found only through the caller's search path.",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("rebuilds a self-contained release and matches its extracted text and renders", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-release-fixture-"));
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
    const releasedPdf = await readFile(join(root, "sheet.pdf"));
    const result = await verifyPortableCheatsheetRelease({
      requireCanonicalTemplate: false,
      source,
      releasedPdf,
      filename: "sheet.tex",
      constraints,
    });
    assert.equal(result.pageCount, 1);
    assert.equal(result.textMatches, true);
    assert.equal(result.rendersMatch, true);
    assert.equal(result.fontsEmbedded, true);
    assert.ok(result.evidence.includes("all rebuilt PDF fonts embedded"));
    assert.ok(result.evidence.includes("all released PDF fonts embedded"));
    assert.ok(
      result.evidence.includes(
        "PDF dominant text size 10pt corroborates declared body size 10pt",
      ),
    );
    recordBehaviorEvidence("MF-CHEATSHEET-001", () => {
      assert.equal(result.isolatedBuild, true);
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("rejects hidden scaling before compilation", async () => {
  await assert.rejects(
    verifyPortableCheatsheetRelease({
      requireCanonicalTemplate: false,
      source: `${source}\n\\scalebox{.8}{hidden}`,
      releasedPdf: Buffer.from("unused"),
      filename: "sheet.tex",
      constraints,
    }),
    /hidden geometric scaling/u,
  );
});

for (const secondPage of [
  {
    name: "Letter",
    width: "612bp",
    height: "792bp",
    rotation: 0,
    valid: false,
  },
  {
    name: "landscape A4",
    width: "297mm",
    height: "210mm",
    rotation: 0,
    valid: false,
  },
  {
    name: "rotated A4",
    width: "210mm",
    height: "297mm",
    rotation: 90,
    valid: false,
  },
  {
    name: "portrait A4",
    width: "210mm",
    height: "297mm",
    rotation: 0,
    valid: true,
  },
]) {
  it(`checks a ${secondPage.name} second page in the actual PDF`, {
    skip: toolchainSkip,
  }, async () => {
    const root = await mkdtemp(join(tmpdir(), "portable-page-geometry-"));
    const twoPages = source.replace(
      "\\end{document}",
      `\\newpage
\\pdfpagewidth=${secondPage.width}
\\pdfpageheight=${secondPage.height}
\\pdfpageattr{/Rotate ${secondPage.rotation}}
Second page of the portable mathematical source: $x^2\\ge0$.
\\end{document}`,
    );
    try {
      await writeFile(join(root, "sheet.tex"), twoPages);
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
      const { stdout: geometry } = await run(
        "pdfinfo",
        ["-f", "1", "-l", "2", "-box", "sheet.pdf"],
        { cwd: root },
      );
      assert.match(geometry, /^Pages:\s+2$/mu);
      assert.match(
        geometry,
        /^Page\s+1 size:\s+595\.\d+ x 841\.\d+ pts \(A4\)$/mu,
      );
      assert.match(
        geometry,
        secondPage.name === "Letter"
          ? /^Page\s+2 size:\s+612 x 792 pts \(letter\)$/mu
          : secondPage.width === "210mm"
            ? /^Page\s+2 size:\s+595\.\d+ x 841\.\d+ pts \(A4\)$/mu
            : /^Page\s+2 size:\s+841\.\d+ x 595\.\d+ pts \(A4\)$/mu,
      );
      assert.match(
        geometry,
        new RegExp(`^Page\\s+2 rot:\\s+${secondPage.rotation}$`, "mu"),
      );
      const releasedPdf = await readFile(join(root, "sheet.pdf"));
      const verify = () =>
        verifyPortableCheatsheetRelease({
          requireCanonicalTemplate: false,
          source: twoPages,
          releasedPdf,
          filename: "sheet.tex",
          constraints: { ...constraints, pages: { exact: 2 } },
        });
      if (secondPage.valid) {
        const result = await verify();
        assert.equal(result.pageCount, 2);
        assert.ok(result.evidence.includes("2 portrait A4 pages"));
      } else {
        await assert.rejects(verify, /page 2.*portrait A4/iu);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

it("preserves the released PDF reference when the release is named released.tex", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-release-reference-"));
  try {
    const oldSource = source.replace(
      "Portable mathematical source",
      "Obsolete mathematical source",
    );
    await writeFile(join(root, "old.tex"), oldSource);
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "old.tex",
      ],
      { cwd: root },
    );
    await assert.rejects(
      verifyPortableCheatsheetRelease({
        requireCanonicalTemplate: false,
        source,
        releasedPdf: await readFile(join(root, "old.pdf")),
        filename: "released.tex",
        constraints,
      }),
      /does not match/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("rejects a body-size marker that overstates the rendered body font", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-release-font-floor-"));
  try {
    const undersized = source.replace(
      "\\fontsize{10}{12}",
      "\\fontsize{2}{2.4}",
    );
    await writeFile(join(root, "sheet.tex"), undersized);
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
        source: undersized,
        releasedPdf: await readFile(join(root, "sheet.pdf")),
        filename: "sheet.tex",
        constraints,
      }),
      /does not match the PDF's dominant text size/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("ignores invisible text when enforcing the rendered body font floor", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-release-hidden-font-"));
  try {
    const lyingSource = source.replace(
      "{\\fontsize{14}{16}\\selectfont Heading}\\par\n\\fontsize{10}{12}\\selectfont Portable mathematical source: $a^2+b^2=c^2$.",
      "\\pdfliteral direct {3 Tr}{\\fontsize{10}{12}\\selectfont Invisible body repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated repeated.}\\pdfliteral direct {0 Tr}\\par\n{\\fontsize{2}{2.4}\\selectfont Visible mathematical source: $a^2+b^2=c^2$.}",
    );
    await writeFile(join(root, "sheet.tex"), lyingSource);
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
        source: lyingSource,
        releasedPdf: await readFile(join(root, "sheet.pdf")),
        filename: "sheet.tex",
        constraints,
      }),
      /does not match the PDF's dominant text size/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("rejects vertical overflow from an isolated build", {
  skip: toolchainSkip,
}, async () => {
  await assert.rejects(
    verifyPortableCheatsheetRelease({
      requireCanonicalTemplate: false,
      source: source.replace(
        "Portable mathematical source",
        "\\vbox to 1pt{\\vskip 20pt} Portable mathematical source",
      ),
      releasedPdf: Buffer.from("unused"),
      filename: "sheet.tex",
      constraints,
    }),
    /overfull box/u,
  );
});

it("refuses labels hidden in an inactive TeX conditional", {
  skip: toolchainSkip,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "portable-inactive-label-"));
  const inactive = source.replace(
    "\\end{document}",
    "\\iffalse\\label{Q1}\\fi\n\\end{document}",
  );
  try {
    await writeFile(join(root, "sheet.tex"), inactive);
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
        source: inactive,
        releasedPdf: await readFile(join(root, "sheet.pdf")),
        filename: "sheet.tex",
        constraints,
        requiredLabels: ["Q1"],
      }),
      /compiled auxiliary/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
