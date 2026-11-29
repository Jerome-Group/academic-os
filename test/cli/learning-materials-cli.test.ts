import type { LearningMaterialsReport } from "../../src/learning-materials/types.js";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, it } from "node:test";

import { inventoryDirectory } from "../../src/mounted/inventory-mounted-module.js";
import { runCli } from "../support/run-cli.js";
import {
  collidingSourceMaps,
  nativeObjectSourceMap,
  nativeObjectPaths,
  nativeObjectLearningUnits,
} from "../fixtures/source-map-identity.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

async function fixture(): Promise<{
  root: string;
  configPath: string;
  moduleRoot: string;
  stateRoot: string;
}> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-learning-materials-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const moduleRoot = join(driveMount, "Modules", "Y2S1", "MH2100");
  await mkdir(join(moduleRoot, "00 Module Admin"), { recursive: true });
  await mkdir(
    join(moduleRoot, "10 Learning Materials", "10 Lecture Materials"),
    {
      recursive: true,
    },
  );
  await mkdir(join(moduleRoot, "20 Tutorials"));
  await mkdir(stateRoot);
  await writeFile(
    join(moduleRoot, "00 Module Admin", "40 Source Map.yaml"),
    `units:
  Week 02:
    topics: [Limits]
    lectures:
      - 10 Learning Materials/10 Lecture Materials/MH2100_Lecture_02.pdf
      - 10 Learning Materials/10 Lecture Materials/MH2100_Broken_Link.pdf
    textbook: []
    tutorials:
      - block: Block A
        exercises: Exercises 1-2
        sources:
          - file: 20 Tutorials/MH2100_Tutorial_02_Solutions.pdf
            locator: solutions 1-2
            role: solutions
            missing: [Exercise 2]
`,
  );
  await writeFile(
    join(
      moduleRoot,
      "10 Learning Materials",
      "10 Lecture Materials",
      "MH2100_Lecture_02.pdf",
    ),
    "fixture",
  );
  await writeFile(
    join(moduleRoot, "20 Tutorials", "MH2100_Tutorial_02_Solutions.pdf"),
    "fixture",
  );
  const configPath = join(root, "academic-os.config.json");
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        driveMount,
        stateRoot,
        activeSemester: "Y2S1",
        semesters: {
          Y1S2: {
            root: "Modules/Y1S2",
            status: "past",
            modules: ["MH1100"],
          },
          Y2S1: {
            root: "Modules/Y2S1",
            status: "active",
            modules: ["MH2100"],
          },
        },
      },
      null,
      2,
    )}\n`,
  );
  return { root, configPath, moduleRoot, stateRoot };
}

it("reports colliding Source Maps as invalid with no units at the compiled CLI", async () => {
  const target = await fixture();
  for (const source of collidingSourceMaps) {
    await writeFile(
      join(target.moduleRoot, "00 Module Admin", "40 Source Map.yaml"),
      source,
    );
    const result = await runCli(
      "learning",
      "materials",
      "--config",
      target.configPath,
      "--json",
    );
    assert.notEqual(result.exitCode, 0, result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "invalid");
    assert.equal(report.modules[0]?.assessment.outcome, "invalid");
    assert.deepEqual(report.modules[0]?.assessment.units, []);
    assert.match(
      report.modules[0]?.assessment.problems.join(" "),
      /YAML mapping keys/u,
    );
  }
});

it("retains both complete Date-merge and raw-alias payloads at the compiled learning CLI", async () => {
  const target = await fixture();
  await writeFile(
    join(target.moduleRoot, "00 Module Admin", "40 Source Map.yaml"),
    nativeObjectSourceMap,
  );
  for (const path of nativeObjectPaths)
    await writeFile(join(target.moduleRoot, path), `synthetic ${path}`);
  const result = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
    "--json",
  );
  assert.equal(result.exitCode, 1, result.stdout + result.stderr);
  const assessment = JSON.parse(result.stdout).modules[0].assessment;
  assert.equal(assessment.outcome, "gaps");
  assert.deepEqual(assessment.units, nativeObjectLearningUnits);
  assert.deepEqual(assessment.missingFiles, []);
  assert.deepEqual(assessment.summary, {
    units: 2,
    references: 14,
    available: 14,
    missing: 0,
    nonFiles: 0,
    unavailable: 0,
    declaredMissing: 2,
    emptyUnits: 0,
  });
});

it("reports study-source gaps in human and JSON output without writing", async () => {
  const target = await fixture();
  const before = await inventoryDirectory(target.moduleRoot);
  const stateBefore = await readdir(target.stateRoot);

  const json = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
    "--json",
  );
  const human = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
  );

  assert.equal(json.exitCode, 1);
  assert.equal(human.exitCode, 1);
  const report = JSON.parse(json.stdout);
  assert.equal(report.outcome, "gaps");
  assert.deepEqual(report.selection.excluded, [
    { semester: "Y1S2", module: "MH1100", reason: "past" },
  ]);
  assert.deepEqual(report.modules[0].assessment.missingFiles, [
    "10 Learning Materials/10 Lecture Materials/MH2100_Broken_Link.pdf",
  ]);
  assert.deepEqual(report.modules[0].assessment.declaredTutorialGaps, [
    {
      unit: "Week 02",
      block: "Block A",
      file: "20 Tutorials/MH2100_Tutorial_02_Solutions.pdf",
      role: "solutions",
      missing: ["Exercise 2"],
    },
  ]);
  assert.match(human.stdout, /Week 02: gaps/u);
  assert.match(human.stdout, /MH2100_Broken_Link\.pdf — missing/u);
  assert.match(human.stdout, /Exercise 2/u);
  assert.deepEqual(await inventoryDirectory(target.moduleRoot), before);
  assert.deepEqual(await readdir(target.stateRoot), stateBefore);
});

it("refuses to certify available materials for an empty active cohort", async () => {
  const target = await fixture();
  const config = JSON.parse(await readFile(target.configPath, "utf8"));
  config.semesters.Y2S1.modules = [];
  await writeFile(target.configPath, JSON.stringify(config));
  const before = await inventoryDirectory(target.moduleRoot);
  const stateBefore = await readdir(target.stateRoot);
  const json = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
    "--json",
  );
  const human = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
  );

  assert.equal(json.exitCode, 2, json.stdout);
  assert.equal(human.exitCode, 2, human.stdout);
  const report = JSON.parse(json.stdout);
  assert.equal(report.outcome, "incomplete");
  assert.deepEqual(report.modules, []);
  assert.deepEqual(report.selection, {
    included: [],
    excluded: [{ semester: "Y1S2", module: "MH1100", reason: "past" }],
    unresolved: [],
  });
  assert.match(human.stdout, /Learning materials Y2S1: incomplete/u);
  assert.match(human.stdout, /Included: none/u);
  assert.deepEqual(await inventoryDirectory(target.moduleRoot), before);
  assert.deepEqual(await readdir(target.stateRoot), stateBefore);
});

it("retains a healthy sibling when another target is unavailable", async () => {
  const target = await fixture();
  const sourceMap = await readFile(
    join(target.moduleRoot, "00 Module Admin", "40 Source Map.yaml"),
    "utf8",
  );
  await writeFile(
    join(target.moduleRoot, "00 Module Admin", "40 Source Map.yaml"),
    sourceMap
      .replace(
        "      - 10 Learning Materials/10 Lecture Materials/MH2100_Broken_Link.pdf\n",
        "",
      )
      .replace("            missing: [Exercise 2]\n", ""),
  );
  const healthy = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
    "--json",
  );
  assert.equal(healthy.exitCode, 0);
  assert.equal(JSON.parse(healthy.stdout).outcome, "available");

  const config = JSON.parse(await readFile(target.configPath, "utf8"));
  config.semesters.Y2S1.modules.push("MH2101");
  await writeFile(target.configPath, `${JSON.stringify(config, null, 2)}\n`);

  const result = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
    "--json",
  );

  assert.equal(result.exitCode, 2);
  const report = JSON.parse(result.stdout);
  assert.equal(report.outcome, "incomplete");
  assert.deepEqual(
    report.modules.map(
      ({
        module,
        outcome,
      }: {
        module: { module: string };
        outcome: string;
      }) => [module.module, outcome],
    ),
    [
      ["MH2100", "available"],
      ["MH2101", "incomplete"],
    ],
  );
  assert.equal(report.selection.unresolved[0].module, "MH2101");
});

it("does not follow a Source Map through a symlinked ancestor", async () => {
  const target = await fixture();
  const admin = join(target.moduleRoot, "00 Module Admin");
  const outside = join(target.root, "outside");
  await mkdir(outside);
  await writeFile(join(outside, "40 Source Map.yaml"), "units: {}\n");
  await rm(admin, { recursive: true });
  await symlink(outside, admin);

  const result = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
    "--json",
  );

  assert.equal(result.exitCode, 2);
  const module = JSON.parse(result.stdout).modules[0];
  assert.equal(module.outcome, "invalid");
  assert.match(module.assessment.problems[0], /No readable control/u);
});

it("reads YAML-free selected Source Maps in exact order and isolates missing, absent and corrupt records", async () => {
  const root = await mkdtemp(join(tmpdir(), "learning-selected-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive"),
    stateRoot = join(root, "State"),
    semesterRoot = join(driveMount, "Modules/Y2S1");
  await mkdir(stateRoot);
  const { validModuleControls } = await import(
    "../fixtures/module-controls.js"
  );
  const { projectModuleRecord } = await import(
    "../../src/migration/module-records.js"
  );
  const { line } = await import(
    "../../src/migration/record-activation-plan.js"
  );
  const { sha256 } = await import("../../src/controls/canonical-json.js");
  const paths = new Map<
    string,
    { root: string; sourceMap: string | null; selector: Buffer }
  >();
  const available = "10 Learning Materials/10 Lecture Materials/available.pdf",
    missing = "20 Tutorials/missing.pdf";
  for (const code of ["MH2100", "MH2101", "MH2102", "MH2103"]) {
    const moduleRoot = join(semesterRoot, code);
    await mkdir(join(moduleRoot, "00 Module Admin"), { recursive: true });
    await mkdir(
      join(moduleRoot, "10 Learning Materials/10 Lecture Materials"),
      { recursive: true },
    );
    await writeFile(join(moduleRoot, available), "fixture source");
    const definition = projectModuleRecord(
      "definition",
      code,
      Buffer.from(
        (validModuleControls().definition ?? "").replaceAll("MH2100", code),
      ),
    );
    assert.equal(definition.outcome, "projected");
    if (definition.outcome !== "projected") throw Error("definition fixture");
    const definitionHash = sha256(definition.bytes);
    const definitionPath = join(
      moduleRoot,
      `.academic-os/module-records/definition/${definitionHash}.json`,
    );
    await mkdir(join(moduleRoot, ".academic-os/module-records/definition"), {
      recursive: true,
    });
    await writeFile(definitionPath, definition.bytes);
    let sourceMap: string | null = null;
    if (code !== "MH2102") {
      const units = (code === "MH2100" ? ["10", "2"] : ["10"]).map(
        (unit, index) => ({
          unit,
          source: {
            topics: [`Unit ${unit}`],
            lectures: [index === 0 ? available : missing],
            textbook: [],
            tutorials: [],
          },
        }),
      );
      const bytes = line({
        schemaVersion: 1,
        kind: "source-map",
        record: { units },
      });
      const digest = sha256(bytes);
      sourceMap = `.academic-os/module-records/source-map/${digest}.json`;
      await mkdir(join(moduleRoot, ".academic-os/module-records/source-map"), {
        recursive: true,
      });
      await writeFile(
        join(moduleRoot, sourceMap),
        code === "MH2103" ? "{}\n" : bytes,
      );
    }
    const selector = line({
      kind: "module-record-selector",
      schemaVersion: 1,
      identity: { code, academicYear: "2026-2027", semester: 1 },
      records: {
        definition: definitionHash,
        "source-map": sourceMap?.split("/").at(-1)?.slice(0, -5) ?? null,
        "task-register": null,
        "textbook-register": null,
      },
    });
    await writeFile(
      join(moduleRoot, "00 Module Admin/01 Module Records.json"),
      selector,
    );
    paths.set(code, { root: moduleRoot, sourceMap, selector });
  }
  const config = join(root, "config.json");
  await writeFile(
    config,
    JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: {
          root: "Modules/Y2S1",
          status: "active",
          modules: [...paths.keys()],
        },
      },
    }),
  );
  const run = async (): Promise<LearningMaterialsReport> => {
    const result = await runCli(
      "learning",
      "materials",
      "--config",
      config,
      "--json",
    );
    assert.equal(result.exitCode, 2, result.stdout + result.stderr);
    return JSON.parse(result.stdout);
  };
  const report = await run();
  const modules = new Map(
    report.modules.map((entry) => [entry.module.module, entry]),
  );
  const ordered = modules.get("MH2100");
  assert.ok(ordered?.assessment);
  assert.ok(ordered.sourceMap?.record);
  assert.equal(ordered.outcome, "gaps");
  assert.deepEqual(
    ordered.assessment.units.map((unit) => unit.unit),
    ["10", "2"],
  );
  assert.equal(ordered.assessment.summary.available, 1);
  assert.deepEqual(ordered.assessment.missingFiles, [missing]);
  assert.equal(ordered.sourceMap.kind, "selected");
  assert.equal(ordered.sourceMap.record.path, paths.get("MH2100")?.sourceMap);
  const exact = paths.get("MH2100");
  assert.ok(exact?.sourceMap);
  assert.equal(
    ordered.sourceMap.record.sha256,
    sha256(await readFile(join(exact.root, exact.sourceMap))),
  );
  assert.equal(
    ordered.sourceMap.selectorSha256,
    sha256(paths.get("MH2100")?.selector ?? Buffer.alloc(0)),
  );
  assert.equal(modules.get("MH2101")?.outcome, "available");
  assert.equal(modules.get("MH2102")?.outcome, "invalid");
  assert.equal(modules.get("MH2102")?.sourceMap?.record, null);
  assert.equal(modules.get("MH2103")?.outcome, "incomplete");
  assert.equal(modules.get("MH2103")?.error?.code, "invalid-target");
  const absent = paths.get("MH2102");
  assert.ok(absent);
  await writeFile(
    join(absent.root, "00 Module Admin/40 Source Map.yaml"),
    "units: {legacy: {topics: [Wrong], lectures: [], textbook: [], tutorials: []}}\n",
  );
  const human = await runCli("learning", "materials", "--config", config);
  assert.equal(human.exitCode, 2, human.stdout + human.stderr);
  assert.ok(
    human.stdout.includes(
      `${ordered.sourceMap.record.path}; SHA256 ${ordered.sourceMap.record.sha256}`,
    ),
  );
  assert.ok(human.stdout.includes("Source Map: absent"));
  const repeated = await run();
  assert.deepEqual(repeated.modules, report.modules);
  for (const entry of paths.values())
    assert.deepEqual(
      await readFile(
        join(entry.root, "00 Module Admin/01 Module Records.json"),
      ),
      entry.selector,
    );
});

it("refuses a valid unsupported native authority instead of borrowing its legacy Source Map", async () => {
  const target = await fixture();
  const { canonicalFixture } = await import("../controls/fixtures.js");
  for (const file of canonicalFixture({
    head: { moduleCode: "MH2100" },
    generation: { moduleCode: "MH2100" },
    identity: { moduleCode: "MH2100" },
  })) {
    await mkdir(dirname(join(target.moduleRoot, file.path)), {
      recursive: true,
    });
    await writeFile(join(target.moduleRoot, file.path), file.bytes);
  }
  const result = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
    "--json",
  );
  assert.equal(result.exitCode, 2, result.stdout);
  const report: LearningMaterialsReport = JSON.parse(result.stdout);
  assert.equal(report.modules[0]?.outcome, "incomplete");
  assert.equal(report.modules[0]?.error?.code, "invalid-target");
  assert.match(
    report.modules[0]?.error?.message ?? "",
    /native control authority/u,
  );
  assert.equal(report.modules[0]?.assessment, undefined);
});
