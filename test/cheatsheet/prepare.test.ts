import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it, type TestContext } from "node:test";
import {
  assertCheatsheetReleaseReady,
  validateCoverageCorrespondence,
} from "../../src/cheatsheet/evidence.js";
import { prepareCheatsheet } from "../../src/cheatsheet/index.js";
import type { CheatsheetManifest } from "../../src/cheatsheet/types.js";
import { sha256Bytes } from "../../src/checksum.js";
import {
  editModuleDefinition,
  validModuleControls,
} from "../fixtures/module-controls.js";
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
  const { input, definition, sourceMap, copyHelper, invoke } = await fixture(t);
  await copyHelper();
  const expected = await prepareCheatsheet(input);
  assert.equal(expected.status, "context-discovered");
  assert.equal(expected.offeringYear, "2026");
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

  await writeFile(
    definition,
    editModuleDefinition((record) => {
      record.evidence["assessment-profile"].checked_at = "2026-02-29";
      return record;
    }),
  );
  const invalidDate = invoke();
  assert.equal(invalidDate.status, 2, invalidDate.stdout + invalidDate.stderr);
  const unresolved = JSON.parse(invalidDate.stdout);
  assert.equal(unresolved.status, "needs-choice");
  assert.match(
    unresolved.unresolved.join(" "),
    /evidence\.assessment-profile requires source and checked_at/u,
  );
  assert.deepEqual(unresolved.candidates, expected.candidates);
  await writeFile(
    definition,
    editModuleDefinition().replace("2026-2027", "2026-2028"),
  );
  const invalidTerm = await prepareCheatsheet(input);
  assert.equal(invalidTerm.status, "needs-choice");
  assert.equal(invalidTerm.offeringYear, undefined);
  assert.deepEqual(invalidTerm.candidates, expected.candidates);
  await writeFile(definition, editModuleDefinition());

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

it("prepares a shared exercise as mapped sources with exact ordered scope and protected roles", async (t) => {
  const { input, sourceMap, copyHelper, invoke } = await fixture(t);
  const units = orderedUnits
    .slice(0, 2)
    .map(([unit]) => unit)
    .reverse();
  const exerciseSet = { block: "Review I", exercises: "Questions 1-3", units };
  const path = "Review.pdf";
  const opaque = Buffer.from([0x00, 0xff, 0x80]);
  await writeFile(join(input.moduleRoot, path), opaque);
  await writeFile(join(input.moduleRoot, "Unmapped_Solutions.pdf"), opaque);
  const map = JSON.stringify({
    ...JSON.parse(orderedSourceMap),
    exercise_sets: [
      {
        ...exerciseSet,
        sources: [
          {
            file: path,
            locator: "Questions 1-3",
            role: "questions",
            missing: ["Q3"],
          },
          { file: path, locator: "Appendix", role: "worked solutions" },
        ],
      },
    ],
  });
  await writeFile(sourceMap, map);
  await copyHelper();
  const child = invoke();
  assert.equal(child.status, 0, child.stdout + child.stderr);
  const prepared = JSON.parse(child.stdout);
  const candidate = {
    exerciseSet,
    topics: orderedUnits
      .slice(0, 2)
      .map(([, label]) => label)
      .reverse(),
    path,
    availability: "observed",
    sha256: sha256Bytes(opaque),
  };
  assert.deepEqual(prepared.candidates.slice(-2), [
    {
      ...candidate,
      locator: "Questions 1-3",
      role: "questions",
      missing: ["Q3"],
    },
    {
      ...candidate,
      locator: "Appendix",
      role: "worked solutions",
      missing: [],
    },
  ]);
  assert.deepEqual(prepared.inventory.unmappedFiles, [
    "Unmapped_Solutions.pdf",
  ]);
  assert.equal(await readFile(sourceMap, "utf8"), map);
  assert.deepEqual(await readFile(join(input.moduleRoot, path)), opaque);
});

it("triages historical source and assessment metadata gaps in the copied helper", async (t) => {
  const { input, profile, sourceMap, copyHelper, invoke } = await fixture(t);
  const map = JSON.parse(orderedSourceMap);
  const annotated = "first annotated.md";
  const history = "historical notes.md";
  const original = map.units[0].source.lectures[0];
  map.units[0].source.lectures = [annotated, original];
  map.units[0].source.historical_reference = [history];
  await writeFile(sourceMap, JSON.stringify(map));
  await writeFile(
    join(input.moduleRoot, annotated),
    "reviewed synthetic annotations",
  );
  await writeFile(
    join(input.moduleRoot, "unlisted.md"),
    "synthetic extra source",
  );

  const assessmentProfile = (permission: string) =>
    (validModuleControls().profile ?? "")
      .replace(
        "| Component | Weight | Timing | Evidence |\n| --- | --- | --- | --- |",
        "| Component | Weight | Timing | Permission | Evidence |\n| --- | --- | --- | --- | --- |",
      )
      .replace(
        /^\| Midterm \|.*$/mu,
        `| Midterm A | unknown | morning | ${permission} | syllabus |`,
      );
  await copyHelper();
  await writeFile(profile, assessmentProfile("unknown"));
  const blocked = invoke();
  assert.equal(blocked.status, 2, blocked.stdout + blocked.stderr);
  const blockedReport = JSON.parse(blocked.stdout);
  assert.equal(blockedReport.unresolved.length, 1);
  assert.match(blockedReport.unresolved[0], /unknown facts in Permission/u);

  await writeFile(profile, assessmentProfile("one-sided reference"));
  const ready = invoke();
  assert.equal(ready.status, 0, ready.stdout + ready.stderr);
  const prepared = JSON.parse(ready.stdout);
  assert.deepEqual(prepared.unresolved, []);
  assert.equal(prepared.assessments[0]?.Component, "Midterm A");
  assert.equal(prepared.assessments[0]?.Permission, "one-sided reference");
  assert.deepEqual(
    prepared.candidates.slice(0, 2).map(({ path }: { path: string }) => path),
    [annotated, original],
  );
  assert.equal(
    prepared.candidates[0]?.sha256,
    sha256Bytes(Buffer.from("reviewed synthetic annotations")),
  );
  assert.equal(
    prepared.candidates[1]?.sha256,
    sha256Bytes(Buffer.from("first declared source")),
  );
  const historical = prepared.candidates.find(
    (candidate: { path: string }) => candidate.path === history,
  );
  assert.equal(historical?.availability, "unavailable");
  assert.match(historical?.reason, /ENOENT/u);
  assert.deepEqual(prepared.inventory.unmappedFiles, ["unlisted.md"]);
  assert.match(prepared.advisories.join(" "), /Weight/u);
  assert.match(prepared.advisories.join(" "), /historical notes\.md/u);

  await writeFile(
    join(input.moduleRoot, annotated),
    "changed synthetic annotations",
  );
  const changed = invoke();
  assert.equal(changed.status, 0, changed.stdout + changed.stderr);
  assert.equal(
    JSON.parse(changed.stdout).candidates[0]?.sha256,
    sha256Bytes(Buffer.from("changed synthetic annotations")),
  );

  const historyPath = join(input.moduleRoot, history);
  await symlink(annotated, historyPath);
  const linked = invoke();
  assert.equal(linked.status, 2, linked.stdout + linked.stderr);
  const linkedReport = JSON.parse(linked.stdout);
  assert.match(
    linkedReport.candidates.find(
      (candidate: { path: string }) => candidate.path === history,
    )?.reason,
    /traverses a symbolic link/u,
  );
  assert.ok(linkedReport.inventory.gaps.includes(history));
  await rm(historyPath);

  // The same path may also be declared in a current source role. A free-text tutorial
  // role cannot make that declaration historical.
  map.units[0].source.tutorials[0].sources.push({
    file: history,
    locator: "whole file",
    role: "historical_reference",
  });
  await writeFile(sourceMap, JSON.stringify(map));
  const required = invoke();
  assert.equal(required.status, 2, required.stdout + required.stderr);
  assert.match(
    JSON.parse(required.stdout).unresolved.join(" "),
    /historical notes\.md/u,
  );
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
      "| Midterm A | 20% | unknown | a.md |",
      "| Midterm B | 20% | afternoon | b.md |",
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
