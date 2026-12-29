import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  moduleControlContents,
  validModuleControls,
} from "../dist/test/fixtures/module-controls.js";

const [
  fixture,
  producer,
  output,
  cli = fileURLToPath(new URL("../bin/academic-os", import.meta.url)),
] = process.argv.slice(2);
assert(
  fixture === "--lesson" || fixture === "--no-lesson",
  "Start with --lesson or --no-lesson to declare the synthetic coverage.",
);
assert(
  [producer, output, cli].every((p) => p && isAbsolute(p)),
  "Supply the absolute synthetic producer result directory, an unused private directory and optionally a CLI.",
);
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const digest = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
const schedulePath = join(producer, "future/runtime/latest.json");
const schedule = await json(schedulePath);
assert.equal(schedule.status, "complete");
const instant = new Date(Date.parse(schedule.startedAt) + 8 * 3600000);
instant.setUTCHours(6, 0, 0, 0);
const now = instant.getTime() - 8 * 3600000;
assert(now >= Date.parse(schedule.finishedAt));
const clock = `import {mock} from "node:test";mock.timers.enable({apis:["Date"],now:${now}})`;
const sources = {};
for (const phase of ["first", "revised", "future"]) {
  const coursesPath = join(producer, phase, "courses.json");
  const { courses, libraryRoot } = await json(coursesPath);
  const stage = await realpath(join(producer, phase));
  assert.equal(await realpath(libraryRoot), join(stage, "NTULearn Library"));
  assert.deepEqual(
    courses.map((c) => [c.courseId, c.module, c.enabled]),
    ["one", "two"].map((id) => [id, "Y1S1/AB1234", phase === "future"]),
  );
  for (const c of courses)
    assert((await realpath(c.destination)).startsWith(`${libraryRoot}/`));
  sources[phase] = {
    coursesPath,
    libraryRoot,
    bindings: {
      one: { module: "Y1S1/AB1234", role: "primary" },
      two: { module: "Y1S1/AB1234", role: "tutorial" },
    },
  };
}

await mkdir(output, { mode: 0o700 });
const root = await realpath(output);
async function drive(mode) {
  const session = join(root, mode),
    driveMount = join(session, "campus"),
    stateRoot = join(session, "state");
  const config = join(session, "academic.json");
  const home = join(driveMount, "Modules/Y1S1/AB1234");
  const tutorials = join(home, "20 Tutorials");
  const register = join(home, "00 Module Admin/20 Curation Register.jsonl");
  const map = join(home, "00 Module Admin/40 Source Map.json");
  await mkdir(stateRoot, { recursive: true });
  await mkdir(tutorials, { recursive: true });
  const controls = validModuleControls();
  controls.sourceMap = JSON.stringify({
    units: [
      {
        unit: "Week 8",
        source: {
          topics: ["Equations"],
          textbook: [],
          tutorials: [],
          lectures: [],
          teaching_weeks: [8],
        },
      },
    ],
  });
  for (const [path, text] of moduleControlContents(controls)) {
    const dest = join(home, path);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, text.replaceAll("MH2100", "AB1234"), { flag: "wx" });
  }
  const configure = async (ntulearn) =>
    writeFile(
      config,
      JSON.stringify({
        driveMount,
        stateRoot,
        activeSemester: "Y1S1",
        semesters: {
          Y1S1: { root: "Modules/Y1S1", status: "active", modules: ["AB1234"] },
        },
        ntulearn,
      }),
    );
  async function command(name, ...args) {
    const run = spawnSync(cli, [...args, "--config", config, "--json"], {
      env: {
        ...process.env,
        NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(clock)}`,
      },
      encoding: "utf8",
      timeout: 60000,
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const result = JSON.parse(run.stdout);
    assert.deepEqual(result.gaps, []);
    await writeFile(join(session, `${name}.json`), run.stdout);
    return result;
  }
  const lesson = async (phase) => {
    const { courses } = await json(sources[phase].coursesPath);
    const { recordings } = await json(
      join(courses[1].destination, "recordings.json"),
    );
    assert.ok(Array.isArray(recordings), "Missing recording manifest entries.");
    if (fixture === "--no-lesson") {
      assert.equal(recordings.length, 0, `Unexpected lesson in ${phase}.`);
      return null;
    }
    assert.equal(recordings.length, 1, `Expected a linked lesson in ${phase}.`);
    const [entry] = recordings;
    const relative = "Media Gallery/Week 8/AB1234-2026-10-06-Tutorial.md";
    const path = join(home, relative);
    const md = await readFile(path, "utf8");
    const video = fileURLToPath(
      md.match(/\[Play recording\]\(<(file:[^>]+)>\)/u)?.[1] ?? "",
    );
    assert.equal(video, entry.videoPath);
    assert.equal(await digest(video), entry.videoSha256);
    assert(
      md.endsWith(`${(await readFile(entry.markdownPath, "utf8")).trim()}\n`),
    );
    assert.match(md, /\\frac/u);
    const words = decodeURIComponent(
      md.match(/\[Plain text\]\(<([^>]+)>\)/u)?.[1] ?? "",
    );
    assert.equal(words, "./assets/AB1234-2026-10-06-Tutorial.txt");
    const txt = await readFile(join(dirname(path), words), "utf8");
    assert(
      txt.includes(video) &&
        txt.endsWith(`${(await readFile(entry.textPath, "utf8")).trim()}\n`),
    );
    assert.equal(entry.assets.length, 1);
    const [crop] = entry.assets;
    assert(md.includes(`](./assets/${crop.name})`));
    assert.equal(
      await digest(join(dirname(path), "assets", crop.name)),
      crop.sha256,
    );
    const page = await readFile(join(home, "NTULearn Tutorial.html"), "utf8");
    for (const href of [
      "#week-8",
      encodeURI(relative),
      encodeURI(join(dirname(relative), words)),
      pathToFileURL(video).href.replaceAll("&", "&amp;"),
    ])
      assert.equal(
        page.split(`href="${href}"`).length,
        2,
        `Expected one link to ${href}`,
      );
    assert(page.includes('id="week-8"'));
    return {
      path: relative,
      video: entry.videoSha256,
      body: entry.markdownSha256,
      board: crop.sha256,
      plain: entry.textSha256,
    };
  };
  await configure(sources.first);
  const cold = await command("manual", "imports", "file");
  assert.equal(cold.modules.length, 2);
  assert.equal((await readdir(tutorials)).length, 1);
  assert.match(JSON.stringify(cold.modules), /room A/iu);
  const firstDigest = await digest(register);
  const published = await lesson("first");
  await configure(sources.revised);
  const off = await command("off", "routine", "morning");
  assert.equal(off.imports, undefined);
  assert.deepEqual(await lesson("first"), published);
  assert.equal(await digest(register), firstDigest);
  assert.equal((await readdir(tutorials)).length, 1);
  const scheduled = mode === "scheduled";
  if (scheduled) await configure({ ...sources.future, schedulePath });
  const args = scheduled ? ["routine", "morning"] : ["imports", "file"];
  const changed = await command("revision", ...args);
  assert.match(
    JSON.stringify(changed.decisions ?? changed.modules),
    /room B/iu,
  );
  if (scheduled) {
    assert.equal(changed.observedAt, new Date(now).toISOString());
    assert.equal(changed.imports.schedule, "complete");
  }
  const copyNames = (await readdir(tutorials)).sort();
  assert.equal(copyNames.length, 2);
  const copies = await Promise.all(
    copyNames.map((name) => digest(join(tutorials, name))),
  );
  assert.equal(new Set(copies).size, 2);
  const names = (await json(map)).units[0].source.tutorials.flatMap((group) =>
    group.sources.map((s) => s.file),
  );
  assert.deepEqual(
    names.sort(),
    copyNames.map((f) => `20 Tutorials/${f}`),
  );
  const phase = scheduled ? "future" : "revised";
  assert.deepEqual(await lesson(phase), published);
  const prior = await digest(register);
  const again = await command("repeat", ...args);
  assert.equal(await digest(register), prior);
  if (scheduled) assert.deepEqual([again.changed, again.decisions], [[], []]);
  else assert(again.modules.every((m) => !m.changed));
  assert.equal(again.imports.hashed, 0);
  assert.deepEqual(await lesson(phase), published);
  const rows = (await readFile(register, "utf8"))
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(rows.length, 6);
  assert.equal(new Set(rows.map((r) => r.edition)).size, 6);
  return {
    copies,
    ...(published ? { lesson: published } : {}),
    map: await digest(map),
    editions: rows.map((r) => r.edition).sort(),
    names,
  };
}
const manual = await drive("manual");
const morning = await drive("scheduled");
assert.deepEqual(morning, manual);
console.log(
  JSON.stringify(
    {
      observedAt: new Date(now).toISOString(),
      paired: true,
      coverage: fixture === "--lesson" ? "filing-and-lesson" : "filing",
      manual,
      morning,
    },
    null,
    2,
  ),
);
