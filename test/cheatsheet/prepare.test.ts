import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it, type TestContext } from "node:test";

import { sha256Bytes } from "../../src/checksum.js";
import {
  assertCheatsheetReleaseReady,
  validateCoverageCorrespondence,
} from "../../src/cheatsheet/evidence.js";
import { prepareCheatsheet } from "../../src/cheatsheet/index.js";
import type { CheatsheetManifest } from "../../src/cheatsheet/types.js";
import { validModuleControls } from "../fixtures/module-controls.js";
import {
  collidingSourceMaps,
  orderedSourceMap,
  orderedUnits,
} from "../fixtures/source-map-identity.js";

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-context-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const moduleRoot = join(root, "MH2100");
  const admin = join(moduleRoot, "00 Module Admin");
  await mkdir(admin, { recursive: true });
  const controls = validModuleControls();
  const profile = join(admin, "00 Module Profile.md");
  const definition = join(admin, "10 Module Definition.json");
  const sourceMap = join(admin, "40 Source Map.json");
  await writeFile(profile, controls.profile ?? "");
  await writeFile(definition, controls.definition ?? "");
  await writeFile(sourceMap, orderedSourceMap);
  for (const [, label] of orderedUnits) {
    await writeFile(
      join(moduleRoot, `${label}.md`),
      `${label} declared source`,
    );
    await writeFile(
      join(moduleRoot, `${label}-tutorial.md`),
      `${label} tutorial source`,
    );
  }
  const input = { moduleRoot, moduleCode: "MH2100", assessment: "midterm" };
  const helper = join(root, "cheatsheet-tool.mjs");
  const copyHelper = () =>
    copyFile(resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"), helper);
  const invoke = () =>
    spawnSync(
      process.execPath,
      [
        helper,
        "prepare",
        "--module-root",
        input.moduleRoot,
        "--module-code",
        input.moduleCode,
        "--assessment",
        input.assessment,
      ],
      { cwd: root, encoding: "utf8" },
    );
  return { input, profile, definition, sourceMap, copyHelper, invoke };
}

it("prepares a copied helper from the direct JSON files in unit order", async (t) => {
  const { input, sourceMap, copyHelper, invoke } = await fixture(t);
  await copyHelper();
  const expected = await prepareCheatsheet(input);
  assert.equal(expected.status, "context-discovered");
  assert.deepEqual(
    expected.controls.map(({ path }) => path),
    [
      "00 Module Admin/00 Module Profile.md",
      "00 Module Admin/10 Module Definition.json",
      "00 Module Admin/40 Source Map.json",
    ],
  );
  assert.equal(
    expected.controls[2]?.sha256,
    sha256Bytes(Buffer.from(orderedSourceMap)),
  );
  assert.deepEqual(
    expected.candidates.map(({ unit, path, locator, role, missing }) => [
      unit,
      path,
      locator,
      role,
      missing,
    ]),
    orderedUnits.flatMap(([unit, label]) => [
      [unit, `${label}.md`, "whole file", "lectures", []],
      [
        unit,
        `${label}-tutorial.md`,
        `${label}-locator`,
        `${label}-role`,
        [`${label}-missing`],
      ],
    ]),
  );
  const child = invoke();
  assert.equal(child.status, 0, child.stdout + child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), expected);

  for (const source of collidingSourceMaps) {
    await writeFile(sourceMap, source);
    await assert.rejects(
      prepareCheatsheet(input),
      /occurs more than once|Duplicate object key/u,
    );
    const refused = invoke();
    assert.equal(refused.status, 1, refused.stdout + refused.stderr);
    assert.match(
      JSON.parse(refused.stdout).error.message,
      /occurs more than once|Duplicate object key/u,
    );
  }
  await rm(sourceMap);
  assert.equal(invoke().status, 1);
});

it("binds exact profile bytes and refuses invalid UTF-8", async (t) => {
  const { input, profile } = await fixture(t);
  const bytes = Buffer.from(`${validModuleControls().profile ?? ""}
<!-- Unicode: α ∀ é -->
`);
  await writeFile(profile, bytes);
  assert.equal(
    (await prepareCheatsheet(input)).controls[0]?.sha256,
    sha256Bytes(bytes),
  );
  await writeFile(profile, Buffer.concat([bytes, Buffer.from([0xff])]));
  await assert.rejects(prepareCheatsheet(input), /UTF-8/u);
});

it("reports current source digests, missing files, and assessment ambiguity", async (t) => {
  const { input, profile, definition } = await fixture(t);
  const first = await prepareCheatsheet(input);
  assert.equal(first.assessments[0]?.Evidence, "NTULearn");
  const source = join(input.moduleRoot, `${orderedUnits[0]?.[1]}.md`);
  await writeFile(source, "synthetic changed source");
  assert.notEqual(
    (await prepareCheatsheet(input)).candidates[0]?.sha256,
    first.candidates[0]?.sha256,
  );
  await rm(source);
  const missing = await prepareCheatsheet(input);
  assert.equal(missing.status, "needs-choice");
  assert.equal(missing.candidates[0]?.availability, "unavailable");
  await assert.rejects(
    prepareCheatsheet({ ...input, moduleCode: "MH9999" }),
    /identity/u,
  );

  await writeFile(
    profile,
    [
      "## Assessment Structure",
      "| Component | Weight | Timing | Evidence |",
      "| --- | --- | --- | --- |",
      "| Midterm A | unknown | Week 6 | a.md |",
      "| Midterm B | 20% | Week 7 | b.md |",
    ].join("\n"),
  );
  const conflict = await prepareCheatsheet(input);
  assert.match(conflict.unresolved.join(" "), /2 Profile rows/u);
  assert.match(conflict.unresolved.join(" "), /unknown/u);
  const record = JSON.parse(validModuleControls().definition ?? "");
  record.contract_version = 8;
  await writeFile(definition, JSON.stringify(record));
  assert.match(
    (await prepareCheatsheet(input)).unresolved.join(" "),
    /contract_version/u,
  );
});

it("refuses invented coverage labels and locators; incomplete coverage never releases", () => {
  const manifest = {
    sources: [{ id: "source", locators: ["Q1"] }],
  } as CheatsheetManifest;
  const item = {
    id: "q1",
    sourceId: "source",
    locator: "Q1",
    topicId: "limits",
    priority: "required" as const,
    disposition: "condensed" as const,
    artifactLocator: "answer",
  };
  assert.throws(
    () =>
      validateCoverageCorrespondence(manifest, [item], "% \\label{answer}\n"),
    /missing artifact label/u,
  );
  assert.throws(
    () =>
      validateCoverageCorrespondence(
        manifest,
        [{ ...item, locator: "Q2" }],
        "\\label{answer}",
      ),
    /source locators/u,
  );
  validateCoverageCorrespondence(manifest, [item], "\\label{answer}");
  assert.throws(
    () =>
      assertCheatsheetReleaseReady({
        coverage: [{ ...item, disposition: "pending" }],
      } as Parameters<typeof assertCheatsheetReleaseReady>[0]),
    /every required/u,
  );
});
