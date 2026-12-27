import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { it } from "node:test";
import { requireCheatsheetExecutable } from "../../src/cheatsheet/toolchain.js";
import { sha256Bytes } from "../../src/checksum.js";

it("locates and crops exact printed text through the copied helper without editing the release", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-locate-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const helper = join(root, "cheatsheet-tool.mjs");
  await copyFile(
    resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"),
    helper,
  );
  const sample = JSON.parse(
    await readFile(
      "skills/cheatsheet/references/manifest-example.json",
      "utf8",
    ),
  );
  const moduleRoot = join(root, "Synthetic Module");
  const manifest = `${sample.artifact.support}/manifest.json`;
  const pdf = sample.artifact.release_pdf;
  await mkdir(join(moduleRoot, dirname(manifest)), { recursive: true });

  const fixtureSource = String.raw`\documentclass[a4paper]{article}
\usepackage[a4paper,left=1.99985mm,top=15mm,right=2mm]{geometry}
\pagestyle{empty}
\begin{document}
\noindent\makebox[55mm][l]{Common label}\makebox[64mm][l]{\small Lemma 1 (bound). Formula only.}
\par\noindent Column origin marker.
\par\vspace{3mm}
\noindent\fontsize{4}{5}\selectfont
\makebox[50.7mm][r]{Right edge heading}\hspace{2.1mm}Adjacent column ink.
\par\noindent The assumption is that $a,b,c>0$.
\par\noindent Use $f(x)=a+b+c$ if all hold.
\par\vspace{6mm}
\noindent Separate unrelated label.
\par\vspace{4mm}
\noindent\makebox[51.2mm][r]{Boundary token}\hspace{1mm}Neighbor token.
\par\vspace{6mm}\normalsize
\noindent Printed formula for energy.
\par\noindent Use the case below.
\par\vspace{4.8mm}\noindent\hspace{6mm}$z=2q$.
\par\vspace{9mm}\noindent Unrelated later exercise.
\newpage\normalsize
\noindent\makebox[110mm][l]{}Common label
\par Lemma 10. Distinct label.
\par\vspace{6mm}
\fontsize{4}{5}\selectfont
\newcommand{\lane}[1]{\makebox[51.85mm][l]{#1\hfill End\hspace{1mm}}}
\newcount\rowindex
\rowindex=0
\loop
  \noindent\lane{First lane}\lane{Second lane}\lane{Third lane}\lane{Fourth lane}\par
  \advance\rowindex by 1
\ifnum\rowindex<10
\repeat
\noindent\makebox[50.85mm][r]{Historical boundary cue}\hspace{1mm}Neighbor in the next lane.
\par\noindent\lane{Other subject}\lane{Another subject}\lane{Archive target heading}\lane{Neighbor topic}
\par\noindent\lane{First condition}\lane{Second condition}\lane{$u=v+w$ if $v>0$.}\lane{Fourth condition}
\par\noindent\lane{First}\lane{Second}\lane{$a^2$\hfill$b^2$\hfill$c^2$\hfill$d^2$\hfill$e^2$\hfill$f^2$}\lane{Other}
\par\noindent\lane{First}\lane{Second}\lane{Hence equality holds for a square.}\lane{Other}
\newpage\normalsize
\newcommand{\sparsepair}[2]{\noindent\makebox[102mm][r]{#1}\hspace{0.95mm}\rule{0.1mm}{10pt}\hspace{0.95mm}#2\par}
\sparsepair{Left entry}{First value}
\sparsepair{Left rule}{Right result}
\sparsepair{Left note}{Third line}
\newpage\pdfpageattr{/Rotate 90}
\noindent Rotation target
\end{document}
`;
  await writeFile(join(root, "fixture.tex"), fixtureSource);
  execFileSync(
    requireCheatsheetExecutable("latexmk"),
    ["-norc", "-pdf", "-halt-on-error", "fixture.tex"],
    { cwd: root, timeout: 15_000 },
  );
  const pdfBytes = await readFile(join(root, "fixture.pdf"));
  sample.constraints.pages.exact = 4;
  sample.release.pdf_sha256 = sha256Bytes(pdfBytes);
  const manifestBytes = JSON.stringify(sample);
  await writeFile(join(moduleRoot, pdf), pdfBytes);
  await writeFile(join(moduleRoot, manifest), manifestBytes);
  const cropDirectory = join(root, "crop");
  const invoke = (
    query: string,
    options: string[] = ["--manifest", manifest],
  ) => {
    const child = spawnSync(
      process.execPath,
      [
        helper,
        "locate",
        "--module-root",
        moduleRoot,
        "--query",
        query,
        ...options,
      ],
      { cwd: root, encoding: "utf8", timeout: 20_000 },
    );
    assert.ifError(child.error);
    return { status: child.status, payload: JSON.parse(child.stdout) };
  };

  const selected = invoke("lemma 1 (bound)", [
    "--manifest",
    manifest,
    "--crop-directory",
    cropDirectory,
    "--crop-context",
    "page",
  ]);
  assert.equal(selected.status, 0);
  assert.equal(selected.payload.status, "matched");
  assert.equal(selected.payload.pageOverview, undefined);
  assert.deepEqual(await readdir(cropDirectory), ["match.png"]);
  assert.equal(selected.payload.matchCount, 1);
  assert.equal(selected.payload.pdf.sha256, sample.release.pdf_sha256);
  assert.equal(
    selected.payload.manifestSha256,
    sha256Bytes(Buffer.from(manifestBytes)),
  );
  assert.equal(selected.payload.matches[0].page, 1);
  assert.equal(selected.payload.matches[0].column, 2);
  assert.match(selected.payload.matches[0].nearby, /Formula only/u);
  const png = await readFile(join(cropDirectory, "match.png"));
  assert.equal(sha256Bytes(png), selected.payload.crop.sha256);
  const { x, y, w, h } = selected.payload.crop.boundsPx;
  assert.equal(png.readUInt32BE(16), w);
  assert.equal(png.readUInt32BE(20), h);
  assert.ok(x >= 0 && x + w <= Math.ceil((210 / 25.4) * 300));
  assert.ok(y >= 0 && y + h <= Math.ceil((297 / 25.4) * 300));
  assert.equal(invoke("Lemma 1").payload.matchCount, 1);

  await t.test("assigns a rounded margin origin to column one", () => {
    const origin = invoke("Column origin marker");
    assert.equal(origin.payload.status, "matched");
    assert.equal(origin.payload.matches[0].column, 1);
  });
  await t.test("refuses to join adjacent columns on one extracted line", () => {
    assert.equal(invoke("token Neighbor").payload.status, "no-text-match");
  });
  for (const [name, options] of [
    ["declared", ["--manifest", manifest]],
    ["historical", ["--pdf", pdf, "--pdf-sha256", sample.release.pdf_sha256]],
  ] as const) {
    await t.test(
      `keeps the ${name} crop with the heading and its conditions`,
      () => {
        const hit = invoke("Right edge heading", [
          ...options,
          "--crop-directory",
          join(root, `context-${name}`),
        ]).payload;
        assert.equal(hit.status, "matched");
        const { x, w, y, h } = hit.crop.boundsPx;
        const boundary = ((name === "declared" ? 53.5 : 54.8) / 25.4) * 300;
        const nearby = hit.matches[0].nearby;
        assert.deepEqual(
          {
            adjacent: /Adjacent/u.test(nearby),
            crossesColumn: x + w > Math.floor(boundary),
            assumption: /assumption is that/u.test(nearby),
            formula: /if all hold/u.test(nearby),
            cropReachesFormula:
              ((y + h) * 72) / 300 > hit.matches[0].boxPt[3] + 10,
            unrelated: /Separate unrelated/u.test(nearby),
          },
          {
            adjacent: false,
            crossesColumn: false,
            assumption: true,
            formula: true,
            cropReachesFormula: true,
            unrelated: false,
          },
        );
      },
    );
  }

  const ambiguousCrop = join(root, "ambiguous");
  const ambiguous = invoke("common label", [
    "--manifest",
    manifest,
    "--crop-directory",
    ambiguousCrop,
  ]);
  assert.equal(ambiguous.payload.status, "ambiguous");
  assert.deepEqual(
    ambiguous.payload.matches.map(
      ({ page, column }: { page: number; column: number }) => [page, column],
    ),
    [
      [1, 1],
      [2, 3],
    ],
  );
  assert.equal(ambiguous.payload.crop, undefined);
  assert.ok(!(await readdir(root)).includes("ambiguous"));
  const absent = invoke("Decision step");
  assert.equal(absent.status, 0);
  assert.equal(absent.payload.status, "no-text-match");
  assert.deepEqual(absent.payload.matches, []);

  const digestOnly = ["--pdf", pdf, "--pdf-sha256", sample.release.pdf_sha256];
  const historical = invoke("Lemma 1", digestOnly);
  assert.equal(historical.payload.status, "matched");
  assert.equal(historical.payload.matches[0].column, null);
  const missingDirectory = invoke("Lemma 1", [
    ...digestOnly,
    "--crop-context",
    "page",
  ]);
  assert.equal(missingDirectory.status, 1);
  const ambiguousOverview = invoke("Common label", [
    ...digestOnly,
    "--crop-directory",
    ambiguousCrop,
    "--crop-context",
    "page",
  ]);
  assert.equal(ambiguousOverview.payload.status, "ambiguous");
  assert.equal(ambiguousOverview.payload.pageOverview, undefined);
  assert.ok(!(await readdir(root)).includes("ambiguous"));
  await t.test(
    "includes a nearby same-lane display equation in a digest-only crop",
    () => {
      const formula = invoke("Printed formula for energy", [
        ...digestOnly,
        "--crop-directory",
        join(root, "formula-crop"),
      ]).payload;
      assert.equal(formula.status, "matched");
      assert.match(formula.matches[0].nearby, /z = 2q/u);
      assert.doesNotMatch(
        formula.matches[0].nearby,
        /Unrelated later exercise/u,
      );
      assert.equal(formula.pageOverview, undefined);
      const { y, h } = formula.crop.boundsPx;
      assert.ok(((y + h) * 72) / 300 > formula.matches[0].boxPt[3] + 38);
    },
  );
  await t.test(
    "uses repeated gutters to isolate digest-only dense passages",
    async () => {
      const archiveDirectory = join(root, "archive-crop");
      const archive = invoke("Archive target heading", [
        ...digestOnly,
        "--crop-directory",
        archiveDirectory,
        "--crop-context",
        "page",
      ]).payload;
      assert.equal(archive.status, "matched");
      assert.equal(archive.columnBasis, null);
      assert.equal(archive.matches[0].column, null);
      assert.equal(archive.matches[0].page, 2);
      assert.match(archive.matches[0].nearby, /if v/u);
      assert.match(archive.matches[0].nearby, /Hence equality holds/u);
      assert.doesNotMatch(
        archive.matches[0].nearby,
        /Neighbor topic|Other subject/u,
      );
      const overview = archive.pageOverview;
      assert.equal(overview.page, 2);
      assert.deepEqual((await readdir(archiveDirectory)).sort(), [
        "match.png",
        "page-overview.png",
      ]);
      const thumbnail = await readFile(
        join(archiveDirectory, "page-overview.png"),
      );
      assert.equal(overview.path, join(archiveDirectory, "page-overview.png"));
      assert.equal(overview.sha256, sha256Bytes(thumbnail));
      assert.equal(overview.widthPx, thumbnail.readUInt32BE(16));
      assert.equal(overview.heightPx, thumbnail.readUInt32BE(20));
      assert.ok(overview.heightPx <= 720);
      assert.ok(
        Math.abs(overview.widthPx / overview.heightPx - 210 / 297) < 0.002,
      );
      const [left, top, right, bottom] = overview.matchBoxPx;
      assert.ok(
        left >= overview.widthPx / 2 && right < overview.widthPx * 0.75,
      );
      assert.ok(top > 0 && bottom < overview.heightPx / 2);

      const cropOnlyDirectory = join(root, "archive-crop-only");
      const cropOnly = invoke("Archive target heading", [
        ...digestOnly,
        "--crop-directory",
        cropOnlyDirectory,
      ]).payload;
      assert.equal(cropOnly.pageOverview, undefined);
      assert.deepEqual(await readdir(cropOnlyDirectory), ["match.png"]);
      assert.equal(archive.crop.sha256, cropOnly.crop.sha256);
      assert.deepEqual(archive.crop.boundsPx, cropOnly.crop.boundsPx);
      const { x, w } = archive.crop.boundsPx;
      assert.ok(x >= (104 / 25.4) * 300 && x + w <= (158 / 25.4) * 300);
      assert.equal(
        invoke("cue Neighbor", digestOnly).payload.status,
        "no-text-match",
      );
    },
  );
  await t.test("isolates a sparse passage split by a narrow gutter", () => {
    assert.equal(
      invoke("rule Right", digestOnly).payload.status,
      "no-text-match",
    );
    const sparse = invoke("Left rule", [
      ...digestOnly,
      "--crop-directory",
      join(root, "sparse"),
    ]).payload;
    assert.doesNotMatch(sparse.matches[0].nearby, /Right result/u);
    const { x, w } = sparse.crop.boundsPx;
    assert.ok(x + w <= Math.ceil((105 / 25.4) * 300));
  });
  await t.test("uses displayed coordinates on a rotated page", () => {
    const rotated = invoke("Rotation target", [
      ...digestOnly,
      "--crop-directory",
      join(root, "rotation"),
      "--crop-context",
      "page",
    ]);
    assert.equal(rotated.status, 0, rotated.payload.error?.message);
    const {
      matches: [match],
      pageOverview,
      crop,
    } = rotated.payload;
    assert.match(match.nearby, /Rotation target/u);
    assert.equal(match.column, null);
    assert.equal(pageOverview.page, 4);
    assert.ok(pageOverview.widthPx > pageOverview.heightPx);
    const [left, top, right, bottom] = pageOverview.matchBoxPx;
    assert.ok(
      left > pageOverview.widthPx * 0.85 && right <= pageOverview.widthPx,
    );
    assert.ok(top > 0 && bottom < pageOverview.heightPx);
    const { x, y, w, h } = crop.boundsPx;
    assert.ok(x > (210 / 25.4) * 300 && w < h);
    assert.ok(y >= 0 && y + h <= (210 / 25.4) * 300);
  });
  const wrongDigest = invoke("Lemma 1", [
    "--pdf",
    pdf,
    "--pdf-sha256",
    "0".repeat(64),
    "--crop-directory",
    join(root, "wrong-digest"),
    "--crop-context",
    "page",
  ]);
  assert.equal(wrongDigest.status, 1);
  assert.match(
    wrongDigest.payload.error.message,
    /do not match the expected SHA-256/u,
  );
  assert.ok(!(await readdir(root)).includes("wrong-digest"));

  const cropInModule = invoke("Lemma 1", [
    "--manifest",
    manifest,
    "--crop-directory",
    join(moduleRoot, "forbidden"),
  ]);
  assert.equal(cropInModule.status, 1);
  assert.match(cropInModule.payload.error.message, /outside the Module/u);
  const cropExists = invoke("Lemma 1", [
    "--manifest",
    manifest,
    "--crop-directory",
    cropDirectory,
  ]);
  assert.equal(cropExists.status, 1);
  assert.deepEqual(await readFile(join(cropDirectory, "match.png")), png);

  assert.deepEqual(await readFile(join(moduleRoot, pdf)), pdfBytes);
  assert.equal(
    await readFile(join(moduleRoot, manifest), "utf8"),
    manifestBytes,
  );
  assert.deepEqual(
    (await readdir(moduleRoot, { recursive: true })).sort(),
    [
      "10 Learning Materials",
      "10 Learning Materials/30 Personal Notes",
      "10 Learning Materials/30 Personal Notes/Final Aid.pdf",
      "10 Learning Materials/30 Personal Notes/support",
      "10 Learning Materials/30 Personal Notes/support/final-aid",
      manifest,
    ].sort(),
  );
});
