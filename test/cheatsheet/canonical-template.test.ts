import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";
import {
  assertCanonicalCheatsheetTemplate,
  canonicalTemplateIdentity,
  renderCanonicalCheatsheetTemplate,
} from "../../src/cheatsheet/canonical-template.js";
import { compilePortableSource } from "../../src/cheatsheet/portable-build.js";
import { verifyPortableCheatsheetRelease } from "../../src/cheatsheet/portable-release.js";
import {
  cheatsheetExecutablePath,
  cheatsheetExecutables,
  findCheatsheetExecutable,
  requireCheatsheetExecutable,
} from "../../src/cheatsheet/toolchain.js";
import type { CheatsheetConstraints } from "../../src/cheatsheet/types.js";
import { loadModuleContract } from "../../src/contract/load-module-contract.js";
import { svgPathFirstSegment, svgPaths } from "../support/cheatsheet-svg.js";

const run = promisify(execFile);
function constraints(mode: "dense" | "open-book"): CheatsheetConstraints {
  return {
    paper: "A4",
    mode,
    color: "color",
    pages: { maximum: 2 },
    columns: mode === "dense" ? 4 : 2,
    bodyPt: {
      preferred: mode === "dense" ? 4 : 8,
      floor: mode === "dense" ? 4 : 8,
    },
  };
}

it("ships a self-contained authoring template in an isolated copied skill", async () => {
  const root = await mkdtemp(join(tmpdir(), "canonical-skill-"));
  try {
    await cp(resolve("skills/cheatsheet"), join(root, "skill"), {
      recursive: true,
    });
    for (const mode of ["dense", "open-book"] as const) {
      const result = await run(
        process.execPath,
        [
          join(root, "skill/scripts/cheatsheet-tool.mjs"),
          "template",
          "--mode",
          mode,
        ],
        { cwd: root },
      );
      assert.equal(result.stdout, renderCanonicalCheatsheetTemplate(mode));
      assert.equal(
        assertCanonicalCheatsheetTemplate({
          source: result.stdout,
          constraints: constraints(mode),
          required: true,
        }).status,
        "canonical",
      );
      assert.equal(
        /\{\{(?:MODE|CONTENT|LOCK|LOGO|PREAMBLE)\}\}/u.test(result.stdout),
        false,
      );
      assert.equal(
        /\\input\{(?:.*templates|chatgpt-logo)/u.test(result.stdout),
        false,
      );
    }
    const schema = JSON.parse(
      (
        await run(process.execPath, [
          join(root, "skill/scripts/cheatsheet-tool.mjs"),
          "schema",
        ])
      ).stdout,
    );
    assert.deepEqual(
      schema.canonicalTemplate,
      JSON.parse(
        await readFile(join(root, "skill/assets/template-lock.json"), "utf8"),
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("rejects changed preamble, envelope, profile and body layout before compiling", async () => {
  const source = renderCanonicalCheatsheetTemplate("dense");
  const changes = [
    source.replace("DCEAFF", "FFFFFF"),
    source.replace(String.raw`\SheetFinalLegend\hfil`, String.raw`\hfil`),
    source.replace("204F7D", "FFFFFF"),
    source.replace(String.raw`\setlength{\columnseprule}{.12pt}`, ""),
    source.replace(
      "\\newcommand{\\SheetLayout}{dense}",
      "\\newcommand{\\SheetLayout}{open-book}",
    ),
    source.replace(
      "% ACADEMIC-OS-CONTENT-BEGIN",
      "% ACADEMIC-OS-CONTENT-BEGIN\n\\renewcommand{\\SheetColumns}{1}",
    ),
    source.replace(
      "% ACADEMIC-OS-CONTENT-BEGIN",
      "% ACADEMIC-OS-CONTENT-BEGIN\n\\fontsize{12}{14}\\selectfont",
    ),
    source.replace(
      "% ACADEMIC-OS-CONTENT-BEGIN",
      "% ACADEMIC-OS-CONTENT-BEGIN\n\\end{CheatSheet}",
    ),
    `${source}% trailing envelope drift\n`,
  ];
  for (const changed of changes) {
    await assert.rejects(
      verifyPortableCheatsheetRelease({
        source: changed,
        releasedPdf: new Uint8Array(),
        filename: "sheet.tex",
        constraints: constraints("dense"),
        requireCanonicalTemplate: true,
      }),
      /Canonical/u,
    );
  }
  assert.throws(
    () =>
      assertCanonicalCheatsheetTemplate({
        source,
        constraints: { ...constraints("dense"), columns: 3 },
        required: true,
      }),
    /fixed layout/u,
  );
  const ungrouped = source.replace(/^\\SourceBlock\{FND-A\}\{[^\n]+\}\n/mu, "");
  assert.throws(
    () =>
      assertCanonicalCheatsheetTemplate({
        source: ungrouped,
        constraints: constraints("dense"),
        required: true,
      }),
    /topics must begin inside a source section/u,
  );
  const metadataOnly = ungrouped.replace(
    "\\SheetSetup{title={Mathematics reference},credit={Layout specimen}}",
    String.raw`\SheetSetup{bottom-navigation={\SourceBlock{hidden}{Unprinted section}}}`,
  );
  assert.throws(
    () =>
      assertCanonicalCheatsheetTemplate({
        source: metadataOnly,
        constraints: constraints("dense"),
        required: true,
      }),
    /topics must begin inside a source section/u,
  );
});

it("keeps legacy verification explicit and requires the lock for new work", async () => {
  assert.equal(
    assertCanonicalCheatsheetTemplate({
      source: "historical source",
      constraints: constraints("dense"),
    }).status,
    "legacy",
  );
  await assert.rejects(
    verifyPortableCheatsheetRelease({
      source: "historical source",
      releasedPdf: new Uint8Array(),
      filename: "sheet.tex",
      constraints: constraints("dense"),
    }),
    /template required/u,
  );
  const locked = renderCanonicalCheatsheetTemplate("dense").replace(
    "DCEAFF",
    "FFFFFF",
  );
  assert.throws(
    () =>
      assertCanonicalCheatsheetTemplate({
        source: locked,
        constraints: constraints("dense"),
      }),
    /template bytes/u,
  );
  for (const { mode, id, lock } of [
    {
      mode: "open-book",
      id: "academic-os-cheatsheet/1",
      lock: "7b9ac3038a6e6cfcb91e20e493d11afb6e7411545f4871bafe52d1ee3799f05a",
    },
    {
      mode: "dense",
      id: "academic-os-cheatsheet/2",
      lock: "4549af4091826b8185baa37dcdc57e84703622ab2322d1846f7b35436856c854",
    },
  ] as const) {
    const prior = renderCanonicalCheatsheetTemplate(mode).replace(
      canonicalTemplateIdentity.sha256,
      lock,
    );
    assert.deepEqual(
      assertCanonicalCheatsheetTemplate({
        source: prior,
        constraints: constraints(mode),
      }),
      { status: "legacy", id, sha256: lock },
    );
    for (const input of [
      { source: prior, required: true },
      { source: prior.replace("DCEAFF", "FFFFFF"), required: false },
      { source: `${prior}\n`, required: false },
    ]) {
      assert.throws(
        () =>
          assertCanonicalCheatsheetTemplate({
            ...input,
            constraints: constraints(mode),
          }),
        /template bytes/u,
      );
    }
  }
});

it("rejects direct and indirect styling controls before any build output", async () => {
  const forbidden = [
    String.raw`\HighlightTag{term!0!red}{Changed palette}`,
    String.raw`\NamedResult{theorem!0!red}{Thm.}{1}{Name}{Statement}`,
    String.raw`\TaggedStatement{lemma!20!red}{Lemma}{1}{Statement}`,
    String.raw`\HighlightedStatement{theorem!0!red}{Thm.}{1}{Statement}`,
    String.raw`\PassageHighlight{method!20!red}{Changed palette}`,
    String.raw`\Proof{Nested \HighlightTag{term!0!red}{Changed palette}}`,
    String.raw`\HighlightTag{unknown}{Changed palette}`,
    String.raw`\SectionGroup{methods!1!red}`,
    String.raw`\SheetPageGuides{\thepage}{A}{B}{C}{D}{A}{B}{C}{D}`,
    String.raw`\[x=1\]`,
    String.raw`$$x=1$$`,
    String.raw`$\dfrac{1}{2}$`,
    String.raw`\begin{align*}x&=1\end{align*}`,
    String.raw`\begin{aligned}[t+10pt]x=1\end{aligned}`,
    String.raw`\begin{equation}[t]x=1\end{equation}`,
    String.raw`\colorlet{SheetNavigation}{red}`,
    String.raw`\parskip=10pt`,
    String.raw`\definecolor{SheetNavigation}{HTML}{FF0000}`,
    String.raw`\textcolor{red}{changed}`,
    String.raw`\pagecolor{red}`,
    String.raw`\lineskip=10pt`,
    String.raw`\small changed`,
    String.raw`\vspace{10pt}`,
    String.raw`\kern10pt`,
    String.raw`\everypar{changed}`,
    String.raw`\csname colorlet\endcsname{SheetNavigation}{red}`,
    String.raw`^^5ccolorlet{SheetNavigation}{red}`,
    String.raw`% ^^0a\colorlet{SheetNavigation}{red}`,
    String.raw`\begin{center}changed\end{center}`,
    String.raw`line\\[10pt]changed`,
    String.raw`line\\% inert comment
[10pt]changed`,
    String.raw`\aftergroup\small`,
  ];
  const root = await mkdtemp(join(tmpdir(), "canonical-before-write-"));
  try {
    for (const styling of forbidden) {
      const source = renderCanonicalCheatsheetTemplate("dense").replace(
        "% ACADEMIC-OS-CONTENT-END",
        () => `${styling}\n% ACADEMIC-OS-CONTENT-END`,
      );
      await assert.rejects(
        verifyPortableCheatsheetRelease({
          source,
          releasedPdf: new Uint8Array(),
          filename: "sheet.tex",
          constraints: constraints("dense"),
          evidenceDestination: join(root, "must-not-exist"),
        }),
        /Canonical/u,
      );
    }
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("compiles supported real mathematics in both locked profiles", {
  skip: !cheatsheetExecutables.every((name) => findCheatsheetExecutable(name)),
}, async () => {
  const cairo = requireCheatsheetExecutable("pdftocairo");
  const pdftotext = requireCheatsheetExecutable("pdftotext");
  const env = { ...process.env, PATH: cheatsheetExecutablePath() };
  const root = await mkdtemp(join(tmpdir(), "canonical-supported-math-"));
  try {
    for (const mode of ["dense", "open-book"] as const) {
      const folder = join(root, mode);
      await mkdir(join(folder, "aux"), { recursive: true });
      const mathematics = String.raw`\Topic{Synthetic mathematical notation}
\Proof{For $n\in\mathbb{N}$, use the \KeyTerm{telescoping step}:
\[\begin{aligned}[t]\sum_{k=1}^{n}\frac{1}{k(k+1)} &= \sum_{k=1}^{n}\left(\frac1k-\frac1{k+1}\right) \\ &= 1-\frac1{n+1}.\end{aligned}\]
The \Result{boundary terms} give the claimed identity.}
\Worked{S1}{A matrix check}{Compute the determinant of $\begin{pmatrix}1&2\\3&4\end{pmatrix}$.}{Use the \KeyTerm{diagonal products}: $\det A=1\cdot4-2\cdot3=-2$.}
% Styling commands in a comment are inert: \parskip=10pt
`;
      const issued = renderCanonicalCheatsheetTemplate(mode);
      const source =
        mode === "dense"
          ? issued
          : issued.replace(
              "% ACADEMIC-OS-CONTENT-END",
              `${mathematics}% ACADEMIC-OS-CONTENT-END`,
            );
      assert.equal(
        assertCanonicalCheatsheetTemplate({
          source,
          constraints: constraints(mode),
          required: true,
        }).status,
        "canonical",
      );
      await writeFile(join(folder, "sheet.tex"), source);
      await compilePortableSource(folder, "sheet.tex");
      const result = await verifyPortableCheatsheetRelease({
        source,
        releasedPdf: await readFile(join(folder, "sheet.pdf")),
        filename: "sheet.tex",
        constraints: constraints(mode),
      });
      assert.equal(result.rendersMatch, true);
      assert.equal(result.textMatches, true);
      if (mode === "dense") {
        assert.equal(result.pageCount, 2);
        assert(
          result.evidence.includes(
            "8 dense columns fill both edges within 2 mm",
          ),
        );
        const extracted = await run(
          pdftotext,
          ["-layout", join(folder, "sheet.pdf"), "-"],
          { env },
        );
        const pages = extracted.stdout
          .split("\f")
          .filter((page) => page.trim());
        assert.equal(pages.length, 2);
        for (const [index, page] of pages.entries()) {
          const header = page.split("\n").slice(0, 3).join(" ");
          assert.match(
            header,
            /Definition\s+Theorem\s+Proposition\s+Corollary/u,
          );
          assert.match(
            header,
            /Past final\s+Past test\s+Proof move\s+Check\s+Answer/u,
          );
          assert.match(header, /Tutorial\s+\/\s+exercise/u);
          assert.match(page, /T[1-8]\s+Q1/u);
          assert.deepEqual(
            [...page.matchAll(/Chapter ([1-8]):/gu)].map((match) =>
              Number(match[1]),
            ),
            [1, 2, 3, 4].map((column) => index * 4 + column),
          );
          const svg = join(folder, `page-${index + 1}.svg`);
          const pageNumber = String(index + 1);
          await run(
            cairo,
            [
              "-f",
              pageNumber,
              "-l",
              pageNumber,
              "-svg",
              join(folder, "sheet.pdf"),
              svg,
            ],
            { env },
          );
          const paths = svgPaths(await readFile(svg, "utf8")).flatMap(
            (path) => {
              const segment = svgPathFirstSegment(path.d ?? "");
              return segment === undefined ? [] : [{ path, ...segment }];
            },
          );
          const fills = paths.flatMap(({ path, ...position }) => {
            const color = /^rgb\(([^)]+)\)$/u.exec(path.fill ?? "")?.[1];
            return path["fill-rule"] === "nonzero" && color !== undefined
              ? [
                  {
                    color: color.split(",").map(Number.parseFloat).join(","),
                    ...position,
                  },
                ]
              : [];
          });
          const legend = new Set(
            fills.filter(({ y0 }) => y0 < 9).map(({ color }) => color),
          );
          assert.equal(legend.size, 13, "Render each legend swatch.");
          const bodyFills = new Set(
            fills.filter(({ y0 }) => y0 > 14).map(({ color }) => color),
          );
          for (const color of legend)
            assert(
              bodyFills.has(color),
              `Use legend swatch ${color} in the body.`,
            );
          const bars = new Set(
            fills
              .filter(({ x0, y0, x1 }) => y0 < 25 && x1 - x0 > 140)
              .map(({ color }) => color),
          );
          assert.equal(
            bars.size,
            4,
            "Each column starts with a full colored chapter bar.",
          );
          const rules = paths.filter(
            ({ path, x0, y0, x1, y1 }) =>
              path.fill === "none" &&
              Number(path["stroke-width"]) === 0.12 &&
              Math.abs(x1 - x0) < 1 &&
              Math.abs(y1 - y0) > 800,
          );
          assert.equal(
            rules.length,
            3,
            "Three rules separate the four columns.",
          );
        }
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("keeps the raw authoring skeleton outside mounted Module workspace seeds", async () => {
  const contract = await loadModuleContract();
  assert.equal(
    contract.learningWorkspaceFiles[
      "70 Learning/templates/mathematics-cheatsheet-authoring.tex"
    ],
    undefined,
  );
  for (const [path, bytes] of Object.entries(contract.learningWorkspaceFiles)) {
    assert.equal(
      /\{\{(?:LOCK|MODE|LOGO|PREAMBLE|CONTENT)\}\}/u.test(bytes),
      false,
      path,
    );
  }
  const source = await readFile(
    "seed-templates/cheatsheet/mathematics-cheatsheet-authoring.template.tex",
    "utf8",
  );
  assert.match(source, /\{\{CONTENT\}\}/u);
  assert.equal(
    await readFile(
      "skills/cheatsheet/assets/mathematics-cheatsheet-authoring.tex",
      "utf8",
    ),
    source,
  );
});

it("rejects a compiled blank interior and accepts plotted ink without text in that band", {
  skip: !cheatsheetExecutables.every((name) => findCheatsheetExecutable(name)),
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "dense-interior-control-"));
  try {
    await mkdir(join(root, "aux"));
    const template = renderCanonicalCheatsheetTemplate("dense");
    let blankText: string | undefined;
    for (const kind of ["blank", "bars"] as const) {
      const lines = Array.from({ length: 7 }, (_, index) =>
        kind === "blank" || (index >= 2 && index <= 4)
          ? String.raw`\strut`
          : String.raw`\strut$\overline{\phantom{${"x".repeat(index + 1)}}}$`,
      );
      const source = template.replace(
        /^For a relation [^\n]+/mu,
        [
          "For a relation, compare these cases.",
          ...lines,
          "This closes the comparison.",
        ].join("\\\\\n"),
      );
      const filename = `${kind}.tex`;
      await writeFile(join(root, filename), source);
      await compilePortableSource(root, filename);
      const pdf = join(root, `${kind}.pdf`);
      const { stdout } = await run(requireCheatsheetExecutable("pdftotext"), [
        "-layout",
        pdf,
        "-",
      ]);
      const text = stdout.replace(/\s+/gu, " ").trim();
      const result = verifyPortableCheatsheetRelease({
        source,
        filename,
        releasedPdf: await readFile(pdf),
        constraints: constraints("dense"),
      });
      if (kind === "blank") {
        blankText = text;
        await assert.rejects(
          result,
          /Dense page 1 column 1 has an unoccupied body band \d+\.\d–\d+\.\d mm from the page top/u,
        );
      } else {
        assert.equal(
          text,
          blankText,
          "The bars add ink and no extracted words.",
        );
        assert(
          (await result).evidence.includes(
            "8 dense column interiors checked at 90 dpi for blank bands over 5.3 mm",
          ),
        );
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses a compiled bottom gap and furniture that can enter the body band", {
  skip: !cheatsheetExecutables.every((name) => findCheatsheetExecutable(name)),
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "dense-gap-controls-"));
  try {
    const folder = join(root, "build");
    await mkdir(join(folder, "aux"), { recursive: true });
    const source = renderCanonicalCheatsheetTemplate("dense");
    const short = source.replace(/^\\Worked\{R1\.19\}[^\n]+\n/mu, "");
    await writeFile(join(folder, "short.tex"), short);
    await compilePortableSource(folder, "short.tex");
    await assert.rejects(
      verifyPortableCheatsheetRelease({
        source: short,
        filename: "short.tex",
        releasedPdf: await readFile(join(folder, "short.pdf")),
        constraints: constraints("dense"),
      }),
      /Dense page 1 column 1 leaves a bottom gap/u,
    );
    const tall = source.replace(
      "{1}{Sets and logic}",
      String.raw`{1}{$\dfrac{\dfrac{a}{b}}{\dfrac{c}{d}}$}`,
    );
    await writeFile(join(folder, "tall.tex"), tall);
    await assert.rejects(
      compilePortableSource(folder, "tall.tex"),
      (error) =>
        error instanceof Error &&
        "stdout" in error &&
        typeof error.stdout === "string" &&
        /Page furniture must fit one line/u.test(error.stdout),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("prints consecutive dense result labels on the same body line", {
  skip: !cheatsheetExecutables.every((name) => findCheatsheetExecutable(name)),
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "dense-run-in-results-"));
  try {
    const folder = join(root, "build");
    await mkdir(join(folder, "aux"), { recursive: true });
    const source = renderCanonicalCheatsheetTemplate("dense").replace(
      /(% ACADEMIC-OS-CONTENT-BEGIN\n)[\s\S]*?(% ACADEMIC-OS-CONTENT-END)/u,
      (_, first, last) =>
        first +
        String.raw`\SheetPageGuides{1}{A}{B}{C}{D}{A}{B}{C}{D}
\SourceBlock{A}{Lecture 1}
\TaggedStatement{proposition}{Prop.}{1}{$x^2\ge0$.}
\TaggedStatement{corollary}{Cor.}{2}{$2^2>0$.}
\Statement*{Theorem}{3}{Selected claim.} Black text follows.
` +
        last,
    );
    await writeFile(join(folder, "run-in.tex"), source);
    await compilePortableSource(folder, "run-in.tex");
    const view = await run("pdftotext", [
      "-layout",
      join(folder, "run-in.pdf"),
      "-",
    ]);
    assert.match(view.stdout, /Prop\.\s+1\.[^\n]*Cor\.\s+2\./u);
    const { stdout: xml } = await run("pdftohtml", [
      "-xml",
      "-stdout",
      join(folder, "run-in.pdf"),
    ]);
    const followingText = [
      ...xml.matchAll(
        /<text\b([^>]*)>([^<]*Black text follows\.[^<]*)<\/text>/gu,
      ),
    ][0];
    assert(followingText, "Read the prose after the starred statement.");
    const font = /\bfont="(\d+)"/u.exec(followingText[1] ?? "")?.[1];
    assert(font);
    const spec = [...xml.matchAll(/<fontspec\b([^>]*)\/>/gu)].find((match) =>
      match[1]?.includes(`id="${font}"`),
    );
    assert.match(spec?.[1] ?? "", /color="#000000"/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
