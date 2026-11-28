import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { prepareCheatsheet } from "../../src/cheatsheet/prepare.js";
import { readControlDocument } from "../../src/conformance/control-document.js";
import {
  encodeCanonicalJson,
  sha256,
} from "../../src/controls/canonical-json.js";
import { moduleHeadPath } from "../../src/controls/read-controls.js";
import { observeModuleImportDestinations } from "../../src/mounted/observe-module-import-destinations.js";
import { observeModuleImportStatus } from "../../src/mounted/observe-module-import-status.js";
import { validModuleControls } from "../fixtures/module-controls.js";
import { runCli } from "../support/run-cli.js";

test("selected imports, exercise and cheatsheet use immutable records over retained YAML and refuse damaged authority", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "selected-consumers-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const module = join(root, "Drive", "Modules", "Y2S1", "MH2100");
  const admin = join(module, "00 Module Admin");
  const stateRoot = join(root, "state");
  await mkdir(admin, { recursive: true });
  await mkdir(stateRoot);
  await mkdir(join(module, "SelectedImport"));
  await mkdir(join(module, "NTULearn"));
  const legacy = validModuleControls();
  await writeFile(join(admin, "00 Module Profile.md"), legacy.profile ?? "");
  await writeFile(
    join(admin, "10 Module Definition.yaml"),
    legacy.definition ?? "",
  );
  await writeFile(join(admin, "40 Source Map.yaml"), "units: {}\n");
  const definition = readControlDocument(
    (legacy.definition ?? "").replace(
      "    - {role: primary, destination: NTULearn, evidence: [course-site]}",
      "    - {role: primary, destination: NTULearn, evidence: [course-site]}\n    - {role: secondary, destination: SelectedImport, evidence: [course-site]}",
    ),
  );
  assert.ok("value" in definition);
  const record = async (kind: string, value: unknown) => {
    const bytes = Buffer.concat([
      encodeCanonicalJson({ kind, record: value, schemaVersion: 1 }),
      Buffer.from("\n"),
    ]);
    const digest = sha256(bytes);
    const path = join(
      module,
      ".academic-os",
      "module-records",
      kind,
      `${digest}.json`,
    );
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return { bytes, digest, path };
  };
  const def = await record("definition", definition.value);
  const map = await record("source-map", {
    units: ["10", "2"].map((unit) => ({
      unit,
      source: {
        topics: [`Selected ${unit}`],
        lectures: [`selected-${unit}.txt`],
        textbook: [],
        tutorials: [],
      },
    })),
    exercise_sets: [
      {
        block: "Selected Review",
        exercises: "1-2",
        units: ["10", "2"],
        sources: [
          { file: "selected-10.txt", locator: "1-2", role: "questions" },
        ],
      },
    ],
  });
  for (const unit of ["10", "2"])
    await writeFile(
      join(module, `selected-${unit}.txt`),
      `Synthetic selected ${unit}`,
    );
  const selector = join(admin, "01 Module Records.json");
  const selectorBytes = Buffer.concat([
    encodeCanonicalJson({
      identity: { code: "MH2100", academicYear: "2026-2027", semester: 1 },
      kind: "module-record-selector",
      records: {
        definition: def.digest,
        "source-map": map.digest,
        "task-register": null,
        "textbook-register": null,
      },
      schemaVersion: 1,
    }),
    Buffer.from("\n"),
  ]);
  const config = {
    driveMount: join(root, "Drive"),
    stateRoot,
    semester: "Y2S1",
    module: "MH2100",
    semesterRoots: { Y2S1: "Modules/Y2S1" },
  };
  const imports = () =>
    observeModuleImportStatus({
      config,
      observedAt: "2026-11-29T00:00:00Z",
      maxAgeHours: 36,
    });
  const destinations = () => observeModuleImportDestinations(config);
  const cheatsheet = () =>
    prepareCheatsheet({
      moduleRoot: module,
      moduleCode: "MH2100",
      assessment: "midterm",
    });
  const exercise = () =>
    runCli(
      "learning",
      "exercise",
      "--root",
      module,
      "--target",
      "Selected Review",
      "--json",
    );
  assert.deepEqual(
    (await imports()).roots.map(({ destination }) => destination),
    ["NTULearn"],
  );
  assert.equal((await exercise()).exitCode, 2);
  await writeFile(selector, selectorBytes);
  const observed = await imports();
  assert.deepEqual(
    observed.roots.map(({ destination }) => destination),
    ["NTULearn", "SelectedImport"],
  );
  assert.equal(
    observed.selectedControls?.selectorSha256,
    sha256(selectorBytes),
  );
  assert.deepEqual(
    observed.selectedControls?.records.find(
      ({ kind }) => kind === "definition",
    ),
    {
      kind: "definition",
      path: relative(module, def.path),
      sha256: def.digest,
    },
  );
  assert.deepEqual(
    (await destinations()).roots.map(({ destination }) => destination),
    ["NTULearn", "SelectedImport"],
  );
  const configPath = join(root, "configuration.json");
  await writeFile(
    configPath,
    JSON.stringify({
      driveMount: config.driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: { root: "Modules/Y2S1", status: "active", modules: ["MH2100"] },
      },
    }),
  );
  const status = await runCli(
    "imports",
    "status",
    "--config",
    configPath,
    "--json",
  );
  assert.equal(status.exitCode, 1, status.stdout);
  assert.deepEqual(
    JSON.parse(status.stdout).modules[0].selectedControls,
    observed.selectedControls,
  );
  const selected = await exercise();
  assert.equal(selected.exitCode, 0, selected.stdout);
  const selectedReport = JSON.parse(selected.stdout);
  assert.deepEqual(selectedReport.units, ["10", "2"]);
  assert.equal(selectedReport.sourceMapPath, relative(module, map.path));
  assert.equal(selectedReport.sourceMapSha256, map.digest);
  const prepared = await cheatsheet();
  assert.deepEqual(
    prepared.candidates.map(({ unit, path }) => [unit, path]),
    [
      ["10", "selected-10.txt"],
      ["2", "selected-2.txt"],
    ],
  );
  assert.deepEqual(
    prepared.controls.find(({ path }) => path === relative(module, map.path)),
    { path: relative(module, map.path), sha256: map.digest },
  );
  assert.ok(
    prepared.candidates.every(
      ({ availability }) => availability === "observed",
    ),
  );
  const helper = spawnSync(
    process.execPath,
    [
      resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs"),
      "prepare",
      "--module-root",
      module,
      "--module-code",
      "MH2100",
      "--assessment",
      "midterm",
    ],
    { encoding: "utf8", env: { ...process.env } },
  );
  assert.equal(helper.status, 0, helper.stdout + helper.stderr);
  assert.deepEqual(JSON.parse(helper.stdout), prepared);
  t.diagnostic(
    JSON.stringify({
      selectedControls: observed.selectedControls,
      destinations: observed.roots.map(({ destination }) => destination),
      exercise: {
        sourceMapPath: selectedReport.sourceMapPath,
        sourceMapSha256: selectedReport.sourceMapSha256,
        units: selectedReport.units,
      },
      cheatsheetCandidates: prepared.candidates.map(
        ({ unit, path, sha256 }) => ({ unit, path, sha256 }),
      ),
      shippedHelperMatches: true,
    }),
  );
  for (const defect of ["damaged", "competing", "missing"] as const) {
    if (defect === "damaged") await writeFile(map.path, "damaged\n");
    if (defect === "competing") {
      await writeFile(map.path, map.bytes);
      await writeFile(join(module, moduleHeadPath), "{}\n");
    }
    if (defect === "missing") {
      await rm(join(module, moduleHeadPath));
      await rm(map.path);
    }
    await assert.rejects(imports(), /Selected record|incompatible/u);
    await assert.rejects(destinations(), /Selected record|incompatible/u);
    await assert.rejects(cheatsheet(), /Selected record|incompatible/u);
    assert.equal((await exercise()).exitCode, 2, defect);
  }
  assert.equal(
    await readFile(join(admin, "10 Module Definition.yaml"), "utf8"),
    legacy.definition,
  );
  assert.equal(
    await readFile(join(admin, "40 Source Map.yaml"), "utf8"),
    "units: {}\n",
  );
});
