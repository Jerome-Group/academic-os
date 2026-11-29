import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";
import {
  assertCanonicalCheatsheetTemplate,
  renderCanonicalCheatsheetTemplate,
} from "../../src/cheatsheet/canonical-template.js";
import { verifyPortableCheatsheetRelease } from "../../src/cheatsheet/portable-release.js";
import type { CheatsheetConstraints } from "../../src/cheatsheet/types.js";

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
