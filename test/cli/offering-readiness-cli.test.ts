import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, it } from "node:test";

import type { AcademicConfig } from "../../src/config/index.js";
import { moduleControlPaths } from "../../src/conformance/control-paths.js";
import { observeImports } from "../../src/imports/observe.js";
import type { OfferingReadinessReport } from "../../src/offering/readiness.js";
import {
  attachment,
  type Course,
  changeJson,
  publishFixture,
} from "../fixtures/imports.js";
import {
  moduleControlContents,
  validModuleControls,
} from "../fixtures/module-controls.js";
import {
  collidingSourceMaps,
  nativeObjectLearningUnits,
  nativeObjectPaths,
  nativeObjectSourceMap,
} from "../fixtures/source-map-identity.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots
      .splice(0)
      .map((root) => rm(root, { recursive: true, force: true })),
  );
});

async function fixture(modules = ["MH2100"]) {
  const root = await mkdtemp(join(tmpdir(), "academic-os-readiness-"));
  temporaryRoots.push(root);
  const config: AcademicConfig = {
    driveMount: join(root, "Drive"),
    stateRoot: join(root, "State"),
    activeSemester: "Y2S1",
    semesters: {
      Y1S2: { root: "Modules/Y1S2", status: "past", modules: ["MH1100"] },
      Y2S1: { root: "Modules/Y2S1", status: "active", modules },
      Y2S2: { root: "Modules/Y2S2", status: "future", modules: ["MH2200"] },
    },
  };
  await mkdir(config.driveMount);
  await mkdir(config.stateRoot);
  await writeFile(
    join(config.stateRoot, "retained-evidence.json"),
    '{"fixture":"must remain unchanged"}\n',
  );
  const configPath = join(root, "academic-os.config.json");
  await writeFile(configPath, JSON.stringify(config));
  const moduleRoot = (code = "MH2100") =>
    join(config.driveMount, "Modules/Y2S1", code);
  for (const code of modules) {
    const controls = validModuleControls();
    controls.taskRegister = JSON.stringify({
      list_id: "synthetic-list",
      tasks: [],
    });
    controls.sourceMap = JSON.stringify({
      units: ["10", "02"].map((week, i) => ({
        unit: `Week ${week}`,
        source: {
          topics: [i ? "Limits" : "Integration"],
          lectures: [
            "10 Learning Materials/10 Lecture Materials/" +
              code +
              "_Lecture_" +
              week +
              ".pdf",
          ],
          textbook: [],
          tutorials: [],
        },
      })),
    });
    for (const [path, source] of moduleControlContents(controls)) {
      await mkdir(dirname(join(moduleRoot(code), path)), { recursive: true });
      await writeFile(
        join(moduleRoot(code), path),
        source.replaceAll("MH2100", code),
      );
    }
    const lectures = join(
      moduleRoot(code),
      "10 Learning Materials/10 Lecture Materials",
    );
    await mkdir(lectures, { recursive: true });
    for (const unit of ["10", "02"])
      await writeFile(
        join(lectures, `${code}_Lecture_${unit}.pdf`),
        "synthetic source",
      );
  }
  const courses = modules.map((code) => ({
    key: code,
    courseId: code,
    module: "Y2S1/" + code,
    destination: join(config.stateRoot, "library", code),
  }));
  const publish = (
    results: Parameters<typeof publishFixture>[3] = [],
    now = new Date(),
  ) => publishFixture(config, configPath, courses, results, now);
  if (modules.length) await publish();
  return { root, config, configPath, moduleRoot, publish };
}

it("retains invalid learning evidence for colliding identities in readiness", async () => {
  const target = await fixture();
  for (const source of collidingSourceMaps) {
    await writeFile(
      join(target.moduleRoot(), moduleControlPaths.sourceMap),
      source,
    );
    const result = await run(target);
    assert.notEqual(result.exitCode, 0, result.stdout);
    const module = firstModule(JSON.parse(result.stdout));
    assert.notEqual(module.outcome, "ready");
    assert.equal(module.checks.learningMaterials.kind, "observed");
    if (module.checks.learningMaterials.kind === "observed") {
      assert.equal(module.checks.learningMaterials.evidence.outcome, "invalid");
      assert.deepEqual(module.checks.learningMaterials.evidence.units, []);
      assert.match(
        module.checks.learningMaterials.evidence.problems.join(" "),
        /repeated|duplicate|more than once|unique|appears twice/iu,
      );
    }
  }
});

it("retains ordered complete unit payloads in compiled readiness evidence", async () => {
  const target = await fixture();
  await writeFile(
    join(target.moduleRoot(), moduleControlPaths.sourceMap),
    nativeObjectSourceMap,
  );
  for (const path of nativeObjectPaths)
    await writeFile(join(target.moduleRoot(), path), `synthetic ${path}`);
  const result = await run(target);
  assert.equal(result.exitCode, 1, result.stdout + result.stderr);
  const learning = firstModule(JSON.parse(result.stdout)).checks
    .learningMaterials;
  assert.equal(learning.kind, "observed");
  if (learning.kind === "observed") {
    assert.equal(learning.evidence.outcome, "gaps");
    assert.deepEqual(learning.evidence.units, nativeObjectLearningUnits);
    assert.deepEqual(learning.evidence.missingFiles, []);
    assert.equal(learning.evidence.summary.references, 14);
    assert.equal(learning.evidence.summary.declaredMissing, 2);
  }
});

it("reports a shared exercise gap once across its ordered unit scope", async () => {
  const target = await fixture();
  const file = "Review_Questions.pdf";
  const units = ["Week 02", "Week 10"];
  const source = { file, locator: "Questions 1-3", role: "questions" };
  const set = { block: "Review I", exercises: "1-3", units };
  const sourceMap = join(target.moduleRoot(), moduleControlPaths.sourceMap);
  const writeMap = (missing?: string[]) =>
    writeFile(
      sourceMap,
      JSON.stringify({
        units: [...units].reverse().map((unit) => ({
          unit,
          source: { topics: [unit], lectures: [], textbook: [], tutorials: [] },
        })),
        exercise_sets: [
          { ...set, sources: [missing ? { ...source, missing } : source] },
        ],
      }),
    );

  await writeFile(join(target.moduleRoot(), file), "synthetic questions");
  await writeMap();
  const available = await run(target);
  assert.equal(available.exitCode, 0, available.stdout + available.stderr);

  const missing = ["Question 2", "Question 3"];
  await writeMap(missing);
  const gaps = await run(target);
  assert.equal(gaps.exitCode, 1, gaps.stdout + gaps.stderr);
  const learning = firstModule(JSON.parse(gaps.stdout)).checks
    .learningMaterials;
  assert.equal(learning.kind, "observed");
  assert.equal(learning.status, "attention");
  assert.equal(learning.evidence.outcome, "gaps");
  assert.deepEqual(
    learning.evidence.units.map(({ unit, status }) => [unit, status]),
    [
      ["Week 10", "gaps"],
      ["Week 02", "gaps"],
    ],
  );
  assert.deepEqual(learning.evidence.exerciseSets, [
    {
      ...set,
      sources: [
        {
          ...source,
          category: "exercise_sets",
          availability: "available",
          declaredMissing: missing,
        },
      ],
    },
  ]);
  assert.deepEqual(learning.evidence.declaredExerciseSetGaps, [
    { ...set, ...source, missing },
  ]);
  assert.deepEqual(learning.evidence.emptyUnits, []);
  assert.equal(learning.evidence.summary.references, 1);
  assert.equal(learning.evidence.summary.available, 1);
  assert.equal(learning.evidence.summary.declaredMissing, 2);
  const human = await run(target, []);
  assert.match(
    human.stdout,
    /Exercise set gap Review I \(Week 02, Week 10\)\/Review_Questions\.pdf: Question 2, Question 3/u,
  );
  const materials = await runCli(
    "learning",
    "materials",
    "--config",
    target.configPath,
  );
  assert.equal(materials.exitCode, 1, materials.stdout + materials.stderr);
  assert.match(
    materials.stdout,
    /Exercise set Review I \(Week 02, Week 10\): 1-3/u,
  );
  assert.match(
    materials.stdout,
    /questions: Review_Questions\.pdf \(Questions 1-3\) — available/u,
  );
  assert.match(materials.stdout, /Declared exercise set gap: Review I/u);
});

async function snapshot(root: string, prefix = ""): Promise<unknown[]> {
  const entries: unknown[] = [];
  for (const name of (await readdir(root)).sort()) {
    const path = join(root, name);
    const relative = prefix === "" ? name : `${prefix}/${name}`;
    const metadata = await lstat(path);
    const kind = metadata.isSymbolicLink()
      ? "symlink"
      : metadata.isDirectory()
        ? "directory"
        : "file";
    entries.push({
      path: relative,
      kind,
      mode: metadata.mode,
      modifiedAt: metadata.mtimeMs,
      contents:
        kind === "file"
          ? createHash("sha256")
              .update(await readFile(path))
              .digest("hex")
          : kind === "symlink"
            ? await readlink(path)
            : null,
    });
    if (kind === "directory") entries.push(...(await snapshot(path, relative)));
  }
  return entries;
}

async function run(
  target: Awaited<ReturnType<typeof fixture>>,
  options: string[] = ["--json"],
) {
  const before = await snapshot(target.root);
  const result = await runCliWithEnvironment(
    {
      GOOGLE_APPLICATION_CREDENTIALS: join(
        target.root,
        "no-google-credentials.json",
      ),
    },
    "offering",
    "readiness",
    "--config",
    target.configPath,
    ...options,
  );
  assert.deepEqual(
    await snapshot(target.root),
    before,
    "mounted files, private state and configuration remain unchanged",
  );
  return result;
}

function firstModule(report: OfferingReadinessReport) {
  const module = report.modules[0];
  assert.ok(module);
  return module;
}

it("groups ready local evidence without Google credentials and preserves selection and unit order", async () => {
  const target = await fixture();
  const result = await run(target);
  assert.equal(result.exitCode, 0, result.stdout + result.stderr);
  const report: OfferingReadinessReport = JSON.parse(result.stdout);
  assert.equal(report.outcome, "ready");
  assert.equal(report.evidence, "local-only");
  assert.deepEqual(report.unverified, [
    "live Google access",
    "task freshness",
    "learning mastery",
  ]);
  assert.deepEqual(report.groups, {
    ready: [{ semester: "Y2S1", module: "MH2100" }],
    attention: [],
    unobserved: [],
  });
  assert.deepEqual(report.selection.excluded, [
    { semester: "Y1S2", module: "MH1100", reason: "past" },
    { semester: "Y2S2", module: "MH2200", reason: "future" },
  ]);
  const module = firstModule(report);
  assert.deepEqual(
    Object.values(module.checks).map(({ status }) => status),
    ["ready", "ready", "ready", "ready"],
  );
  assert.equal(module.checks.tasks.kind, "observed");
  if (module.checks.tasks.kind === "observed")
    assert.deepEqual(module.checks.tasks.evidence.binding, "bound");
  assert.equal(module.checks.learningMaterials.kind, "observed");
  if (module.checks.learningMaterials.kind === "observed")
    assert.deepEqual(
      module.checks.learningMaterials.evidence.units.map(({ unit }) => unit),
      ["Week 10", "Week 02"],
    );
  const human = await run(target, []);
  assert.equal(human.exitCode, 0);
  assert.match(human.stdout, /ready: Y2S1\/MH2100/u);
  assert.match(
    human.stdout,
    /unverified: live Google access, task freshness, learning mastery/u,
  );
});

it("keeps simultaneous control, import, material and binding findings with existing action IDs", async () => {
  const target = await fixture();
  await writeFile(
    join(target.moduleRoot(), "AGENTS.md"),
    "stale pinned copy\n",
  );
  await writeFile(
    join(target.moduleRoot(), moduleControlPaths.taskRegister),
    '{"tasks":[]}',
  );
  await target.publish([], new Date(Date.now() - 48 * 3600000));
  await rm(
    join(
      target.moduleRoot(),
      "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_02.pdf",
    ),
  );
  const result = await run(target);
  assert.equal(result.exitCode, 1, result.stdout);
  const report: OfferingReadinessReport = JSON.parse(result.stdout);
  const module = firstModule(report);
  assert.equal(report.outcome, "attention");
  assert.equal(module.checks.imports.kind, "observed");
  if (module.checks.imports.kind === "observed")
    assert.match(
      module.checks.imports.evidence[0]?.status ?? "",
      /^(missed|pending)$/u,
    );
  assert.ok(
    Object.values(module.checks).every(({ status }) => status === "attention"),
  );
  assert.deepEqual(
    module.nextActions.map(({ command }) => command),
    [
      "audit",
      "pinned refresh",
      "imports status",
      "learning materials",
      "tasks provision",
    ],
  );
  assert.equal(module.checks.learningMaterials.kind, "observed");
  if (module.checks.learningMaterials.kind === "observed")
    assert.deepEqual(module.checks.learningMaterials.evidence.missingFiles, [
      "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_02.pdf",
    ]);
  const human = await run(target, []);
  assert.equal(human.exitCode, 1);
  for (const expression of [
    /controls: attention/u,
    /MH2100: (missed|pending)/u,
    /Week 02: gaps/u,
    /Tasks unbound/u,
    /Suggested tasks provision/u,
  ])
    assert.match(human.stdout, expression);
});

it("retains healthy siblings when missing or unreadable Modules are unobserved", async () => {
  const target = await fixture();
  const active = target.config.semesters.Y2S1;
  assert.ok(active);
  active.modules.push("MH2101");
  await writeFile(target.configPath, JSON.stringify(target.config));
  const result = await run(target);
  assert.equal(result.exitCode, 2);
  const report: OfferingReadinessReport = JSON.parse(result.stdout);
  assert.deepEqual(
    report.modules.map(({ outcome }) => outcome),
    ["ready", "unobserved"],
  );
  assert.equal(report.groups.ready[0]?.module, "MH2100");
  assert.equal(report.groups.unobserved[0]?.module, "MH2101");
  await writeFile(
    join(target.moduleRoot(), moduleControlPaths.sourceMap),
    Buffer.from([0xff]),
  );
  const unreadable: OfferingReadinessReport = JSON.parse(
    (await run(target)).stdout,
  );
  const module = firstModule(unreadable);
  assert.equal(module.checks.controls.kind, "unavailable");
  assert.equal(module.checks.learningMaterials.kind, "unavailable");
  assert.equal(module.checks.tasks.kind, "unavailable");
  assert.equal(module.checks.imports.status, "ready");
});

it("reports known control decisions as attention while retaining the other ready checks", async () => {
  const target = await fixture();
  const profilePath = join(target.moduleRoot(), moduleControlPaths.profile);
  const profile = await readFile(profilePath, "utf8");
  await writeFile(
    profilePath,
    profile.replace(
      "| Semester | 1 | Definition |",
      "| Semester | 2 | Definition |",
    ),
  );
  const result = await run(target);
  assert.equal(result.exitCode, 1, result.stdout);
  const module = firstModule(JSON.parse(result.stdout));
  assert.equal(module.outcome, "attention");
  assert.equal(module.checks.controls.status, "attention");
  assert.equal(module.checks.controls.kind, "observed");
  if (module.checks.controls.kind === "observed")
    assert.ok(
      module.checks.controls.evidence.findings.some(
        ({ ruleId, status }) =>
          ruleId === "MF-PROFILE-003" && status === "requires-decision",
      ),
    );
  assert.equal(module.checks.imports.status, "ready");
  assert.equal(module.checks.learningMaterials.status, "ready");
  assert.equal(module.checks.tasks.status, "ready");
});

it("keeps malformed Source Maps independent of unbound Tasks and failed imports", async () => {
  const target = await fixture();
  await writeFile(
    join(target.moduleRoot(), moduleControlPaths.sourceMap),
    "units: [\n",
  );
  await writeFile(
    join(target.moduleRoot(), moduleControlPaths.taskRegister),
    '{"list_id":null,"tasks":[]}',
  );
  await target.publish(["failed"]);
  const result = await run(target);
  assert.equal(result.exitCode, 2);
  const module = firstModule(JSON.parse(result.stdout));
  assert.equal(module.outcome, "unobserved");
  assert.equal(module.checks.learningMaterials.status, "unobserved");
  assert.equal(module.checks.tasks.status, "attention");
  assert.equal(module.checks.imports.status, "attention");
  assert.ok(
    module.nextActions.some(({ command }) => command === "tasks provision"),
  );
});

it("validates the complete Task Register before accepting a local list ID", async () => {
  const target = await fixture();
  for (const source of [
    '{"list_id":"synthetic-list"}',
    '{"list_id":"synthetic-list","tasks":[{"title":"invalid","status":"invented"}]}',
    '{"list_id":"  ","tasks":[]}',
    '{"list_id":42,"tasks":[]}',
  ]) {
    await writeFile(
      join(target.moduleRoot(), moduleControlPaths.taskRegister),
      source,
    );
    const result = await run(target);
    assert.equal(result.exitCode, 2, source);
    const module = firstModule(JSON.parse(result.stdout));
    assert.equal(module.checks.tasks.status, "unobserved");
    assert.equal(module.checks.tasks.kind, "observed");
    if (module.checks.tasks.kind === "observed") {
      assert.equal(module.checks.tasks.evidence.binding, "invalid");
      assert.equal(module.checks.tasks.evidence.validation.status, "fail");
    }
    assert.equal(module.checks.imports.status, "ready");
    assert.equal(module.checks.learningMaterials.status, "ready");
  }
  await rm(join(target.moduleRoot(), moduleControlPaths.taskRegister));
  assert.equal(
    firstModule(JSON.parse((await run(target)).stdout)).checks.tasks.status,
    "unobserved",
  );
});

it("accepts explicit exclusions without treating an unknown route as excluded", async () => {
  const target = await fixture(["MH2100", "MH2101"]);
  const courses = ["MH2100", "MH2101"].map((code) => ({
    key: code,
    courseId: code,
    module: "Y2S1/" + code,
    destination: join(target.config.stateRoot, "library", code),
    enabled: code !== "MH2100",
  }));
  const { schedulePath } = await publishFixture(
    target.config,
    target.configPath,
    courses,
  );
  const result = await run(target);
  const module = firstModule(JSON.parse(result.stdout));
  assert.equal(module.checks.imports.kind, "observed");
  assert.equal(module.checks.imports.evidence[0]?.status, "excluded");
  assert.equal(module.checks.imports.status, "ready");
  assert.deepEqual(module.nextActions, []);
  assert.equal(result.exitCode, 0);

  await changeJson<{ sites: unknown[] }>(schedulePath, ({ sites }) =>
    sites.shift(),
  );
  const mismatch = await run(target);
  assert.equal(
    firstModule(JSON.parse(mismatch.stdout)).checks.imports.status,
    "unobserved",
  );

  await publishFixture(target.config, target.configPath, courses.slice(1));
  const missing = firstModule(JSON.parse((await run(target)).stdout));
  assert.equal(missing.checks.imports.status, "unobserved");
  assert.ok(
    missing.nextActions.some(({ command }) => command === "imports status"),
  );
});

it("withholds readiness when a sibling route is absent from the schedule", async () => {
  const target = await fixture();
  const { coursesPath } = await target.publish();
  await changeJson<{ courses: Course[] }>(coursesPath, ({ courses }) =>
    courses.push({
      key: "extra",
      courseId: "off",
      enabled: false,
      destination: join(target.config.driveMount, "parked"),
    }),
  );
  const result = await run(target);
  assert.notEqual(result.exitCode, 0);
  assert.equal(
    firstModule(JSON.parse(result.stdout)).checks.imports.status,
    "unobserved",
  );
});

it("agrees with import status after a refused site and missing evidence", async () => {
  const target = await fixture();
  await target.publish(["refused"]);
  const evidence = async (
    exitCode: number,
    readinessStatus: "attention" | "unobserved",
    siteStatus: "refused" | "missing",
  ) => {
    const readiness = await run(target);
    assert.equal(readiness.exitCode, exitCode, readiness.stdout);
    const check = firstModule(JSON.parse(readiness.stdout)).checks.imports;
    assert.equal(check.kind, "observed");
    assert.equal(check.status, readinessStatus);
    const imports = await runCliWithEnvironment(
      {},
      "imports",
      "status",
      "--config",
      target.configPath,
      "--json",
    );
    assert.equal(imports.exitCode, exitCode, imports.stdout);
    const report = JSON.parse(imports.stdout);
    assert.equal(report.outcome, readinessStatus);
    assert.deepEqual(report.sites, check.evidence);
    assert.equal(check.evidence[0]?.target, "Y2S1/MH2100");
    assert.equal(check.evidence[0]?.status, siteStatus);
  };
  await evidence(1, "attention", "refused");
  await rm(join(target.config.stateRoot, "library/MH2100/Sync status.json"));
  await evidence(2, "unobserved", "missing");
});

it("checks saved active editions offline while leaving archived receipts to imports status", async () => {
  const target = await fixture();
  const archivedDefinition = join(
    target.config.driveMount,
    "Modules/Y1S2/MH1100",
    moduleControlPaths.definition,
  );
  await mkdir(dirname(archivedDefinition), { recursive: true });
  const definition = await readFile(
    join(target.moduleRoot(), moduleControlPaths.definition),
    "utf8",
  );
  await writeFile(
    archivedDefinition,
    definition
      .replace('"MH2100"', '"MH1100"')
      .replace('"semester": 1', '"semester": 2'),
  );
  const library = join(target.config.stateRoot, "library");
  await publishFixture(target.config, target.configPath, [
    {
      key: "archive",
      courseId: "MH1100",
      module: "Y1S2/MH1100",
      destination: join(library, "MH1100"),
    },
    {
      key: "active",
      courseId: "MH2100",
      module: "Y2S1/MH2100",
      destination: join(library, "MH2100"),
    },
  ]);
  delete target.config.ntulearn?.schedulePath;
  await writeFile(target.configPath, JSON.stringify(target.config));
  const archive = await runCliWithEnvironment(
    {},
    "imports",
    "status",
    "--config",
    target.configPath,
    "--json",
  );
  assert.equal(archive.exitCode, 0, archive.stdout);
  assert.equal(JSON.parse(archive.stdout).hashed, 2);
  const scoped = await observeImports(target.config, new Date(), {
    targets: new Set(["Y2S1/MH2100"]),
  });
  assert.equal(scoped.report.hashed, 1);
  await writeFile(join(library, "MH1100", attachment), "changed slides");
  const ready = await run(target);
  assert.equal(ready.exitCode, 0, ready.stdout);
  const imported = firstModule(JSON.parse(ready.stdout)).checks.imports;
  assert.equal(imported.kind, "observed");
  assert.deepEqual(
    imported.evidence.map(({ target, status }) => [target, status]),
    [["Y2S1/MH2100", "verified"]],
  );
  await writeFile(join(library, "MH2100", attachment), "changed slides");
  const damaged = await run(target);
  assert.equal(damaged.exitCode, 2);
  const evidence = firstModule(JSON.parse(damaged.stdout)).checks.imports;
  assert.equal(evidence.kind, "observed");
  assert.equal(evidence.evidence[0]?.status, "invalid");
  assert.match(evidence.evidence[0]?.error ?? "", /digest differs/u);
});

it("validates invalid cohort mappings before reading import evidence", async () => {
  const target = await fixture([]);
  const active = target.config.semesters.Y2S1;
  assert.ok(active);
  active.root = "../outside";
  await writeFile(target.configPath, JSON.stringify(target.config));
  const result = await run(target);
  assert.equal(result.exitCode, 2);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid-config");
});

it("never calls an empty cohort or duplicated mapping ready", async () => {
  const target = await fixture([]);
  const empty = await run(target);
  assert.equal(empty.exitCode, 2);
  const emptyReport: OfferingReadinessReport = JSON.parse(empty.stdout);
  assert.equal(emptyReport.outcome, "unobserved");
  assert.deepEqual(emptyReport.selection, {
    included: [],
    excluded: [
      { semester: "Y1S2", module: "MH1100", reason: "past" },
      { semester: "Y2S2", module: "MH2200", reason: "future" },
    ],
    unresolved: [],
  });
  assert.deepEqual(emptyReport.groups, {
    ready: [],
    attention: [],
    unobserved: [],
  });
  assert.deepEqual(emptyReport.modules, []);
  const active = target.config.semesters.Y2S1;
  const future = target.config.semesters.Y2S2;
  assert.ok(active && future);
  active.modules = ["MH2100"];
  future.modules.push("MH2100");
  await writeFile(target.configPath, JSON.stringify(target.config));
  const duplicate = await run(target);
  assert.equal(duplicate.exitCode, 2);
  const report: OfferingReadinessReport = JSON.parse(duplicate.stdout);
  assert.equal(report.modules.length, 0);
  assert.deepEqual(report.selection.unresolved, [
    { semester: "Y2S1", module: "MH2100", reason: "duplicated-module" },
    { semester: "Y2S2", module: "MH2100", reason: "duplicated-module" },
  ]);
});

it("refuses unsafe Module, Source Map and receipt symlinks without following them", async () => {
  const target = await fixture(["MH2100", "MH2101"]);
  const outside = join(target.root, "outside");
  await mkdir(outside);
  await writeFile(join(outside, "sentinel"), "outside must survive");
  await rm(target.moduleRoot("MH2101"), { recursive: true });
  await symlink(outside, target.moduleRoot("MH2101"));
  const missing: OfferingReadinessReport = JSON.parse(
    (await run(target)).stdout,
  );
  assert.deepEqual(
    missing.modules.map(({ outcome }) => outcome),
    ["ready", "unobserved"],
  );
  await rm(target.moduleRoot("MH2101"));
  const sourceMap = join(target.moduleRoot(), moduleControlPaths.sourceMap);
  await rm(sourceMap);
  await symlink(join(outside, "sentinel"), sourceMap);
  assert.equal(
    firstModule(JSON.parse((await run(target)).stdout)).checks.learningMaterials
      .status,
    "unobserved",
  );
  const receiptPath = join(
    target.config.stateRoot,
    "library/MH2100/Sync status.json",
  );
  await rm(receiptPath);
  await symlink(join(outside, "sentinel"), receiptPath);
  const module = firstModule(JSON.parse((await run(target)).stdout));
  assert.equal(module.checks.imports.status, "unobserved");
  if (module.checks.imports.kind === "observed")
    assert.match(
      module.checks.imports.evidence[0]?.error ?? "",
      /symbolic link/u,
    );
});

it("refuses unknown, duplicate and missing options before loading config", async () => {
  for (const options of [
    ["--wat"],
    ["--apply"],
    ["--json", "--json"],
    ["--config", "again"],
  ]) {
    const result = await runCliWithEnvironment(
      {},
      "offering",
      "readiness",
      "--config",
      "/missing-config",
      "--json",
      ...options,
    );
    assert.equal(result.exitCode, 2);
    assert.equal(
      JSON.parse(result.stdout).error.code,
      "invalid-arguments",
      options.join(" "),
    );
  }
  const missingConfig = await runCliWithEnvironment(
    {},
    "offering",
    "readiness",
    "--json",
  );
  assert.equal(
    JSON.parse(missingConfig.stdout).error.code,
    "invalid-arguments",
  );
});
