import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";
import { buildCheatsheetReleaseSource } from "../../src/cheatsheet/authoring.js";
import {
  canonicalTemplateIdentity,
  renderCanonicalCheatsheetTemplate,
} from "../../src/cheatsheet/canonical-template.js";
import {
  checkCheatsheetRegenerationCandidate,
  constructionFor,
} from "../../src/cheatsheet/construction.js";
import { loadCheatsheetEvidence } from "../../src/cheatsheet/evidence.js";
import { parseCheatsheetManifest } from "../../src/cheatsheet/manifest.js";
import { createCheatsheetReviewPackage } from "../../src/cheatsheet/review-package.js";
import { sha256Bytes } from "../../src/checksum.js";

import { cheatsheetToolchainSkip } from "../support/cheatsheet-toolchain.js";

const run = promisify(execFile);
const toolchainSkip = await cheatsheetToolchainSkip();

const personal = "10 Learning Materials/30 Personal Notes";
const support = `${personal}/support/final-aid`;
const tex = String.raw`\documentclass[a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\pagestyle{empty}
\begin{document}
\typeout{CHEATSHEET-BODY-PT=10}
\label{Q1}Body: $a+b=b+a$.
\end{document}
`;
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-evidence-"));
  await mkdir(join(root, support, "content"), { recursive: true });
  await writeFile(
    join(root, support, "content/source.txt"),
    "Question and part a.",
  );
  await writeFile(join(root, support, "assemble.py"), "# recipe bytes\r\n");
  await writeFile(join(root, personal, "Final.tex"), tex);
  await writeFile(join(root, personal, "Final.pdf"), "synthetic-pdf");
  const sources = [
    {
      id: "issued",
      path: `${support}/content/source.txt`,
      sha256: sha256Bytes(
        await readFile(join(root, support, "content/source.txt")),
      ),
      authority: "issued-current",
      locators: ["Q1", "Q1(a)", "style-only"],
      required_locators: ["Q1", "Q1(a)"],
    },
  ];
  const construction = {
    recipe: {
      path: `${support}/assemble.py`,
      sha256: sha256Bytes(await readFile(join(root, support, "assemble.py"))),
    },
    inputs: [
      { path: `${support}/content/source.txt`, sha256: sources[0]?.sha256 },
    ],
    base_tex_sha256: sha256Bytes(Buffer.from("prior release")),
    output_tex_sha256: sha256Bytes(Buffer.from(tex)),
  };
  const manifest = {
    schema_version: 1,
    artifact: {
      id: "final-aid",
      title: "Final aid",
      scope: "Synthetic",
      release_tex: `${personal}/Final.tex`,
      release_pdf: `${personal}/Final.pdf`,
      support,
    },
    authoring: {
      kind: "self-contained",
      path: `${personal}/Final.tex`,
      sha256: sha256Bytes(Buffer.from(tex)),
      construction,
    },
    constraints: {
      paper: "A4",
      pages: { maximum: 1 },
      color: "monochrome",
      columns: 1,
      body_pt: { preferred: 10, floor: 9 },
    },
    sources,
    coverage: `${support}/coverage.csv`,
    release: {
      tex_sha256: sha256Bytes(Buffer.from(tex)),
      pdf_sha256: sha256Bytes(Buffer.from("synthetic-pdf")),
      review: { status: "unreviewed" },
    },
  };
  const coverage =
    "item_id,source_id,locator,topic_id,priority,disposition,artifact_locator,note\r\nq1,issued,Q1,A,required,condensed,Q1,\r\nq1a,issued,Q1(a),A,required,condensed,Q1,\r\n";
  await writeFile(
    join(root, support, "manifest.json"),
    JSON.stringify(manifest),
  );
  await writeFile(join(root, support, "coverage.csv"), coverage);
  return {
    moduleRoot: root,
    root,
    manifest,
    coverage,
    manifestPath: `${support}/manifest.json`,
  };
}
it("reports the template actually checked by the shipped audit", async () => {
  const f = await fixture();
  try {
    const args = [
      "skills/cheatsheet/scripts/cheatsheet-tool.mjs",
      "audit",
      "--module-root",
      f.root,
      "--manifest",
      f.manifestPath,
    ];
    const audit = async () =>
      JSON.parse((await run(process.execPath, args)).stdout).template;
    assert.deepEqual(await audit(), { status: "legacy" });

    const current = renderCanonicalCheatsheetTemplate("open-book").replace(
      "% ACADEMIC-OS-CONTENT-END",
      () => "\\label{Q1}\n% ACADEMIC-OS-CONTENT-END",
    );
    const historical = {
      id: "academic-os-cheatsheet/1",
      sha256:
        "7b9ac3038a6e6cfcb91e20e493d11afb6e7411545f4871bafe52d1ee3799f05a",
    };
    for (const [source, expected] of [
      [current, { status: "canonical", ...canonicalTemplateIdentity }],
      [
        current.replace(canonicalTemplateIdentity.sha256, historical.sha256),
        { status: "legacy", ...historical },
      ],
    ] as const) {
      const hash = sha256Bytes(Buffer.from(source));
      await writeFile(join(f.root, personal, "Final.tex"), source);
      await writeFile(
        join(f.root, f.manifestPath),
        JSON.stringify({
          ...f.manifest,
          authoring: {
            kind: "self-contained",
            path: f.manifest.authoring.path,
            sha256: hash,
          },
          constraints: {
            paper: "A4",
            pages: { unlimited: true },
            mode: "open-book",
            color: "color",
            columns: 2,
            body_pt: { preferred: 8, floor: 8 },
          },
          release: { ...f.manifest.release, tex_sha256: hash },
        }),
      );
      assert.deepEqual(await audit(), expected);
    }
    await assert.rejects(
      run(process.execPath, [...args, "--template", "canonical"]),
      (error: unknown) => {
        const failure = error as { code: number; stdout: string };
        assert.equal(failure.code, 1);
        assert.match(
          JSON.parse(failure.stdout).error.message,
          /template bytes/u,
        );
        return true;
      },
    );
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

it("audits digested construction without executing it and blocks stale recipe/input bytes", async () => {
  const f = await fixture();
  try {
    const evidence = await loadCheatsheetEvidence(f);
    assert.equal(evidence.releaseSource, tex);
    await writeFile(
      join(f.root, support, "content/source.txt"),
      "changed source",
    );
    await assert.rejects(loadCheatsheetEvidence(f), /declared SHA-256/u);
    await writeFile(
      join(f.root, support, "content/source.txt"),
      "Question and part a.",
    );
    await writeFile(
      join(f.root, support, "assemble.py"),
      "raise SystemExit('must never execute')",
    );
    await assert.rejects(loadCheatsheetEvidence(f), /Construction input/u);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("preserves a shared template pinned by a frozen release", async () => {
  const f = await fixture();
  try {
    const path = "70 Learning/templates/mathematics-cheatsheet-preamble.tex";
    const original = Buffer.from("Synthetic original style input.\n");
    await mkdir(join(f.root, "70 Learning/templates"), { recursive: true });
    await writeFile(join(f.root, path), original);
    const manifest = {
      ...f.manifest,
      sources: [
        ...f.manifest.sources,
        {
          id: "style-preamble",
          path,
          sha256: sha256Bytes(original),
          authority: "module-derived",
          locators: ["native style"],
        },
      ],
    };
    await writeFile(join(f.root, f.manifestPath), JSON.stringify(manifest));
    const frozenPaths = [
      f.manifestPath,
      `${support}/coverage.csv`,
      `${personal}/Final.tex`,
      `${personal}/Final.pdf`,
    ];
    const frozen = await Promise.all(
      frozenPaths.map((path) => readFile(join(f.root, path))),
    );
    await loadCheatsheetEvidence(f);
    const upgraded = Buffer.from("Synthetic upgraded style input.\n");
    await writeFile(join(f.root, path), upgraded);
    await assert.rejects(
      loadCheatsheetEvidence(f),
      /mathematics-cheatsheet-preamble\.tex no longer matches/u,
    );
    await writeFile(join(f.root, path), original);
    assert.equal((await loadCheatsheetEvidence(f)).manifest.sources.length, 2);
    for (const [index, path] of frozenPaths.entries())
      assert.deepEqual(await readFile(join(f.root, path)), frozen[index]);
    assert.deepEqual(await readFile(join(f.root, path)), original);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("checks a fresh proposed recipe through both CLIs while strict audit refuses stale construction", async () => {
  const f = await fixture();
  try {
    const candidatePath = ".scratch/cheatsheets/final-aid/run/candidate.tex";
    await mkdir(join(f.root, ".scratch/cheatsheets/final-aid/run"), {
      recursive: true,
    });
    const candidate = `${tex}% staged new recipe\n`;
    const recipe = "# changed construction, never executed\n";
    await writeFile(join(f.root, candidatePath), candidate);
    await writeFile(join(f.root, support, "assemble.py"), recipe);
    const receipt = {
      ...f.manifest.authoring.construction,
      recipe: {
        path: `${support}/assemble.py`,
        sha256: sha256Bytes(Buffer.from(recipe)),
      },
      base_tex_sha256: f.manifest.authoring.sha256,
      output_tex_sha256: sha256Bytes(Buffer.from(candidate)),
    };
    await writeFile(
      join(f.root, support, "proposed.json"),
      JSON.stringify(receipt),
    );
    await assert.rejects(loadCheatsheetEvidence(f), /Construction input/u);
    for (const cli of [
      "dist/src/cheatsheet/cli.js",
      "skills/cheatsheet/scripts/cheatsheet-tool.mjs",
    ]) {
      const args = [
        resolve(cli),
        "regeneration-check",
        "--module-root",
        f.root,
        "--manifest",
        f.manifestPath,
        "--candidate",
        candidatePath,
        "--construction",
        `${support}/proposed.json`,
      ];
      const result = JSON.parse((await run(process.execPath, args)).stdout);
      assert.equal(result.published, false);
      assert.equal(result.review, "unreviewed");
      assert.equal(result.candidateTexSha256, receipt.output_tex_sha256);
      assert.equal(
        await readFile(join(f.root, personal, "Final.tex"), "utf8"),
        tex,
      );
      await writeFile(
        join(f.root, personal, "Final.tex"),
        `${tex}% direct authoritative edit`,
      );
      await assert.rejects(run(process.execPath, args), (error: unknown) => {
        assert.ok(error instanceof Error && "stdout" in error);
        assert.match(String(error.stdout), /Authoritative release changed/u);
        return true;
      });
      await writeFile(join(f.root, personal, "Final.tex"), tex);
    }
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("refuses a regeneration candidate that escapes its staging directory", async () => {
  const f = await fixture();
  try {
    const { authoring } = (await loadCheatsheetEvidence(f)).manifest;
    assert.equal(authoring.kind, "self-contained");
    const construction = constructionFor(authoring);
    assert.ok(construction);
    await assert.rejects(
      checkCheatsheetRegenerationCandidate({
        moduleRoot: f.root,
        authoring,
        candidatePath:
          ".scratch/cheatsheets/../../10 Learning Materials/30 Personal Notes/Final.tex",
        construction,
      }),
      /must be staged under \.scratch\/cheatsheets\//u,
    );
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("requires enumerated item and subpart coverage but accepts provenance-only locators", async () => {
  const f = await fixture();
  try {
    await loadCheatsheetEvidence(f);
    await writeFile(
      join(f.root, support, "coverage.csv"),
      f.coverage
        .split("\r\n")
        .filter((line) => !line.startsWith("q1a,"))
        .join("\r\n"),
    );
    await assert.rejects(loadCheatsheetEvidence(f), /Q1\(a\).*absent/u);
    await writeFile(
      join(f.root, support, "coverage.csv"),
      `${f.coverage}phantom,issued,phantom-part,A,required,condensed,Q1,\r\n`,
    );
    await assert.rejects(
      loadCheatsheetEvidence(f),
      /Coverage item phantom locator is absent from its declared source locators\./u,
    );
    const duplicate = structuredClone(f.manifest);
    duplicate.sources[0]?.locators.push("Q1");
    assert.throws(
      () => parseCheatsheetManifest(JSON.stringify(duplicate)),
      /unique/u,
    );
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("rejects malformed UTF-8 in manifest, coverage and authoring without replacement hashes", async () => {
  const f = await fixture();
  try {
    for (const path of [
      `${support}/manifest.json`,
      `${support}/coverage.csv`,
      `${personal}/Final.tex`,
    ]) {
      const original = await readFile(join(f.root, path));
      await writeFile(
        join(f.root, path),
        Buffer.concat([original, Buffer.from([255])]),
      );
      await assert.rejects(loadCheatsheetEvidence(f), /valid UTF-8/u);
      await writeFile(join(f.root, path), original);
    }
    const path = `${support}/content/invalid.tex`;
    await writeFile(join(f.root, path), Buffer.from([255]));
    await assert.rejects(
      buildCheatsheetReleaseSource({
        moduleRoot: f.root,
        authoring: {
          kind: "fragments",
          fragments: [{ path, sha256: sha256Bytes(Buffer.from("�")) }],
        },
      }),
      /valid UTF-8/u,
    );
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("packages exact JSON and BOM/CRLF evidence and recipe/input bytes with construction provenance", {
  skip: toolchainSkip,
}, async () => {
  const f = await fixture();
  try {
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "Final.tex",
      ],
      { cwd: join(f.root, personal) },
    );
    f.manifest.release.pdf_sha256 = sha256Bytes(
      await readFile(join(f.root, personal, "Final.pdf")),
    );
    const manifestBytes = Buffer.from(
      `${JSON.stringify(f.manifest, null, 2).replaceAll("\n", "\r\n")}\r\n`,
    );
    const coverageBytes = Buffer.from(`\uFEFF${f.coverage}`);
    await writeFile(join(f.root, support, "manifest.json"), manifestBytes);
    await writeFile(join(f.root, support, "coverage.csv"), coverageBytes);
    const evidence = await loadCheatsheetEvidence(f);
    assert.equal(evidence.manifestSha256, sha256Bytes(manifestBytes));
    assert.equal(evidence.coverageSha256, sha256Bytes(coverageBytes));
    const destination = join(f.root, "review");
    await createCheatsheetReviewPackage({
      requireCanonicalTemplate: false,
      ...f,
      destination,
    });
    assert.deepEqual(
      await readFile(join(destination, "evidence/manifest.json")),
      manifestBytes,
    );
    assert.deepEqual(
      await readFile(join(destination, "evidence/coverage.csv")),
      coverageBytes,
    );
    const provenance = JSON.parse(
      await readFile(
        join(destination, "evidence/construction-provenance.json"),
        "utf8",
      ),
    );
    const expectedInputs = [];
    for (const [name, role, packagedPath] of [
      ["assemble.py", "recipe", "construction/0000/assemble.py"],
      ["content/source.txt", "input", "construction/0001/source.txt"],
    ] as const) {
      const path = `${support}/${name}`;
      const original = await readFile(join(f.root, path));
      assert.deepEqual(
        await readFile(join(destination, packagedPath)),
        original,
      );
      expectedInputs.push({
        path,
        role,
        packagedPath,
        sha256: sha256Bytes(original),
      });
    }
    assert.deepEqual(provenance.packagedInputs, expectedInputs);
    assert.equal(provenance.outputTexSha256, f.manifest.release.tex_sha256);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
it("validates optional A4 body/furniture geometry", async () => {
  const f = await fixture();
  try {
    const valid = {
      ...f.manifest,
      constraints: {
        ...f.manifest.constraints,
        layout: {
          margins_mm: { left: 2, right: 2, top: 5, bottom: 4 },
          header_bottom_mm: 4,
          footer_top_mm: 294,
        },
      },
    };
    assert.ok(
      "layout" in parseCheatsheetManifest(JSON.stringify(valid)).constraints,
    );
    for (const layout of [
      { ...valid.constraints.layout, header_bottom_mm: 6 },
      { ...valid.constraints.layout, footer_top_mm: 292 },
      {
        ...valid.constraints.layout,
        margins_mm: { ...valid.constraints.layout.margins_mm, left: 209 },
      },
      {
        ...valid.constraints.layout,
        margins_mm: { ...valid.constraints.layout.margins_mm, top: -1 },
      },
    ])
      assert.throws(
        () =>
          parseCheatsheetManifest(
            JSON.stringify({
              ...valid,
              constraints: { ...valid.constraints, layout },
            }),
          ),
        /overlap|nonnegative/u,
      );
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
