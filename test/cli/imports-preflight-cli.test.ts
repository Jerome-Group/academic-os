import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { morningFixture } from "../fixtures/morning.js";
import {
  changeJson,
  publishFixture,
  researchFixture,
  type Course,
} from "../fixtures/imports.js";
import { runCli } from "../support/run-cli.js";

it("binds manual archives and active research independently and never enrolls archives", async (t) => {
  const { config, configPath } = await morningFixture(t);
  assert.ok(config.semesters.Y2S1);
  config.semesters.Y2S1.status = "past";
  config.activeSemester = "Y2S2";
  config.semesters.Y2S2 = {
    root: "Modules/Y2S2",
    status: "active",
    modules: [],
  };
  const { path, bytes } = await researchFixture(config);
  const root = join(config.stateRoot, "library");
  await publishFixture(config, configPath, [
    { key: "a", courseId: "one", destination: join(root, "a") },
    {
      key: "b",
      courseId: "_123_1",
      destination: join(root, "b"),
      module: "Research/Example",
    },
  ]);
  const run = (mode = "preflight") =>
    runCli("imports", mode, "--config", configPath, "--json");
  assert.match((await run()).stdout, /archived target/iu);
  delete config.ntulearn?.schedulePath;
  await writeFile(configPath, JSON.stringify(config));
  for (const mode of ["preflight", "status"]) {
    const result = await run(mode);
    assert.equal(result.exitCode, 0, result.stdout + result.stderr);
    assert.deepEqual(
      JSON.parse(result.stdout).sites.map((r: { status: string }) => r.status),
      Array(2).fill(mode === "preflight" ? "bound" : "verified"),
    );
  }
  const mismatch = JSON.parse(bytes);
  mismatch.imports.ntulearn.course_id = "_999_1";
  await writeFile(path, JSON.stringify(mismatch));
  const bad = await run();
  assert.notEqual(bad.exitCode, 0);
  assert.match(bad.stdout, /Research Definition and course ID disagree/u);
  assert.equal(await readFile(path, "utf8"), JSON.stringify(mismatch));
});

it("detects replaced site identities and overlapping collections before writing", async (t) => {
  const { config, configPath } = await morningFixture(t);
  const first = {
    key: "a",
    courseId: "one",
    destination: join(config.stateRoot, "library", "a"),
  };
  const { coursesPath } = await publishFixture(config, configPath, [first]);
  const check = () =>
    runCli("imports", "preflight", "--config", configPath, "--json");
  assert.equal((await check()).exitCode, 0);
  await changeJson<{ courses: Course[] }>(coursesPath, (d) => {
    assert.ok(d.courses[0]);
    d.courses[0].courseId = "different";
  });
  const result = await check();
  assert.notEqual(result.exitCode, 0);
  assert.match(result.stdout, /unconfigured/u);
  assert.match(result.stdout, /undeclared/iu);
  await changeJson<{ courses: Course[] }>(coursesPath, (d) =>
    d.courses.push({
      ...first,
      key: "b",
      destination: join(first.destination, "child"),
    }),
  );
  assert.match((await check()).stdout, /overlap/iu);
});
