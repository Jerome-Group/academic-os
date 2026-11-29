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
  renderCanonicalCheatsheetTemplate,
} from "../../src/cheatsheet/canonical-template.js";
import { compilePortableSource } from "../../src/cheatsheet/portable-build.js";
import { verifyPortableCheatsheetRelease } from "../../src/cheatsheet/portable-release.js";
import {
  cheatsheetExecutables,
  findCheatsheetExecutable,
} from "../../src/cheatsheet/toolchain.js";
import type { CheatsheetConstraints } from "../../src/cheatsheet/types.js";

import { loadModuleContract } from "../../src/contract/load-module-contract.js";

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
        }),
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
});

it("keeps legacy verification explicit and requires the lock for new work", async () => {
  assert.equal(
    assertCanonicalCheatsheetTemplate({
      source: "historical source",
      constraints: constraints("dense"),
    }),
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
        `${styling}\n% ACADEMIC-OS-CONTENT-END`,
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
      const source = renderCanonicalCheatsheetTemplate(mode).replace(
        "% ACADEMIC-OS-CONTENT-END",
        `${mathematics}% ACADEMIC-OS-CONTENT-END`,
      );
      assert.equal(
        assertCanonicalCheatsheetTemplate({
          source,
          constraints: constraints(mode),
          required: true,
        }),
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
