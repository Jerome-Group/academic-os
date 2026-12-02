import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { it } from "node:test";
import { validModuleControls } from "../fixtures/module-controls.js";
import {
  canonicalFixture,
  generationPath,
  headPath,
  moduleCode,
} from "../controls/fixtures.js";
import {
  contract9Fixture,
  known,
  moduleDataControls,
  moduleDataFixture,
  use,
} from "../controls/module-data-fixtures.js";
import {
  syntheticQuestion,
  verificationFixture,
} from "../controls/module-verification-fixtures.js";
import { recordSelectorPath } from "../../src/controls/authority-paths.js";
import {
  collidingSourceMaps,
  orderedSourceMap,
  orderedUnits,
  nativeObjectSourceMap,
  nativeObjectPaths,
  nativeObjectCandidates,
} from "../fixtures/source-map-identity.js";
import { prepareCheatsheet } from "../../src/cheatsheet/index.js";
import { sha256Bytes } from "../../src/checksum.js";
import {
  assertCheatsheetReleaseReady,
  validateCoverageCorrespondence,
} from "../../src/cheatsheet/evidence.js";
import type { CheatsheetManifest } from "../../src/cheatsheet/types.js";

it("scopes canonical reads and refuses stale generation inputs after scanning sources", async (t) => {
  const fixture = await mkdtemp(
    join(tmpdir(), "cheatsheet-canonical-readback-"),
  );
  try {
    const root = join(fixture, moduleCode);
    const helper = join(fixture, "cheatsheet-tool.mjs");
    await copyFile(
      resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"),
      helper,
    );
    const source = "20 Tutorials/Questions.pdf";
    const verification = ".academic-os/legacy/source.md";
    const unrelatedDirectory = "Unreadable custom folder";
    const unrelatedControl =
      ".academic-os/control-generations/retired/profile.json";
    const manifest = verificationFixture();
    const files = [
      ...manifest,
      { path: source, bytes: syntheticQuestion },
      { path: verification, bytes: syntheticQuestion },
      { path: unrelatedControl, bytes: Buffer.from("Retired control.") },
    ];
    for (const { path, bytes } of files) {
      const destination = join(root, path);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, bytes);
    }
    await mkdir(join(root, unrelatedDirectory));
    const preload = join(fixture, "ordinary-change.mjs");
    await writeFile(
      preload,
      `
      import fs from "node:fs";
      import fsp from "node:fs/promises";
      import { syncBuiltinESMExports } from "node:module";
      const { gap, unused, input, stale, operation } = process.env;
      function deny(fn, path) {
        return (first, ...rest) => {
          if (first === path) throw Object.assign(new Error("unreadable synthetic input"), { code: "EACCES" });
          return fn(first, ...rest);
        };
      }
      fsp.readdir = deny(fsp.readdir, gap);
      fsp.opendir = deny(fsp.opendir, gap);
      fsp.open = (function (open) {
        return (first, ...rest) => {
          if (first === unused) process.exit(72);
          return open(first, ...rest);
        };
      })(fsp.open);
      const createReadStream = fs.createReadStream;
      fs.createReadStream = (path, ...rest) => {
        const stream = createReadStream(path, ...rest);
        if (path === input && stale) stream.once("end", () => {
          if (operation === "remove") fs.unlinkSync(stale);
          else fs.appendFileSync(stale, " ");
        });
        return stream;
      };
      syncBuiltinESMExports();
    `,
    );
    const invoke = (path = "", operation = "") =>
      spawnSync(
        process.execPath,
        [
          "--import",
          preload,
          helper,
          "prepare",
          "--module-root",
          root,
          "--module-code",
          moduleCode,
          "--assessment",
          "Weekly quiz",
        ],
        {
          cwd: fixture,
          encoding: "utf8",
          env: {
            ...process.env,
            gap: path ? "" : join(root, unrelatedDirectory),
            input: join(root, source),
            unused: path ? "" : join(root, unrelatedControl),
            stale: path ? join(root, path) : "",
            operation,
          },
        },
      );
    await t.test(
      "keeps an unrelated unreadable folder as an inventory gap",
      () => {
        const stable = invoke();
        assert.equal(stable.status, 2, stable.stdout + stable.stderr);
        const result = JSON.parse(stable.stdout);
        assert.deepEqual(result.inventory.gaps, [unrelatedDirectory]);
        assert.equal(
          result.candidates[0]?.sha256,
          sha256Bytes(syntheticQuestion),
        );
      },
    );
    const profile = manifest.find(({ path }) => path.endsWith("/profile.json"));
    assert.ok(profile);
    for (const [path, operation] of [
      [generationPath, "remove"],
      [profile.path, "change"],
      [verification, "remove"],
    ] as const) {
      await t.test(`refuses same-head ${operation} at ${path}`, async () => {
        const original = await readFile(join(root, path));
        try {
          const stale = invoke(path, operation);
          assert.equal(stale.status, 1, stale.stdout + stale.stderr);
          assert.ok(
            JSON.parse(stale.stdout).error.message.includes(
              `input changed during preparation at ${path}`,
            ),
          );
        } finally {
          await writeFile(join(root, path), original);
        }
      });
    }
    const head = manifest.find(({ path }) => path === headPath);
    assert.ok(head);
    assert.deepEqual(await readFile(join(root, headPath)), head.bytes);
    assert.deepEqual(await readFile(join(root, source)), syntheticQuestion);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

it("prepares from a complete generated Contract 9 selection through the isolated shipped helper", async () => {
  const fixture = await mkdtemp(
    join(tmpdir(), "cheatsheet-canonical-preparation-"),
  );
  try {
    const root = join(fixture, moduleCode);
    const helper = join(fixture, "cheatsheet-tool.mjs");
    const shipped = resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs");
    await copyFile(shipped, helper);
    const files = contract9Fixture(
      moduleDataFixture(
        moduleDataControls().map((control) =>
          control.role === "source-map"
            ? {
                ...control,
                units: control.units.map((unit) =>
                  unit.id === "unit:2" ? { ...unit, lectures: [use()] } : unit,
                ),
              }
            : control,
        ),
      ),
    );
    const sourcePath = "20 Tutorials/Questions.pdf";
    const source = Buffer.from("Synthetic mapped source.");
    const retainedProfile = "00 Module Admin/00 Module Profile.md";
    const retainedDefinition = "00 Module Admin/10 Module Definition.yaml";
    const retainedMap = "00 Module Admin/40 Source Map.yaml";
    const stale = Buffer.from("Stale retained control evidence.");
    for (const { path, bytes } of [
      ...files,
      { path: sourcePath, bytes: source },
      { path: retainedProfile, bytes: stale },
      { path: retainedDefinition, bytes: stale },
      { path: retainedMap, bytes: stale },
    ]) {
      const dest = join(root, path);
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, bytes);
    }
    const input = { moduleRoot: root, moduleCode, assessment: "weekly quiz" };
    const invoke = () =>
      spawnSync(
        process.execPath,
        [
          helper,
          "prepare",
          "--module-root",
          root,
          "--module-code",
          moduleCode,
          "--assessment",
          input.assessment,
        ],
        { cwd: fixture, encoding: "utf8" },
      );
    const child = invoke();
    assert.equal(child.status, 2, child.stdout + child.stderr);
    const api = await prepareCheatsheet(input);
    assert.deepEqual(JSON.parse(child.stdout), api);
    assert.ok("canonicalControls" in api);
    assert.equal(api.status, "needs-choice");
    assert.deepEqual(api.module, {
      code: moduleCode,
      title: "Synthetic subject",
      academicYear: "2025-2026",
      semester: 1,
    });
    const expectedControls = files.map(({ path, bytes }) => ({
      path,
      sha256: sha256Bytes(bytes),
    }));
    assert.deepEqual(api.controls, expectedControls);
    assert.deepEqual(api.canonicalControls, {
      headPath,
      headSha256: expectedControls.find(({ path }) => path === headPath)
        ?.sha256,
      generationId: "g1",
      generationPath,
      generationSha256: expectedControls.find(
        ({ path }) => path === generationPath,
      )?.sha256,
      contractVersion: 9,
    });
    assert.equal(api.assessments[0]?.timing.kind, "unknown");
    assert.equal(api.context.scope[0]?.claim, "Synthetic subject scope");
    assert.deepEqual(api.unresolved, [
      "Assessment has explicit unknown or disputed facts; resolve those affecting scope or exam constraints.",
    ]);
    assert.deepEqual(
      api.candidates.map(
        ({
          unit,
          path,
          locator,
          role,
          missing,
          availability,
          sha256,
          sourceUse,
        }) => [
          unit,
          path,
          locator,
          role,
          missing,
          availability,
          sha256,
          sourceUse?.tutorialBlockId,
        ],
      ),
      [
        [
          "10",
          sourcePath,
          "pages 1-2",
          "questions",
          [],
          "observed",
          sha256Bytes(source),
          undefined,
        ],
        [
          "10",
          sourcePath,
          "pages 1-2",
          "questions",
          ["solutions: Not issued"],
          "observed",
          sha256Bytes(source),
          "tutorial-block:one",
        ],
        [
          "2",
          sourcePath,
          "pages 1-2",
          "questions",
          [],
          "observed",
          sha256Bytes(source),
          undefined,
        ],
      ],
    );
    assert.deepEqual(api.inventory, { unmappedFiles: [], gaps: [] });
    for (const { path, bytes } of files)
      assert.deepEqual(await readFile(join(root, path)), bytes);
    assert.deepEqual(await readFile(join(root, sourcePath)), source);
    for (const path of [retainedProfile, retainedDefinition, retainedMap])
      assert.deepEqual(await readFile(join(root, path)), stale);
    assert.deepEqual(await readFile(helper), await readFile(shipped));

    const complete = contract9Fixture(
      moduleDataFixture(
        moduleDataControls().map((control) =>
          control.role === "profile"
            ? {
                ...control,
                assessments: control.assessments.map((assessment) => ({
                  ...assessment,
                  weight: known("10%"),
                  timing: known("Week 6"),
                  coverage: known("Synthetic unit"),
                })),
              }
            : control,
        ),
      ),
    );
    for (const { path, bytes } of complete)
      await writeFile(join(root, path), bytes);
    const prepared = invoke();
    assert.equal(prepared.status, 0, prepared.stdout + prepared.stderr);
    assert.equal(JSON.parse(prepared.stdout).status, "context-discovered");

    const profile = complete.find(({ path }) => path.endsWith("/profile.json"));
    assert.ok(profile);
    await writeFile(join(root, profile.path), "{}\n");
    const malformed = invoke();
    assert.equal(malformed.status, 1, malformed.stdout + malformed.stderr);
    assert.match(malformed.stdout, /canonical-hash-mismatch/u);
    await writeFile(join(root, profile.path), profile.bytes);
    await writeFile(join(root, recordSelectorPath), "{}\n");
    const mixed = invoke();
    assert.equal(mixed.status, 1, mixed.stdout + mixed.stderr);
    assert.match(mixed.stdout, /Two incompatible Module control selectors/u);
    await rm(join(root, recordSelectorPath));
    for (const { path, bytes } of canonicalFixture())
      await writeFile(join(root, path), bytes);
    const incomplete = invoke();
    assert.equal(incomplete.status, 1, incomplete.stdout + incomplete.stderr);
    assert.match(
      incomplete.stdout,
      /requires a complete canonical Module control generation/u,
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

it("binds valid Unicode control bytes and refuses malformed Profile bytes through API and helper", async () => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-profile-utf8-"));
  try {
    const admin = join(root, "00 Module Admin");
    await mkdir(admin);
    const controls = validModuleControls();
    const profile = Buffer.from(
      `${controls.profile ?? ""}\n<!-- Unicode: α ∀ é -->\n`,
      "utf8",
    );
    await writeFile(join(admin, "00 Module Profile.md"), profile);
    await writeFile(
      join(admin, "10 Module Definition.yaml"),
      controls.definition ?? "",
    );
    await writeFile(
      join(admin, "40 Source Map.yaml"),
      "units:\n  Unit 1:\n    topics: [Synthetic]\n    lectures: [synthetic.txt]\n    textbook: []\n    tutorials: []\n",
    );
    await writeFile(join(root, "synthetic.txt"), "Synthetic source only.");
    const input = {
      moduleRoot: root,
      moduleCode: "MH2100",
      assessment: "midterm",
    };
    const invoke = () =>
      spawnSync(
        process.execPath,
        [
          resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"),
          "prepare",
          "--module-root",
          root,
          "--module-code",
          input.moduleCode,
          "--assessment",
          input.assessment,
        ],
        { encoding: "utf8" },
      );
    const valid = await prepareCheatsheet(input);
    assert.equal(
      valid.controls.find(({ path }) => path.endsWith("00 Module Profile.md"))
        ?.sha256,
      sha256Bytes(profile),
    );
    assert.equal(invoke().status, 0);
    await writeFile(
      join(admin, "00 Module Profile.md"),
      Buffer.concat([profile, Buffer.from([0xff])]),
    );
    await assert.rejects(prepareCheatsheet(input), /UTF-8/u);
    const rejected = invoke();
    assert.equal(rejected.status, 1);
    assert.match(rejected.stdout, /UTF-8/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

for (const mode of ["API", "shipped helper"] as const) {
  it(`retains both complete Date-merge and raw-alias payloads through ${mode}`, async () => {
    const root = await mkdtemp(join(tmpdir(), "cheatsheet-native-order-"));
    try {
      const admin = join(root, "00 Module Admin");
      await mkdir(admin);
      const controls = validModuleControls();
      await writeFile(
        join(admin, "00 Module Profile.md"),
        controls.profile ?? "",
      );
      await writeFile(
        join(admin, "10 Module Definition.yaml"),
        controls.definition ?? "",
      );
      await writeFile(join(admin, "40 Source Map.yaml"), nativeObjectSourceMap);
      for (const path of nativeObjectPaths)
        await writeFile(join(root, path), `synthetic ${path}`);
      const input = {
        moduleRoot: root,
        moduleCode: "MH2100",
        assessment: "midterm",
      };
      const api = await prepareCheatsheet(input);
      let result = api;
      if (mode === "shipped helper") {
        const child = spawnSync(
          process.execPath,
          [
            resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"),
            "prepare",
            "--module-root",
            root,
            "--module-code",
            input.moduleCode,
            "--assessment",
            input.assessment,
          ],
          { encoding: "utf8" },
        );
        assert.equal(child.status, 0, child.stdout + child.stderr);
        result = JSON.parse(child.stdout);
        assert.deepEqual(result, api);
      }
      assert.equal(result.status, "context-discovered");
      assert.ok(
        result.candidates.every(
          ({ availability, sha256 }) =>
            availability === "observed" && sha256?.length === 64,
        ),
      );
      assert.deepEqual(
        result.candidates.map(
          ({ unit, topics, path, locator, role, missing }) => ({
            unit,
            topics,
            path,
            locator,
            role,
            missing,
          }),
        ),
        nativeObjectCandidates,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it(`preserves mixed numeric and named Source Map declaration order through ${mode}`, async () => {
    const root = await mkdtemp(join(tmpdir(), "cheatsheet-unit-order-"));
    try {
      const admin = join(root, "00 Module Admin");
      await mkdir(admin);
      const controls = validModuleControls();
      await writeFile(
        join(admin, "00 Module Profile.md"),
        controls.profile ?? "",
      );
      await writeFile(
        join(admin, "10 Module Definition.yaml"),
        controls.definition ?? "",
      );
      await writeFile(join(admin, "40 Source Map.yaml"), orderedSourceMap);
      for (const [, label] of orderedUnits) {
        await writeFile(join(root, `${label}.md`), `${label} declared source`);
        await writeFile(
          join(root, `${label}-tutorial.md`),
          `${label} tutorial source`,
        );
      }
      const input = {
        moduleRoot: root,
        moduleCode: "MH2100",
        assessment: "midterm",
      };
      let result: Awaited<ReturnType<typeof prepareCheatsheet>>;
      if (mode === "API") result = await prepareCheatsheet(input);
      else {
        const child = spawnSync(
          process.execPath,
          [
            resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"),
            "prepare",
            "--module-root",
            root,
            "--module-code",
            "MH2100",
            "--assessment",
            "midterm",
          ],
          { encoding: "utf8" },
        );
        assert.equal(child.status, 0, child.stdout + child.stderr);
        result = JSON.parse(child.stdout);
      }
      assert.deepEqual(
        result.candidates.map(
          ({ unit, topics, path, locator, role, missing }) => ({
            unit,
            topics,
            path,
            locator,
            role,
            missing,
          }),
        ),
        orderedUnits.flatMap(([unit, label]) => [
          {
            unit,
            topics: [label],
            path: `${label}.md`,
            locator: "whole file",
            role: "lectures",
            missing: [],
          },
          {
            unit,
            topics: [label],
            path: `${label}-tutorial.md`,
            locator: `${label}-locator`,
            role: `${label}-role`,
            missing: [`${label}-missing`],
          },
        ]),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it(`refuses colliding Source Maps before reading candidate bodies through ${mode}`, async () => {
    const root = await mkdtemp(join(tmpdir(), "cheatsheet-unit-identity-"));
    try {
      const admin = join(root, "00 Module Admin");
      await mkdir(admin);
      const controls = validModuleControls();
      await writeFile(
        join(admin, "00 Module Profile.md"),
        controls.profile ?? "",
      );
      await writeFile(
        join(admin, "10 Module Definition.yaml"),
        controls.definition ?? "",
      );
      for (const source of collidingSourceMaps) {
        await writeFile(join(admin, "40 Source Map.yaml"), source);
        const input = {
          moduleRoot: root,
          moduleCode: "MH2100",
          assessment: "midterm",
        };
        if (mode === "API") {
          await assert.rejects(prepareCheatsheet(input), /YAML mapping keys/u);
        } else {
          const child = spawnSync(
            process.execPath,
            [
              resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"),
              "prepare",
              "--module-root",
              root,
              "--module-code",
              input.moduleCode,
              "--assessment",
              input.assessment,
            ],
            { encoding: "utf8" },
          );
          assert.equal(child.status, 1, child.stdout + child.stderr);
          const result = JSON.parse(child.stdout);
          assert.equal(result.status, "failed");
          assert.equal(result.error.code, "cheatsheet-operation-failed");
          assert.match(result.error.message, /YAML mapping keys/u);
          assert.equal(result.candidates, undefined);
        }
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

it("discovers synthetic MH2100 midterm with ordered provenance and detects changed/missing sources on repeated runs", async () => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-context-"));
  try {
    const admin = join(root, "00 Module Admin");
    await mkdir(admin);
    const controls = validModuleControls();
    await writeFile(
      join(admin, "10 Module Definition.yaml"),
      controls.definition ?? "",
    );
    await writeFile(
      join(admin, "00 Module Profile.md"),
      (controls.profile ?? "").replace(
        "Week 7 | NTULearn",
        "Week 7 | notice.md",
      ),
    );
    await writeFile(
      join(admin, "40 Source Map.yaml"),
      "units:\n  Unit 1:\n    topics: [Limits]\n    lectures: [lecture.md]\n    textbook: []\n    tutorials:\n      - block: A\n        exercises: Q1\n        sources:\n          - file: tutorial.md\n            locator: Q1\n            role: questions\n            missing: [official solution]\n",
    );
    await writeFile(join(root, "lecture.md"), "synthetic first source");
    await writeFile(join(root, "tutorial.md"), "synthetic question");
    const input = {
      moduleRoot: root,
      moduleCode: "MH2100",
      assessment: "midterm",
    };
    const first = await prepareCheatsheet(input);
    assert.equal(first.status, "context-discovered");
    assert.ok(!("canonicalControls" in first));
    assert.equal(first.assessments[0]?.Evidence, "notice.md");
    assert.deepEqual(
      first.candidates.map(({ path }) => path),
      ["lecture.md", "tutorial.md"],
    );
    assert.deepEqual(first.candidates[1]?.missing, ["official solution"]);
    for (const root of ["NTULearn", "ProviderMirror"]) {
      await writeFile(
        join(admin, "10 Module Definition.yaml"),
        (controls.definition ?? "").replace(
          "    - {role: primary, destination: NTULearn, evidence: [course-site]}",
          `    - {role: primary, destination: NTULearn, evidence: [course-site]}\n    - {role: supplementary, destination: ProviderMirror, evidence: [course-site]}`,
        ),
      );
      for (const { citation, status } of [
        ...[
          "Week 01/notice.md",
          "Announcements/Week 01/notice.md",
          "Course.md/child.md",
          "Last synced.md/child.md",
          "Course.md/",
          "Last synced.md/",
          "/Week 01/notice.md",
          "Announcements//",
          "/",
        ].map((interior) => ({
          citation: `${root}/${interior}`,
          status: "needs-choice",
        })),
        ...[
          root,
          `${root}/`,
          `${root}/Course.md`,
          `${root}/Last synced.md`,
          `${root}/Announcements`,
          `${root}/Announcements/`,
          "notice.md",
          "NTULearn assessment profile",
        ].map((citation) => ({ citation, status: "context-discovered" })),
      ]) {
        await writeFile(
          join(admin, "00 Module Profile.md"),
          (controls.profile ?? "").replace(
            "Week 7 | NTULearn",
            `Week 7 | ${citation}`,
          ),
        );
        const prepared = await prepareCheatsheet(input);
        assert.equal(prepared.status, status, citation);
        if (status === "needs-choice") {
          assert.match(prepared.unresolved.join(" "), /MF-PROFILE-002/u);
        }
        const shipped = spawnSync(
          process.execPath,
          [
            resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"),
            "prepare",
            "--module-root",
            input.moduleRoot,
            "--module-code",
            input.moduleCode,
            "--assessment",
            input.assessment,
          ],
          { encoding: "utf8" },
        );
        assert.equal(
          shipped.status,
          status === "needs-choice" ? 2 : 0,
          citation,
        );
        assert.deepEqual(JSON.parse(shipped.stdout), prepared, citation);
      }
    }
    await writeFile(
      join(admin, "10 Module Definition.yaml"),
      controls.definition ?? "",
    );
    await writeFile(
      join(admin, "00 Module Profile.md"),
      (controls.profile ?? "").replace(
        "Week 7 | NTULearn",
        "Week 7 | notice.md",
      ),
    );
    assert.deepEqual(await prepareCheatsheet(input), first);
    await writeFile(join(root, "lecture.md"), "synthetic changed source");
    assert.notEqual(
      (await prepareCheatsheet(input)).candidates[0]?.sha256,
      first.candidates[0]?.sha256,
    );
    await rm(join(root, "tutorial.md"));
    assert.equal((await prepareCheatsheet(input)).status, "needs-choice");
    await assert.rejects(
      prepareCheatsheet({ ...input, moduleCode: "MH9999" }),
      /identity/u,
    );
    await writeFile(
      join(admin, "00 Module Profile.md"),
      "## Assessment Structure\n| Component | Weight | Timing | Evidence |\n| --- | --- | --- | --- |\n| Midterm A | unknown | Week 6 | a.md |\n| Midterm B | 20% | Week 7 | b.md |\n",
    );
    const conflict = await prepareCheatsheet(input);
    assert.match(conflict.unresolved.join(" "), /2 Profile rows/u);
    assert.match(conflict.unresolved.join(" "), /unknown/u);
    await writeFile(
      join(admin, "10 Module Definition.yaml"),
      "module: {code: MH2100, title: Synthetic}\noffering: {academic_year: 2026-2027, semester: 1}\n",
    );
    const malformed = await prepareCheatsheet(input);
    assert.equal(malformed.status, "needs-choice");
    assert.match(malformed.unresolved.join(" "), /MF-DEFINITION-001/u);
    assert.match(malformed.unresolved.join(" "), /MF-PROFILE-001/u);
    await writeFile(
      join(admin, "10 Module Definition.yaml"),
      (controls.definition ?? "").replace(
        "contract_version: 8",
        "contract_version: 6",
      ),
    );
    await writeFile(
      join(admin, "00 Module Profile.md"),
      controls.profile ?? "",
    );
    const incompatible = await prepareCheatsheet(input);
    assert.equal(incompatible.status, "needs-choice");
    assert.match(incompatible.unresolved.join(" "), /contract_version/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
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
