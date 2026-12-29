import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { writtenControlPaths as paths } from "../../src/conformance/control-paths.js";
import { publishFixture } from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";
import { runCli } from "../support/run-cli.js";

async function fixture(t: TestContext) {
  const f = await morningFixture(t);
  const profile = join(f.moduleRoot, paths.profile);
  const read = () => readFile(profile, "utf8");
  const save = (text: string) => writeFile(profile, text);
  await save(
    (await read()).replace(
      /^\| Midterm .+$/mu,
      "| unknown | unknown | unknown | Pending |",
    ),
  );
  const run = async (expected = 0, ...args: string[]) => {
    const r = await runCli(
      ...(args[0] === "file"
        ? ["imports", ...args]
        : ["module", "profile", "--module", "MH2100", ...args]),
      "--config",
      f.configPath,
      "--json",
    );
    assert.equal(r.exitCode, expected, r.stdout + r.stderr);
    return JSON.parse(r.stdout);
  };
  return { ...f, profile, read, save, run };
}
const outline =
  "MH2100 AY2026-27 Semester 1\nAssessment plan\nAssignment 1 25% Individual 10 October 2026\nFinal examination 75% Individual\nConsultation session 15 October 2026.\n";
const revision =
  "# Assignment 1: Revised Date, 12 October 2026\nThe assignment has been rescheduled to 12 October 2026.\n";

it("refreshes a local outline once, retains personal notes and refuses changed managed rows", async (t) => {
  const f = await fixture(t);
  const doc = join(f.moduleRoot, "MH2100_Course_Outline.txt");
  await writeFile(doc, outline);
  const before = await f.read(),
    tasks = await readFile(f.register);
  const preview = await f.run(0, "--preview");
  assert.ok(preview.profiles[0].changes.includes(paths.profile));
  assert.equal(await f.read(), before);
  const first = await f.run(0, "--apply");
  assert.equal(first.profiles[0].sources.length, 1);
  assert.equal(first.readerAttempts.length, 0);
  const printed = await f.read();
  assert.match(printed, /Assignment 1 \| 25% \| 2026-10-10/u);
  assert.match(printed, /Final examination \| 75% \| unknown/u);
  assert.match(printed, /MH2100_Course_Outline\.txt/u);
  const definition = JSON.parse(
    await readFile(join(f.moduleRoot, paths.definition), "utf8"),
  );
  assert.equal(definition.structure.assessments.assignments.enabled, true);
  assert.ok(
    definition.evidence[
      definition.structure.assessments.assignments.evidence[0]
    ],
  );
  assert.deepEqual((await f.run(0, "--apply")).profiles[0].changes, []);
  await f.save(`${printed}\nMy work stays here.\n`);
  await writeFile(
    join(f.moduleRoot, "MH2100_Assessment_Update.txt"),
    `MH2100 AY2026-27 Semester 1\n${revision}`,
  );
  await f.run(0, "--apply");
  const corrected = await f.read();
  assert.match(corrected, /2026-10-12/u);
  assert.doesNotMatch(corrected, /2026-10-10/u);
  assert.ok(corrected.endsWith("My work stays here.\n"));
  const edited = corrected.replace("25%", "28%");
  await f.save(edited);
  const hold = await f.run(2, "--apply");
  assert.match(hold.gaps.join(" "), /edited/iu);
  assert.equal(await f.read(), edited);
  assert.deepEqual(await readFile(f.register), tasks);
});

it("holds contradictory dates, excludes old or unrelated papers and keeps facts when a source disappears", async (t) => {
  const f = await fixture(t);
  const doc = join(f.moduleRoot, "Course Outline.txt");
  await writeFile(doc, outline);
  await writeFile(
    join(f.moduleRoot, "Course Assessment.txt"),
    outline.replace("10 October", "15 October"),
  );
  await writeFile(
    join(f.moduleRoot, "Exam Outline.txt"),
    outline.replace("MH2100", "MH2200").replace("25%", "15%"),
  );
  await writeFile(
    join(f.moduleRoot, "Old Assessment.txt"),
    outline.replace("AY2026-27", "AY2025-26").replace("25%", "45%"),
  );
  const finals = join(f.moduleRoot, "30 Assessments", "40 Finals");
  await mkdir(finals, { recursive: true });
  await writeFile(
    join(finals, "Course Outline.txt"),
    outline.replace("25%", "55%"),
  );
  const result = await f.run(2, "--apply");
  assert.match(result.gaps.join(" "), /conflict/iu);
  const held = await f.read();
  assert.match(held, /Assignment 1 \| 25% \| unknown/u);
  assert.doesNotMatch(held, /2026-10-|55%|15%|45%/u);
  await rm(doc);
  assert.match(
    (await f.run(2, "--apply")).gaps.join(" "),
    /missing|unavailable/iu,
  );
  assert.equal(await f.read(), held);
});

it("updates a Profile during verified filing, retaining its last state without receipts", async (t) => {
  const f = await fixture(t);
  const site = {
    key: "lecture",
    courseId: "main",
    destination: join(f.config.stateRoot, "library", "lecture"),
    items: [
      {
        id: "outline",
        kind: "announcement" as const,
        path: "Announcements/Assessment Outline.md",
        body: outline,
      },
      {
        id: "change",
        kind: "announcement" as const,
        path: "Announcements/Assignment Revised Date.md",
        body: revision,
      },
    ],
  };
  await publishFixture(f.config, f.configPath, [site]);
  const first = await f.run(0, "file");
  assert.ok(first.profiles[0].changes.includes(paths.profile));
  const after = await f.read();
  assert.match(after, /2026-10-12/u);
  assert.deepEqual((await f.run(0, "file")).profiles[0].changes, []);
  await rm(site.destination, { recursive: true });
  await f.run(2, "file");
  assert.equal(await f.read(), after);
});

it("keeps the Module topic link across a matching remote heading and offline refresh", async (t) => {
  const f = await fixture(t);
  const topic = "MH2100_Topic_02_Field_Extensions.txt";
  await writeFile(
    join(f.moduleRoot, topic),
    "MH2100 AY2026-27 Semester 1\nField Extensions\n",
  );
  const destination = join(f.config.stateRoot, "library", "lecture");
  await publishFixture(f.config, f.configPath, [
    {
      key: "lecture",
      courseId: "main",
      destination,
      items: [
        {
          id: "page",
          kind: "page",
          path: "Topic 2. Field Extensions/Body.md",
          body: "# Field Extensions\nCourse notes.",
        },
      ],
    },
  ]);
  const first = await f.run(0, "file");
  assert.equal(first.profiles[0].sources.length, 2);
  const after = await f.read();
  assert.ok(after.includes(`../${topic}`), after);
  assert.doesNotMatch(after, /file:\/\//u);
  assert.deepEqual((await f.run(0, "file")).profiles[0].changes, []);
  await rm(destination, { recursive: true });
  assert.deepEqual((await f.run(0, "--apply")).profiles[0].changes, []);
  assert.equal(await f.read(), after);
  const local = `../${topic}`;
  const site = first.profiles[0].sources.find((s: { link: string }) =>
    s.link.startsWith("file:"),
  ).link;
  const path = join(
    f.config.stateRoot,
    "filing",
    `profile-${sha256(f.moduleRoot)}.json`,
  );
  const saved = JSON.parse(await readFile(path, "utf8"));
  const prior = JSON.parse(saved.body);
  const old = after.replace(local, site);
  const upgrade = async (links: string[]) => {
    const body = JSON.stringify({
      ...prior,
      teaching: prior.teaching.replace(local, site),
      links,
    });
    await writeFile(
      path,
      JSON.stringify({ ...saved, body, digest: sha256(f.moduleRoot + body) }),
    );
  };
  await f.save(old);
  await upgrade([site]);
  assert.match((await f.run(2, "--apply")).gaps.join(" "), /missing/u);
  assert.equal(await f.read(), old);
  await upgrade([local, site]);
  await f.save(old.replace("Field Extensions", "Edited heading"));
  assert.match((await f.run(2, "--apply")).gaps.join(" "), /edited/u);
  await f.save(old);
  assert.deepEqual((await f.run(0, "--apply")).profiles[0].changes, [
    paths.profile,
  ]);
  assert.equal(await f.read(), after);
  assert.deepEqual((await f.run(0, "--apply")).profiles[0].changes, []);
  await writeFile(
    join(f.moduleRoot, "MH2100_Topic_02_Another_Title.txt"),
    "MH2100 AY2026-27 Semester 1\nAnother Title\n",
  );
  assert.match(
    (await f.run(2, "--apply")).gaps.join(" "),
    /Conflicting topic/u,
  );
  assert.equal(await f.read(), after);
});

it("rechecks edits and evidence before recovering a stopped Profile publication", async (t) => {
  const f = await fixture(t);
  const old = await f.read();
  const doc = join(f.moduleRoot, "Course Outline.txt");
  await writeFile(doc, outline);
  const folder = join(f.moduleRoot, "30 Assessments");
  await mkdir(folder, { recursive: true });
  const collision = join(folder, "50 Assignments");
  await writeFile(collision, "Keep this file");
  await f.run(2, "--apply");
  assert.equal(await f.read(), old);
  assert.equal(await readFile(collision, "utf8"), "Keep this file");
  await rm(collision);
  const edited = `${old}\nMy new text.\n`;
  await f.save(edited);
  assert.match((await f.run(2, "--apply")).gaps.join(" "), /edited/u);
  assert.equal(await f.read(), edited);
  await f.save(old);
  await writeFile(doc, outline.replace("10 October", "18 October"));
  assert.match(
    (await f.run(2, "--apply")).gaps.join(" "),
    /original evidence/u,
  );
  await writeFile(doc, outline);
  assert.equal((await f.run(0, "--apply")).profiles[0].resumed, true);
  assert.match(await f.read(), /2026-10-10/u);
  assert.deepEqual((await f.run(0, "--apply")).profiles[0].changes, []);
});

it("reconciles only the seeded binding gap using a valid Task Register", async (t) => {
  const f = await fixture(t);
  const gap =
    "| Confirmed offering and enrollment | No active course or Task binding | Registration and official teaching plan |";
  await f.save(
    (await f.read()).replace(
      /(## Known Gaps[\s\S]+?\| --- \| --- \| --- \|)/u,
      `$1\n${gap}`,
    ),
  );
  await writeFile(f.register, JSON.stringify({ tasks: [] }));
  await f.run(0, "--apply");
  assert.ok((await f.read()).includes(gap));
  const tasks = JSON.stringify({ list_id: "assigned-list", tasks: [] });
  await writeFile(f.register, tasks);
  await f.run(0, "--apply");
  assert.match(await f.read(), /Registration remains unknown/u);
  assert.equal(await readFile(f.register, "utf8"), tasks);
});
