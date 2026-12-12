import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { morningFixture } from "../fixtures/morning.js";
import {
  changeJson,
  publishFixture,
  type Course,
} from "../fixtures/imports.js";
import { runCli } from "../support/run-cli.js";

it("checks active research by project identity alongside an explicitly configured past Module", async (t) => {
  const { config, configPath, moduleRoot } = await morningFixture(t);
  assert.ok(config.semesters.Y2S1);
  config.semesters.Y2S1.status = "past";
  config.activeSemester = "Y2S2";
  config.semesters.Y2S2 = {
    root: "Modules/Y2S2",
    status: "active",
    modules: [],
  };
  config.research = {
    root: "Modules/Research",
    projects: {
      example: { folder: "Example", status: "active", profile: "ureca" },
    },
  };
  const project = join(config.driveMount, "Modules/Research/Example");
  await mkdir(join(project, "00 Project Admin"), { recursive: true });
  const path = join(project, "00 Project Admin/10 Project Definition.json");
  const bytes = JSON.stringify({
    contract_version: 4,
    project: {
      key: "example",
      folder: "Example",
      title: "Sample",
      status: "active",
    },
    profile: "ureca",
    evidence: { identity: "owner-supplied", confirmation: "unresolved" },
    imports: { ntulearn: { course_id: "_123_1" } },
  });
  await writeFile(path, bytes);
  const { coursesPath } = await publishFixture(config, configPath, [
    { key: "a", courseId: "one", destination: join(moduleRoot, "NTULearn") },
    { key: "b", courseId: "_123_1", destination: join(project, "NTULearn") },
    {
      key: "c",
      courseId: "off",
      destination: join(config.driveMount, "future/NTULearn"),
      enabled: false,
    },
  ]);
  for (const mode of ["preflight", "status"]) {
    const result = await runCli(
      "imports",
      mode,
      "--config",
      configPath,
      "--json",
    );
    assert.equal(result.exitCode, 0, result.stdout + result.stderr);
    const rows = JSON.parse(result.stdout).sites;
    assert.deepEqual(
      rows.map((s: { status: string }) => s.status).sort(),
      [
        "excluded",
        ...Array(2).fill(mode === "preflight" ? "bound" : "current"),
      ].sort(),
    );
  }
  await changeJson<{ courses: Course[] }>(coursesPath, (d) => {
    assert.ok(d.courses[1]);
    d.courses[1].courseId = "_999_1";
  });
  const bad = await runCli(
    "imports",
    "preflight",
    "--config",
    configPath,
    "--json",
  );
  assert.notEqual(bad.exitCode, 0);
  assert.match(bad.stdout, /course ID/u);
  assert.equal(await readFile(path, "utf8"), bytes);
});

it("keeps undeclared and unconfigured roots visible and rejects overlapping routes", async (t) => {
  const { config, configPath, moduleRoot } = await morningFixture(t);
  const first = {
    key: "a",
    courseId: "one",
    destination: join(moduleRoot, "NTULearn Extra"),
  };
  const { coursesPath } = await publishFixture(config, configPath, [first]);
  const check = () =>
    runCli("imports", "preflight", "--config", configPath, "--json");
  const result = await check();
  assert.notEqual(result.exitCode, 0);
  assert.match(result.stdout, /unconfigured/u);
  assert.match(result.stdout, /undeclared/u);
  await changeJson<{ courses: Course[] }>(coursesPath, (d) =>
    d.courses.push({
      ...first,
      key: "b",
      courseId: "two",
      destination: join(first.destination, "child"),
    }),
  );
  assert.match((await check()).stdout, /overlap/iu);
});
