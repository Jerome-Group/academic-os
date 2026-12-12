import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile, readFile, realpath, rmdir } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  validModuleControls,
  editModuleDefinition,
  moduleControlContents,
} from "../dist/test/fixtures/module-controls.js";

const [
  producer,
  output,
  cli = fileURLToPath(new URL("../bin/academic-os", import.meta.url)),
] = process.argv.slice(2);
assert(
  [producer, output, cli].every((p) => p && isAbsolute(p)),
  "Supply an absolute producer path, new private directory and optional absolute CLI.",
);
await mkdir(output, { mode: 0o700 });
const root = await realpath(output);
const campus = join(root, "campus");
const state = join(root, "state");
const config = join(root, "academic.json");
const moduleRoot = join(campus, "Modules/Y1S1/AB1234");

async function configure() {
  await mkdir(state, { mode: 0o700 });
  const controls = validModuleControls();
  controls.definition = editModuleDefinition((d) => ({
    ...d,
    sources: {
      ntulearn: [
        ...d.sources.ntulearn,
        {
          destination: "NTULearn Extra",
          role: "tutorials",
          evidence: ["course-site"],
        },
      ],
    },
  }));
  for (const [relative, source] of moduleControlContents(controls)) {
    const path = join(moduleRoot, relative);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source.replaceAll("MH2100", "AB1234"), {
      flag: "wx",
    });
  }
  await writeFile(
    config,
    JSON.stringify({
      driveMount: campus,
      stateRoot: state,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { root: "Modules/Y1S1", modules: ["AB1234"], status: "active" },
      },
      ntulearn: {
        coursesPath: join(campus, "courses.json"),
        schedulePath: join(campus, "runtime/latest.json"),
      },
    }),
    { flag: "wx", mode: 0o600 },
  );
}

function consume(time, expected, ...args) {
  const mock = `import {mock} from "node:test";mock.timers.enable({apis:["Date"],now:${Date.parse(time)}})`;
  const result = spawnSync(cli, [...args, "--config", config, "--json"], {
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(mock)}`,
    },
  });
  assert.equal(result.status, expected, result.stderr + result.stdout);
  return JSON.parse(result.stdout);
}

const steps = [
  ["first", 1, "complete", ["current", "current"], 2],
  ["revised", 2, "complete", ["current", "current"], 3],
  ["refused", 3, "partial", ["current", "refused"], 3],
  ["unread", 4, "failed", ["partial", "partial"], 3],
  ["recovered", 5, "complete", ["current", "current"], 3],
  ["repeat", 1, "complete", ["current", "current"], 3],
];
for (const [step, minute, schedule, statuses, transfers] of steps) {
  const time = `2026-06-${step === "repeat" ? "11" : "10"}T21:0${minute}:00.000Z`;
  // The synthetic driver normally creates empty mirrors during initialization.
  // Exercise preflight before the first producer write, with both leaves absent.
  const demo = await import(
    pathToFileURL(join(producer, "scripts/demo.ts")).href
  );
  if (step === "first") {
    demo.initialize(campus);
    await configure();
    for (const relative of demo.mirrors) await rmdir(join(campus, relative));
    assert.equal(consume(time, 0, "imports", "preflight").outcome, "ready");
    for (const relative of demo.mirrors) await mkdir(join(campus, relative));
  }
  const result = demo.invoke(campus, step, ["watchdog"], time);
  assert.equal(
    result.status,
    schedule === "complete" ? 0 : 1,
    result.stderr + result.stdout,
  );
  const success = schedule === "complete";
  const status = consume(time, success ? 0 : 1, "imports", "status");
  const report = consume(
    time,
    success ? 0 : 2,
    "routine",
    "morning",
    ...(step === "repeat" ? ["--rebuild"] : []),
  );
  assert.equal(report.observedAt, time);
  const sites = report.imports.sites.map((s) => s.status);
  assert.deepEqual(sites, [...statuses, "excluded"]);
  assert.deepEqual(
    sites,
    status.sites.map((s) => s.status),
  );
  assert.equal(status.schedule, schedule);
  assert.equal(report.imports.schedule, schedule);
  assert.equal(
    (await readFile(join(campus, "requests.txt"), "utf8")).match(
      /^\/bbcswebdav\//gm,
    )?.length,
    transfers,
  );
  const { hashed, reused } = report.imports;
  const changed = report.imports.sites.map((s) => s.changed ?? 0);
  if (step === "revised") assert.deepEqual(changed, [2, 0, 0]);
  if (step === "repeat") {
    assert.deepEqual(report.changed, []);
    assert.deepEqual(changed, [0, 0, 0]);
    const warm = consume(time, 0, "routine", "morning");
    assert.equal(warm.imports.hashed, 0);
    assert.deepEqual(warm.changed, []);
  }
  console.log(
    JSON.stringify({
      step,
      schedule,
      sites,
      transfers,
      hashed,
      reused,
      changed,
      gaps: report.gaps,
    }),
  );
}
