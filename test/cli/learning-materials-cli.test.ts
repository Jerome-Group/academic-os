import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
import { join } from "node:path";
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
    join(moduleRoot, "00 Module Admin", "40 Source Map.json"),
    JSON.stringify({
      units: [
        {
          unit: "Week 02",
          source: {
            topics: ["Limits"],
            lectures: [
              "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_02.pdf",
              "10 Learning Materials/10 Lecture Materials/MH2100_Broken_Link.pdf",
            ],
            textbook: [],
            tutorials: [
              {
                block: "Block A",
                exercises: "Exercises 1-2",
                sources: [
                  {
                    file: "20 Tutorials/MH2100_Tutorial_02_Solutions.pdf",
                    locator: "solutions 1-2",
                    role: "solutions",
                    missing: ["Exercise 2"],
                  },
                ],
              },
            ],
          },
        },
      ],
    }),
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
      join(target.moduleRoot, "00 Module Admin", "40 Source Map.json"),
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
      /occurs more than once|Duplicate object key/u,
    );
  }
});

it("reports optional categories and exact gaps at the compiled learning CLI", async () => {
  const target = await fixture();
  await writeFile(
    join(target.moduleRoot, "00 Module Admin", "40 Source Map.json"),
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
  const bytes = await readFile(
    join(target.moduleRoot, "00 Module Admin/40 Source Map.json"),
  );
  assert.deepEqual(report.modules[0].sourceMap, {
    path: "00 Module Admin/40 Source Map.json",
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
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
    join(target.moduleRoot, "00 Module Admin", "40 Source Map.json"),
    "utf8",
  );
  await writeFile(
    join(target.moduleRoot, "00 Module Admin", "40 Source Map.json"),
    sourceMap
      .replace(
        ',"10 Learning Materials/10 Lecture Materials/MH2100_Broken_Link.pdf"',
        "",
      )
      .replace(',"missing":["Exercise 2"]', ""),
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
  await writeFile(join(outside, "40 Source Map.json"), '{"units":[]}');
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
