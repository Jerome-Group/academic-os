import assert from "node:assert/strict";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { it, type TestContext } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { writtenControlPaths as paths } from "../../src/conformance/control-paths.js";
import { moduleDecisions } from "../../src/conformance/validate-curation-register.js";
import { publishFixture } from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";
import { runCli } from "../support/run-cli.js";

const read = (file: string) => readFile(file, "utf8");
const json = async (file: string) => JSON.parse(await read(file));
const heading = "MH2100 Lecture Week 8 Area of a right triangle";
function paper(text: string, edition: string) {
  const stream = `BT /F1 11 Tf 40 600 Td (${text}) Tj ET\n`;
  let body = `%PDF-1.4\n%${edition}\n`;
  const offsets = [0];
  for (const object of [
    "/Type /Catalog /Pages 2 0 R",
    "/Type /Pages /Kids [3 0 R] /Count 1",
    "/Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >>",
    `/Length ${stream.length} >>\nstream\n${stream}endstream`,
    "/Type /Font /Subtype /Type1 /BaseFont /Helvetica",
  ]) {
    offsets.push(body.length);
    body += `${offsets.length - 1} 0 obj\n<< ${object}${object.endsWith("endstream") ? "" : " >>"}\nendobj\n`;
  }
  const start = body.length;
  return `${body}xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
}
async function fixture(t: TestContext) {
  const f = await morningFixture(t);
  const courseId = "site";
  const siteRoot = join(f.config.stateRoot, "library", "lec");
  await publishFixture(f.config, f.configPath, [
    {
      courseId,
      key: "lecture",
      destination: siteRoot,
      items: [
        {
          id: "announcement",
          path: "Changes/Room.md",
          kind: "announcement",
          body: "Lecture room confirmed.",
        },
      ],
    },
  ]);
  const lectureSourcesPath = join(f.root, "feeds/lectures.json");
  const lectureChecksPath = join(f.root, "reviews.json");
  assert.ok(f.config.ntulearn);
  Object.assign(f.config.ntulearn, {
    scheduledCourseIds: [courseId],
    lectureSourcesPath,
    lectureChecksPath,
  });
  await writeFile(f.configPath, JSON.stringify(f.config));
  const map = join(f.moduleRoot, paths.sourceMap);
  const register = join(f.moduleRoot, paths.curationRegister);
  const folder = "10 Learning Materials/10 Lecture Materials";
  const path = (suffix = "") =>
    join(f.moduleRoot, folder, `MH2100_Lecture_08${suffix}.pdf`);
  const file = async (suffix = "", title = heading) =>
    writeFile(path(suffix), paper(title, suffix));
  await mkdir(dirname(path()), { recursive: true });
  await mkdir(dirname(lectureSourcesPath), { mode: 0o700 });
  await writeFile(register, "");
  await writeFile(
    map,
    JSON.stringify({
      units: [
        {
          unit: "Teaching Week 8",
          source: {
            topics: ["Area of a right triangle"],
            textbook: [],
            lectures: [],
            tutorials: [],
            teaching_weeks: [8],
          },
        },
      ],
    }),
  );
  await file();
  const run = async (
    expected = 0,
    command = "register",
    ...flags: string[]
  ) => {
    const r = await runCli(
      "imports",
      command,
      ...flags,
      "--config",
      f.configPath,
      "--json",
    );
    assert.equal(r.exitCode, expected, (r.stderr + r.stdout).slice(-1800));
    const result = JSON.parse(r.stdout);
    assert.deepEqual(result.readerAttempts, []);
    return result;
  };
  return {
    ...f,
    courseId,
    siteRoot,
    map,
    register,
    folder,
    path,
    file,
    run,
    feed: lectureSourcesPath,
    checks: lectureChecksPath,
  };
}

it("requires a printed week to agree with explicit teaching weeks before registration and on every return", async (t) => {
  const f = await fixture(t);
  const map = await json(f.map);
  const unit = map.units[0];
  unit.unit = "Handout 4";
  unit.source.lectures = [join(f.folder, "MH2100_Lecture_08.pdf")];
  const weeks = async (...values: number[]) => {
    unit.source.teaching_weeks = values;
    await writeFile(f.map, JSON.stringify(map));
  };
  await weeks(7);
  const denied = await f.run(2);
  assert.equal(denied.registered, 0);
  assert.equal(await read(f.register), "");
  assert.deepEqual((await json(f.feed)).sources, []);
  await weeks(8);
  const applied = await f.run();
  assert.equal(applied.registrations[0].week, 8);
  await f.file("_Annotated");
  assert.equal((await f.run()).registered, 1);
  const records = await read(f.register);
  unit.source.lectures = (await json(f.map)).units[0].source.lectures;
  await weeks(6, 7);
  assert.equal((await f.run(2)).sources, 0);
  await weeks(7, 8);
  assert.equal((await f.run()).sources, 2);
  assert.ok(
    (await json(f.feed)).sources.every(
      (s: { week: number | null }) => s.week === null,
    ),
  );
  assert.equal(await read(f.register), records);
});

it("registers a local lecture, annotation and revision offline with exact lineage and no repeat publication", async (t) => {
  const f = await fixture(t);
  const task = join(f.moduleRoot, paths.taskRegister);
  const initial = await read(task);
  const map = await read(f.map);
  await rm(f.config.ntulearn?.coursesPath ?? "", { force: true });
  assert.equal((await f.run(0, "register", "--preview")).registered, 1);
  assert.equal(await read(f.register), "");
  assert.equal(await read(f.map), map);
  await assert.rejects(stat(f.feed), { code: "ENOENT" });
  const first = await f.run();
  assert.equal(first.registered, 1);
  assert.equal(first.published.sha256, sha256(await read(f.feed)));
  const before = await read(f.register);
  const source = first.registrations[0];
  assert.equal(source.topic, "Area of a right triangle");
  assert.equal(source.week, 8);
  assert.equal(source.siteId, sha256(f.courseId));
  assert.equal(source.target, "Y2S1/MH2100");
  assert.equal(source.relatedEdition, null);
  await f.file("_Annotated");
  await f.file("_Revised");
  await copyFile(f.path("_Annotated"), f.path("_Annotated_Copy"));
  const additions = await f.run();
  assert.equal(additions.registered, 2);
  assert.equal(additions.duplicates.length, 1);
  const rows = moduleDecisions(await read(f.register));
  assert.ok((await read(f.register)).startsWith(before));
  assert.equal(rows.size, 3);
  const links = (await json(f.map)).units[0].source.lectures;
  assert.equal(links.length, 3);
  assert.deepEqual(
    additions.registrations.map((r: { role: string }) => r.role).sort(),
    ["annotation", "revision"],
  );
  for (const item of additions.registrations) {
    assert.equal(source.edition, item.relatedEdition);
    const row = rows.get(item.edition);
    assert.equal(row?.attempt, null);
    assert.equal(row.local?.role, item.role);
    assert.equal(row.sha256, sha256(await read(join(f.moduleRoot, item.path))));
    assert.ok(links.includes(item.path));
    assert.equal(row.placement?.destination, item.path);
    assert.deepEqual(row.placement?.units, ["Teaching Week 8"]);
  }
  const stamps = () =>
    Promise.all(
      [f.feed, f.register, f.map].map(
        async (p) => (await stat(p, { bigint: true })).ctimeNs,
      ),
    );
  const prior = await stamps();
  const again = await f.run();
  assert.equal(again.registered, 0);
  assert.equal(again.sources, 3);
  assert.equal(again.work.checked, 0);
  assert.equal(again.published.changed, false);
  assert.deepEqual(await stamps(), prior);
  assert.equal(await read(task), initial);
});

it("withholds a conflicting cover, changed original, orphan and redirected file without replacing edits", async (t) => {
  const f = await fixture(t);
  await f.run();
  const records = await read(f.register);
  const map = await read(f.map);
  await f.file("_Annotated", heading.replace("8", "7"));
  await f.file("_Revised", heading.replace("MH2100", "AB1234"));
  await f.file("_Draft");
  await symlink(f.path(), f.path("_Elsewhere"));
  const rejected = await f.run(2);
  assert.equal(rejected.sources, 1);
  assert.equal(rejected.gaps.length, 4);
  await f.file("_Annotated");
  await f.file("", `${heading} local edit`);
  const changed = await f.run(2);
  assert.equal(changed.sources, 0);
  assert.deepEqual((await json(f.feed)).sources, []);
  assert.match(await read(f.path()), /local edit/u);
  assert.equal(await read(f.map), map);
  assert.equal(await read(f.register), records);
});

it("resumes the recorded map and register exchange while refusing conflicting edits", async (t) => {
  const f = await fixture(t);
  await f.run();
  const directory = join(f.config.stateRoot, "filing");
  const recovery = (await readdir(directory)).find((s) =>
    s.endsWith(".recovery.json"),
  );
  assert.ok(recovery);
  const body = await read(join(directory, recovery));
  const pending = join(
    directory,
    `lectures-${sha256(f.moduleRoot)}.pending.json`,
  );
  const final = await read(f.register);
  const map = await read(f.map);
  await writeFile(pending, body);
  await writeFile(f.register, JSON.parse(body).before.register);
  await rm(f.feed);
  await writeFile(f.map, `${map}\n`);
  const blocked = await f.run(2);
  assert.match(blocked.gaps[0], /edited/u);
  await assert.rejects(stat(f.feed), { code: "ENOENT" });
  assert.equal(await read(f.map), `${map}\n`);
  await writeFile(f.map, map);
  const resumed = await f.run();
  assert.equal(resumed.sources, 1);
  assert.equal(await read(f.register), final);
  await assert.rejects(stat(pending), { code: "ENOENT" });
  assert.equal((await f.run()).registered, 0);
});

it("publishes only after a full filing and rejects a stale return without blocking new registration", async (t) => {
  const f = await fixture(t);
  await f.run(0, "file", "--preview");
  await assert.rejects(stat(f.feed), { code: "ENOENT" });
  await f.run(0, "file", "--site", "lecture");
  await assert.rejects(stat(f.feed), { code: "ENOENT" });
  const first = await f.run(0, "file");
  assert.equal(first.registration.registered, 1);
  const sourcesSha256 = sha256(await read(f.feed));
  await f.file("_Annotated");
  await writeFile(
    f.checks,
    JSON.stringify({
      schemaVersion: 1,
      kind: "lecture-checks",
      producer: "ntulearn",
      sourcesSha256,
      checks: [],
    }),
  );
  const late = await f.run(2);
  assert.equal(late.registered, 1);
  assert.match(late.gaps[0], /current lecture/u);
  assert.equal((await json(f.feed)).sources.length, 2);
  assert.equal(
    [...moduleDecisions(await read(f.register)).values()].filter(
      (row) => row.local,
    ).length,
    2,
  );
});

it("binds a companion note to the exact filed lesson and source without touching either or replacing personal edits", async (t) => {
  const f = await fixture(t);
  const voice = "Use the perpendicular height.";
  const lesson = `## Triangle area\n\n${voice}\n`;
  const video = "example movie";
  const note = "The height is three. See page 1.\n";
  const base = `Recordings/${sha256(video)}`;
  const lessonPath = join(base, "Lesson.md");
  const reviewPath = join(base, "Notes", `${sha256(note)}.md`);
  const item = {
    id: "one",
    date: "2026-10-05",
    dateBasis: "teaching-monday",
    week: 8,
    purpose: "Lecture",
    title: "Lecture",
    notes: "",
    videoPath: join(f.siteRoot, "one.mp4"),
    videoSha256: sha256(video),
    textPath: join(f.siteRoot, base, `${sha256(voice)}.txt`),
    textSha256: sha256(voice),
    markdownPath: join(f.siteRoot, lessonPath),
    markdownSha256: sha256(lesson),
    assets: [],
  };
  await mkdir(dirname(join(f.siteRoot, reviewPath)), { recursive: true });
  await writeFile(item.videoPath, video);
  await writeFile(item.markdownPath, lesson);
  await writeFile(item.textPath, voice);
  await writeFile(join(f.siteRoot, reviewPath), note);
  const siteId = sha256(f.courseId);
  await writeFile(
    join(f.siteRoot, "recordings.json"),
    JSON.stringify({
      siteId,
      status: "complete",
      recordings: [item],
      errors: [],
    }),
  );
  const result = await f.run(0, "file");
  const source = result.registration.registrations[0];
  const frozen = join(
    f.moduleRoot,
    "Media Gallery/Week 8/MH2100-2026-10-05-Lecture.md",
  );
  const bytes = await read(frozen);
  const check = {
    siteId,
    target: source.target,
    sourceEdition: source.edition,
    sourceSha256: source.sha256,
    videoSha256: item.videoSha256,
    lessonPath,
    lessonSha256: item.markdownSha256,
    textSha256: item.textSha256,
    reviewPath,
    reviewSha256: sha256(note),
    pages: [1],
  };
  const offer = async (other: object = {}) =>
    writeFile(
      f.checks,
      JSON.stringify({
        schemaVersion: 1,
        producer: "ntulearn",
        kind: "lecture-checks",
        sourcesSha256: sha256(await read(f.feed)),
        checks: [{ ...check, ...other }],
      }),
    );
  for (const bad of [
    { siteId: sha256("other") },
    { pages: [2] },
    { sourceEdition: sha256("other") },
    { lessonSha256: sha256("different") },
    { textSha256: sha256("other") },
    { reviewPath: "../Review.md" },
  ]) {
    await offer(bad);
    assert.deepEqual((await f.run(2)).checks, []);
  }
  await offer();
  await writeFile(item.videoPath, "changed");
  assert.deepEqual((await f.run(2)).checks, []);
  await writeFile(item.videoPath, video);
  const added = await f.run();
  assert.equal(added.checks.length, 1);
  const file = join(f.moduleRoot, added.checks[0]);
  const body = await read(file);
  assert.ok(body.includes(note));
  assert.ok(body.includes("MH2100_Lecture_08.pdf#page=1"));
  assert.ok(body.includes("MH2100-2026-10-05-Lecture.md"));
  const original = await stat(file, { bigint: true });
  assert.deepEqual((await f.run()).checks, added.checks);
  assert.equal((await stat(file, { bigint: true })).ctimeNs, original.ctimeNs);
  await writeFile(file, "my own note");
  assert.match((await f.run(2)).gaps[0], /edited companion/u);
  assert.equal(await read(file), "my own note");
  assert.equal(await read(frozen), bytes);
  assert.equal(sha256(await read(f.path())), source.sha256);
  assert.equal(await read(item.markdownPath), lesson);
  assert.equal(await read(item.textPath), voice);
});
