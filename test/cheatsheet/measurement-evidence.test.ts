import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { renderCanonicalCheatsheetTemplate } from "../../src/cheatsheet/canonical-template.js";
import {
  cheatsheetBuildEvidenceId,
  fitCheatsheetRelease,
} from "../../src/cheatsheet/measurements.js";
import type {
  CheatsheetArtifactEvidence,
  CheatsheetBuildEvidence,
  CheatsheetMeasurementEvidence,
  CheatsheetObservation,
} from "../../src/cheatsheet/types.js";
import { sha256Bytes } from "../../src/checksum.js";

const support = "10 Learning Materials/30 Personal Notes/support/fixture";
const personal = "10 Learning Materials/30 Personal Notes";
const known = <T>(
  value: T,
  evidence: CheatsheetArtifactEvidence[],
  kind: "manual" | "measured" = "measured",
): CheatsheetObservation<T> => ({
  kind,
  value,
  method: "explicit synthetic fixture observation",
  evidence,
});

async function fixture(t: TestContext, mode: "dense" | "legacy" = "legacy") {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-fit-evidence-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const hash = (text: string) => sha256Bytes(Buffer.from(text, "utf8"));
  const file = async (
    path: string,
    text: string,
  ): Promise<CheatsheetArtifactEvidence> => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
    return { path, sha256: hash(text) };
  };
  const dense = mode === "dense";
  const bodyPt = dense ? 4 : 10;
  const columns = dense ? 4 : 2;
  const tex = dense
    ? renderCanonicalCheatsheetTemplate(mode).replace(
        "% ACADEMIC-OS-CONTENT-END",
        () => "\\label{Q1}\n% ACADEMIC-OS-CONTENT-END",
      )
    : "\\documentclass{article}\\begin{document}\\label{Q1}Synthetic fixture\\end{document}";
  const pdf =
    "%PDF-1.4\nSynthetic bytes: fixture verifies identity, not PDF rendering.\n";
  await file(`${personal}/Fixture.tex`, tex);
  await file(`${personal}/Fixture.pdf`, pdf);
  await file("NTULearn/source.md", "Synthetic source");
  await file(
    `${support}/coverage.csv`,
    "item_id,source_id,locator,topic_id,priority,disposition,artifact_locator,note\nq1,source,Q1,topic,required,condensed,Q1,\n" +
      (dense ? "" : "optional,source,Q2,topic,high,pending,,\n"),
  );
  const manifestText = JSON.stringify({
    schema_version: 1,
    artifact: {
      id: "fixture",
      title: "Synthetic fitting fixture",
      scope: "Synthetic sources",
      release_tex: `${personal}/Fixture.tex`,
      release_pdf: `${personal}/Fixture.pdf`,
      support,
    },
    authoring: {
      kind: "self-contained",
      path: `${personal}/Fixture.tex`,
      sha256: hash(tex),
    },
    constraints: {
      paper: "A4",
      pages: { maximum: 1 },
      ...(dense ? { mode, color: "color" } : { color: "monochrome" }),
      columns,
      body_pt: { preferred: bodyPt, floor: bodyPt },
    },
    sources: [
      {
        id: "source",
        path: "NTULearn/source.md",
        sha256: hash("Synthetic source"),
        authority: "issued-current",
        locators: ["Q1", "Q2"],
      },
    ],
    coverage: `${support}/coverage.csv`,
    release: {
      tex_sha256: hash(tex),
      pdf_sha256: hash(pdf),
      review: { status: "unreviewed" },
    },
  });
  const manifestPath = `${support}/manifest.json`;
  await file(manifestPath, manifestText);
  const source = await file(`${support}/build/source.tex`, tex);
  const builtPdf = await file(`${support}/build/built.pdf`, pdf);
  const releasedPdf = await file(`${support}/build/released.pdf`, pdf);
  const aux = await file(
    `${support}/build/build.aux`,
    "\\relax\n\\newlabel{Q1}{{1}{1}}\n",
  );
  const log = await file(
    `${support}/build/build.log`,
    "Synthetic log; no warnings.\n",
  );
  const pdfInfo = await file(`${support}/build/pdfinfo.txt`, "Pages: 1\n");
  const fontXml = await file(
    `${support}/build/full.xml`,
    `<pdf2xml><page><fontspec id="0" size="${bodyPt * 3}"/><text font="0">Synthetic body text</text></page></pdf2xml>`,
  );
  const render = await file(
    `${support}/build/built-page-1.png`,
    "Synthetic render identity",
  );
  const releasedRender = await file(
    `${support}/build/released-page-1.png`,
    "Synthetic render identity",
  );
  const partialBuild = {
    source,
    pdf: builtPdf,
    releasedPdf,
    aux,
    log,
    pdfInfo,
    fontXml,
    fullXml: fontXml,
    renders: [{ ...render, page: 1 }],
    releasedRenders: [{ ...releasedRender, page: 1 }],
  };
  const build: CheatsheetBuildEvidence = {
    ...partialBuild,
    id: cheatsheetBuildEvidenceId(partialBuild),
  };
  const measurement: CheatsheetMeasurementEvidence = {
    schemaVersion: 2,
    release: {
      artifactId: "fixture",
      manifestSha256: hash(manifestText),
      texSha256: hash(tex),
      pdfSha256: hash(pdf),
    },
    build,
    metrics: {
      pages: known(1, [pdfInfo]),
      bodyPt: known(bodyPt, [fontXml]),
      overfullBoxes: known(0, [log]),
      missingGlyphs: known(0, [log]),
    },
    columns: Array.from({ length: columns }, (_, index) => index + 1).map(
      (column) => ({
        page: 1,
        column,
        geometry: known(
          {
            topMm: 15,
            bottomMm: 282,
            contentTopMm: 15,
            contentBottomMm: dense ? 280 : 277,
            largestInternalGapBaselines: 0,
          },
          [releasedRender],
          column === 2 ? "manual" : "measured",
        ),
        continuation: known({ status: "none" }, [releasedRender], "manual"),
      }),
    ),
  };
  const measurementPath = join(root, "measurements.json");
  const save = async () =>
    writeFile(measurementPath, JSON.stringify(measurement));
  const fit = async () => {
    await save();
    return fitCheatsheetRelease({
      moduleRoot: root,
      manifestPath,
      measurementsPath: measurementPath,
    });
  };
  return { root, measurement, measurementPath, manifestPath, file, fit, save };
}

test("fitting retains honest manual and measured observations at the actual CLI", async (t) => {
  const f = await fixture(t);
  await f.save();
  const result = spawnSync(
    process.execPath,
    [
      "dist/src/cheatsheet/cli.js",
      "fit",
      "--module-root",
      f.root,
      "--manifest",
      f.manifestPath,
      "--measurements",
      f.measurementPath,
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const output: unknown = JSON.parse(result.stdout);
  assert.ok(
    typeof output === "object" &&
      output !== null &&
      "kind" in output &&
      output.kind === "accept",
  );
  assert.match(result.stdout, /"kind": "manual"/u);
  assert.match(result.stdout, /explicit synthetic fixture observation/u);
  assert.match(result.stdout, /do not establish machine measurement/u);
});

test("fit refuses a 4 mm gap at either edge of a checked dense envelope", async (t) => {
  const f = await fixture(t, "dense");
  const fit = async () => {
    await f.save();
    const result = spawnSync(
      process.execPath,
      [
        "skills/cheatsheet/scripts/cheatsheet-tool.mjs",
        "fit",
        "--module-root",
        f.root,
        "--manifest",
        f.manifestPath,
        "--measurements",
        f.measurementPath,
      ],
      { encoding: "utf8" },
    );
    return { status: result.status, decision: JSON.parse(result.stdout) };
  };
  const baseline = await fit();
  assert.equal(baseline.status, 0);
  assert.equal(baseline.decision.kind, "accept");

  const geometry = f.measurement.columns[3]?.geometry;
  assert.ok(geometry && geometry.kind !== "unknown");
  const bounds = { ...geometry.value };
  for (const change of [
    { contentTopMm: bounds.topMm + 4 },
    { contentBottomMm: bounds.bottomMm - 4 },
  ]) {
    geometry.value = { ...bounds, ...change };
    const failure = await fit();
    assert.equal(failure.status, 2);
    assert.equal(failure.decision.kind, "blocked");
    assert.match(
      failure.decision.reasons.join(" "),
      /at most 2 mm unused at either edge/u,
    );
  }
});

test("numeric-only and unknown-zero CLI measurements cannot be accepted", async (t) => {
  const f = await fixture(t);
  for (const invalid of [
    {
      pages: 1,
      bodyPt: 10,
      overfullBoxes: 0,
      missingGlyphs: 0,
      unidentifiedContinuations: 0,
      internalVoidBaselines: 0,
      finalColumnUnusedMm: 0,
    },
    {
      ...f.measurement,
      metrics: {
        ...f.measurement.metrics,
        overfullBoxes: { kind: "unknown", reason: "not measured", value: 0 },
      },
    },
  ]) {
    await writeFile(f.measurementPath, JSON.stringify(invalid));
    const result = spawnSync(
      process.execPath,
      [
        "dist/src/cheatsheet/cli.js",
        "fit",
        "--module-root",
        f.root,
        "--manifest",
        f.manifestPath,
        "--measurements",
        f.measurementPath,
      ],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 1, result.stdout);
    assert.match(
      result.stdout,
      /unsupported numeric-only|unknown observations cannot carry/u,
    );
  }
  f.measurement.metrics.overfullBoxes = {
    kind: "unknown",
    reason: "not measured",
  };
  const blocked = await f.fit();
  assert.equal(blocked.kind, "blocked");
  if (blocked.kind === "blocked")
    assert.match(blocked.reasons.join(" "), /unknown: not measured/u);
  assert.equal(
    blocked.measurementEvidence.metrics.overfullBoxes.kind,
    "unknown",
  );
});

test("measurements reject stale release identity and changed build files", async (t) => {
  const f = await fixture(t);
  const digest = f.measurement.release.manifestSha256;
  f.measurement.release.manifestSha256 = "a".repeat(64);
  await assert.rejects(f.fit(), /different manifest\/release/u);
  f.measurement.release.manifestSha256 = digest;
  await writeFile(
    join(f.root, f.measurement.build.aux.path),
    "Changed auxiliary evidence",
  );
  await assert.rejects(f.fit(), /stale or has the wrong SHA-256/u);
});

test("numeric zero cannot contradict a warning in the retained build log", async (t) => {
  const f = await fixture(t);
  const updated = await f.file(
    f.measurement.build.log.path,
    "Overfull \\hbox (3pt too wide)\n",
  );
  f.measurement.build.log = updated;
  f.measurement.build.id = cheatsheetBuildEvidenceId(f.measurement.build);
  f.measurement.metrics.overfullBoxes = known(0, [updated]);
  f.measurement.metrics.missingGlyphs = known(0, [updated]);
  await assert.rejects(f.fit(), /contradict the retained compiled/u);
  f.measurement.metrics.overfullBoxes = known(1, [updated]);
  const blocked = await f.fit();
  assert.equal(blocked.kind, "blocked");
});

test("every column gap and continuation participates in fitting", async (t) => {
  const f = await fixture(t);
  const first = f.measurement.columns[0];
  assert.ok(first);
  const render = f.measurement.build.releasedRenders[0];
  assert.ok(render);
  first.geometry = known(
    {
      topMm: 15,
      bottomMm: 282,
      contentTopMm: 15,
      contentBottomMm: 240,
      largestInternalGapBaselines: 0,
    },
    [render],
    "manual",
  );
  assert.equal((await f.fit()).kind, "expand");
  first.continuation = known({ status: "unidentified" }, [render], "manual");
  assert.equal((await f.fit()).kind, "blocked");
  first.continuation = known(
    { status: "identified", label: "Q1" },
    [render, f.measurement.build.aux],
    "manual",
  );
  assert.equal((await f.fit()).kind, "expand");
  first.continuation = known(
    { status: "identified", label: "not-compiled" },
    [render, f.measurement.build.aux],
    "manual",
  );
  await assert.rejects(f.fit(), /absent from compiled AUX/u);
});

test("missing columns, unknown geometry and wrong page evidence never become clearances", async (t) => {
  const f = await fixture(t);
  const first = f.measurement.columns[0];
  assert.ok(first);
  first.geometry = { kind: "unknown", reason: "uninspected column" };
  assert.equal((await f.fit()).kind, "blocked");
  first.geometry = known(
    {
      topMm: 15,
      bottomMm: 282,
      contentTopMm: 15,
      contentBottomMm: 277,
      largestInternalGapBaselines: 0,
    },
    [f.measurement.build.aux],
    "manual",
  );
  await assert.rejects(
    f.fit(),
    /Geometry for page 1, column 1 must reference/u,
  );
  f.measurement.columns.pop();
  await assert.rejects(f.fit(), /every compiled page and column/u);
});

test("build IDs bind all retained artifact hashes and ignore relocatable paths", async (t) => {
  const f = await fixture(t);
  const build = f.measurement.build;
  const sourcePath = build.source.path;
  build.source.path = "elsewhere/source.tex";
  assert.equal(cheatsheetBuildEvidenceId(build), build.id);
  build.source.path = sourcePath;
  for (const artifact of [
    build.source,
    build.pdf,
    build.releasedPdf,
    build.aux,
    build.log,
    build.pdfInfo,
    build.fontXml,
    build.fullXml,
    ...build.renders,
    ...build.releasedRenders,
  ]) {
    const original = artifact.sha256;
    artifact.sha256 = "b".repeat(64);
    assert.notEqual(cheatsheetBuildEvidenceId(build), build.id, artifact.path);
    await assert.rejects(f.fit(), /Build evidence identity is stale/u);
    artifact.sha256 = original;
  }
  assert.equal((await f.fit()).kind, "accept");
});

test("fit CLI rereads actual released bytes and refuses a stale PDF", async (t) => {
  const f = await fixture(t);
  await f.save();
  await writeFile(
    join(f.root, personal, "Fixture.pdf"),
    "%PDF changed since measurement",
  );
  const result = spawnSync(
    process.execPath,
    [
      "dist/src/cheatsheet/cli.js",
      "fit",
      "--module-root",
      f.root,
      "--manifest",
      f.manifestPath,
      "--measurements",
      f.measurementPath,
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 1, result.stdout);
  assert.match(
    result.stdout,
    /Release PDF digest does not describe the current PDF/u,
  );
});

test("doctor names missing executables under an explicit toolchain path", async (t) => {
  const f = await fixture(t);
  const result = spawnSync(
    process.execPath,
    ["dist/src/cheatsheet/cli.js", "doctor"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        ACADEMIC_OS_TOOL_PATH: join(f.root, "missing-toolchain"),
      },
    },
  );
  assert.equal(result.status, 2, result.stdout + result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.status, "incomplete");
  assert.deepEqual(output.node, {
    executable: process.execPath,
    version: process.version,
    minimumMajor: 24,
    status: "available",
  });
  assert.deepEqual(
    output.executables,
    [
      "latexmk",
      "kpsewhich",
      "pdfinfo",
      "pdffonts",
      "pdftotext",
      "pdftoppm",
      "pdftohtml",
    ].map((name) => ({ name, status: "missing" })),
  );
});

test("schema names evidence retention and the actual YAML review digest key", () => {
  const result = spawnSync(
    process.execPath,
    ["dist/src/cheatsheet/cli.js", "schema"],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const schema = JSON.parse(result.stdout);
  assert.ok(schema.commands.verify.includes("--evidence-directory"));
  assert.equal(schema.manifest.format, "JSON");
  assert.equal(
    schema.manifest.releaseReview.passedReviewDigestKey,
    "reviewed_pdf_sha256",
  );
  assert.equal(schema.measurements.schemaVersion, 2);
});
