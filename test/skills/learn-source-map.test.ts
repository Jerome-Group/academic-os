import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { promisify } from "node:util";
import { validateDefinition } from "../../src/conformance/validate-definition.js";
import { createModuleTaskRegisterStore } from "../../src/tasks/module-task-register-store.js";
import { editModuleDefinition } from "../fixtures/module-controls.js";

const onMac = { skip: process.platform !== "darwin" };
const sourceMapName = "40 Source Map.json";
const sourceMapPath = `00 Module Admin/${sourceMapName}`;
const line = (value: unknown) => `${JSON.stringify(value)}\n`;
const sha256 = (bytes: string) =>
  createHash("sha256").update(bytes).digest("hex");

const units = [
  {
    source: {
      topics: ["Ten — téxt"],
      lectures: [],
      textbook: [],
      tutorials: [],
    },
    unit: "10",
  },
  {
    source: { topics: ["Two 📖"], lectures: [], textbook: [], tutorials: [] },
    unit: "2",
  },
];
const exerciseSets = [
  {
    block: "Review",
    exercises: "Question 1",
    units: ["10", "2"],
    sources: [{ file: "Practice.md", locator: "Q1", role: "questions" }],
  },
];
const source = line({ units, exercise_sets: exerciseSets });

async function replacementReader(
  cwd: string,
  trigger: string,
  occurrence: number,
) {
  const harness = join(cwd, "replace-control.js");
  await writeFile(
    harness,
    `
ObjC.import("Foundation");
ObjC.bindFunction("rename", ["int", ["char *", "char *"]]);
function run([script, root, targetPath, replacement, ...options]) {
  const source = $.NSString.stringWithContentsOfFileEncodingError(
    script, $.NSUTF8StringEncoding, null);
  let opens = 0;
  const bridge = new Proxy($, {
    get(target, name) {
      const original = target[name];
      if (name !== "openat") return original;
      return (parent, path, flags) => {
        if (path === ${JSON.stringify(trigger)} && ++opens === ${occurrence}) {
          if ($.rename(replacement, targetPath) !== 0)
            throw new Error("Fixture replacement failed.");
        }
        return original(parent, path, flags);
      };
    },
  });
  return Function("$", "args", ObjC.unwrap(source) + "\\nreturn run(args);")(bridge, [root, ...options]);
}
`,
  );
  return harness;
}

async function snapshot(directory: string) {
  const entries = await readdir(directory, { recursive: true });
  return Promise.all(
    entries.sort().map(async (entry) => {
      const path = join(directory, entry);
      const metadata = await lstat(path);
      const value = metadata.isFile()
        ? createHash("sha256")
            .update(await readFile(path))
            .digest("hex")
        : metadata.isSymbolicLink()
          ? await readlink(path)
          : null;
      return [
        entry,
        metadata.mode,
        metadata.mtimeMs,
        metadata.ctimeMs,
        metadata.ino,
        value,
      ];
    }),
  );
}

async function fixture(t: TestContext, name = "Personal Maths") {
  const scratch = await mkdtemp(
    join(await realpath(tmpdir()), "copied-learn-"),
  );
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const installed = join(scratch, "copied learn");
  const emptyPath = join(scratch, "empty path");
  const cwd = join(scratch, "unrelated directory");
  const module = join(scratch, name);
  const admin = join(module, "00 Module Admin");
  const sourceMap = join(admin, sourceMapName);
  await Promise.all([
    cp("skills/learn", installed, { recursive: true }),
    mkdir(emptyPath),
    mkdir(cwd),
    mkdir(admin, { recursive: true }),
  ]);
  await writeFile(sourceMap, source);
  const reader = join(installed, "scripts/read-source-map.js");
  const run = (script = reader, args = [module]) =>
    new Promise<{ status: number; stdout: string; stderr: string }>(
      (resolve, reject) => {
        execFile(
          "/usr/bin/osascript",
          ["-l", "JavaScript", script, ...args],
          {
            cwd,
            env: { PATH: emptyPath, HOME: cwd, TMPDIR: scratch },
            timeout: 10_000,
          },
          (error, stdout, stderr) => {
            const status = error === null ? 0 : error.code;
            if (typeof status === "number") resolve({ status, stdout, stderr });
            else reject(error);
          },
        );
      },
    );
  const refuse = async (message: RegExp) => {
    const before = await snapshot(module);
    const result = await run();
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
    assert.deepEqual(await snapshot(module), before);
  };
  return { admin, cwd, module, reader, sourceMap, run, refuse };
}

test(
  "copied learn uses the owning Module and the sitting of the issued paper",
  onMac,
  async (t) => {
    const { admin, module, reader, run } = await fixture(
      t,
      "Modules/Y2S1/MH2100",
    );
    await writeFile(
      join(admin, "10 Module Definition.json"),
      editModuleDefinition((value) => value),
    );
    const name = (...args: string[]) =>
      run(reader, [module, "--name", ...args]);
    const before = await snapshot(module);
    const current = await name("Test 1");
    assert.equal(current.status, 0, current.stderr);
    assert.deepEqual(JSON.parse(current.stdout), {
      module: "MH2100",
      year: "2026",
      title: "MH2100 Test 1 2026",
      stem: "MH2100_Test_01_2026",
    });
    const past = await name("XX1234 Final", "AY22/23", "S2");
    assert.equal(past.status, 0, past.stderr);
    assert.deepEqual(JSON.parse(past.stdout), {
      module: "MH2100",
      year: "2023",
      title: "MH2100 2023 Final (XX1234)",
      stem: "MH2100_Final_2023_XX1234",
    });
    assert.deepEqual(await snapshot(module), before);
  },
);

test("copied learn gives Node callers the native command", async (t) => {
  const { cwd, reader } = await fixture(t);
  await assert.rejects(
    promisify(execFile)(process.execPath, [reader, "--lesson", "23"], { cwd }),
    {
      code: 1,
      stdout: "",
      stderr:
        /^Usage: \/usr\/bin\/osascript -l JavaScript <reader> <resolved-module-root> .*--lesson .*\n$/u,
    },
  );
});

test(
  "copied learn reads ordered JSON and exercise sets with no CLI on PATH",
  onMac,
  async (t) => {
    const { module, run } = await fixture(t);
    const before = await snapshot(module);
    const result = await run();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "read",
      module: "Personal Maths",
      sourceMap: {
        path: sourceMapPath,
        sha256: sha256(source),
        units,
        exerciseSets,
      },
    });
    assert.equal((await run()).stdout, result.stdout);
    assert.deepEqual(await snapshot(module), before);
  },
);

test(
  "copied learn preserves final editions independently of lecture units",
  onMac,
  async (t) => {
    const { run, refuse, sourceMap, reader, module } = await fixture(
      t,
      "XX1234",
    );
    const finals = [
      {
        questions: "30 Assessments/40 Finals/XX1234_Final_2025_Questions.pdf",
        academic_year: "2024-2025",
      },
    ];
    await writeFile(sourceMap, line({ units: [], finals }));
    const result = await run();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).sourceMap.finals, finals);
    await writeFile(sourceMap, line({ units, finals }));
    const targeted = await run(reader, [module, "--target", "2"]);
    assert.equal(targeted.status, 0, targeted.stderr);
    assert.equal(JSON.parse(targeted.stdout).sourceMap.finals, undefined);
    await writeFile(
      sourceMap,
      line({ units: [], finals: [...finals, ...finals] }),
    );
    await refuse(/Duplicate final edition/u);
  },
);

test(
  "copied learn scopes an exact target after validating the whole Source Map",
  onMac,
  async (t) => {
    const { module, reader, run, sourceMap } = await fixture(
      t,
      "Modules/Y2S1/AB1234",
    );
    const secondUnit = units[1];
    assert.ok(secondUnit);
    const before = await snapshot(module);
    const readTarget = (target: string) =>
      run(reader, [module, "--target", target]);
    const full = await run();
    assert.equal(full.status, 0, full.stderr);
    const envelope = JSON.parse(full.stdout);
    const unit = await readTarget("2");
    assert.equal(unit.status, 0, unit.stderr);
    assert.deepEqual(JSON.parse(unit.stdout), {
      ...envelope,
      sourceMap: {
        ...envelope.sourceMap,
        selection: { kind: "unit", name: "2" },
        units: [secondUnit],
        exerciseSets: [],
      },
    });
    const exercise = await readTarget("Review");
    assert.equal(exercise.status, 0, exercise.stderr);
    assert.deepEqual(JSON.parse(exercise.stdout), {
      ...envelope,
      sourceMap: {
        ...envelope.sourceMap,
        selection: { kind: "exercise-set", name: "Review" },
      },
    });
    assert.equal((await readTarget("Revi")).stdout, full.stdout);
    assert.equal((await readTarget("review")).stdout, exercise.stdout);
    assert.deepEqual(await snapshot(module), before);

    await writeFile(
      sourceMap,
      line({
        units,
        exercise_sets: [{ ...exerciseSets[0], block: "2" }],
      }),
    );
    assert.equal((await readTarget("2")).stdout, (await run()).stdout);
    await writeFile(
      sourceMap,
      line({
        units: [
          units[0],
          {
            ...secondUnit,
            source: { ...secondUnit.source, lectures: ["../outside"] },
          },
        ],
      }),
    );
    const rejected = await readTarget("10");
    assert.equal(rejected.status, 1, rejected.stderr);
    assert.equal(rejected.stdout, "");
    assert.match(rejected.stderr, /not module-relative/u);
    await writeFile(sourceMap, source);
    assert.equal((await readTarget("2")).stdout, unit.stdout);
  },
);

test("copied lesson only hints at exact prior work", onMac, async (t) => {
  const { cwd, module, reader, run, sourceMap } = await fixture(t, "AB1234");
  const lecture = "70 Learning/10 Lectures/records";
  const tutorial = "70 Learning/20 Tutorials/records";
  for (const directory of [
    "docs",
    "70 Learning/templates",
    lecture,
    tutorial,
  ]) {
    await mkdir(join(module, directory), { recursive: true });
  }
  const control = async (path: string) =>
    (await readFile(join("seed-templates", path), "utf8")).replaceAll(
      "MODULE_CODE",
      "AB1234",
    );
  const [router, procedure, preferences] = await Promise.all([
    control("AGENTS.template.md"),
    control("docs/20 Teaching Procedure.template.md"),
    control("70 Learning/templates/preferences.template.md"),
  ]);
  await Promise.all([
    writeFile(join(module, "AGENTS.md"), router),
    writeFile(join(module, "00 Module Admin/00 Module Profile.md"), "Profile"),
    writeFile(join(module, "docs/20 Teaching Procedure.md"), procedure),
    writeFile(
      join(module, "70 Learning/templates/preferences.md"),
      preferences,
    ),
  ]);

  const prior = async (name = " 02 ") => {
    const result = await run(reader, [module, "--lesson", name]);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /ADJACENT_SECRET/u);
    return JSON.parse(result.stdout).lesson.priorWork;
  };
  const record = (metadata: string, text: string) =>
    `---\ndate: 2026-12-26\n${metadata}\n---\n\n${text}\n`;
  const found = `${lecture}/0002-séance.md`;
  const exact = record(
    'unit: "2"\ntarget: "2"\nkind: session',
    "Earlier coverage λ. ADJACENT_SECRET",
  );
  const unrelated = `${lecture}/0001-2.md`;
  await writeFile(
    join(module, unrelated),
    record('unit: "2"\ntarget: "10"', "ADJACENT_SECRET"),
  );
  assert.equal(await prior(), undefined);
  await writeFile(join(module, found), exact);
  await writeFile(
    join(module, tutorial, "0001-review.md"),
    record('units: ["2", "10"]\ntarget: Review', "ADJACENT_SECRET"),
  );
  assert.deepEqual(await prior("review"), {
    path: `${tutorial}/0001-review.md`,
  });
  const secondPractice = `${tutorial}/0002-review.md`;
  await writeFile(
    join(module, secondPractice),
    record('unit: "2"\ntarget: Review\nsupersedes: "0001"', "ADJACENT_SECRET"),
  );
  assert.deepEqual(await prior("review"), {
    paths: [secondPractice, `${tutorial}/0001-review.md`],
  });
  const issued = "20 Tutorials/Issued.pdf";
  const annotated = "20 Tutorials/Annotated.pdf";
  const typed = {
    block: "Practice A",
    exercises: "Q1",
    sources: [
      { file: issued, role: "questions", locator: "Q1" },
      { file: annotated, role: "annotated questions", locator: "Q1" },
    ],
  };
  const tutorialMap = (
    blocks: (typeof typed)[],
    otherTutorials: string[] = [],
    sets = exerciseSets,
  ) =>
    line({
      units: units.map((unit) =>
        unit.unit === "2"
          ? { ...unit, source: { ...unit.source, tutorials: blocks } }
          : {
              ...unit,
              source: { ...unit.source, tutorials: otherTutorials },
            },
      ),
      exercise_sets: sets,
    });
  const oldIssued = `${tutorial}/0003-legacy.md`;
  await writeFile(
    join(module, oldIssued),
    record(`unit: "2"\ntarget: "${issued}"`, "ADJACENT_SECRET"),
  );
  await writeFile(
    join(module, tutorial, "0004-annotated.md"),
    record(
      `unit: "2"\ntarget: "${annotated}"\nsources: [{file: "${issued}"}]`,
      "ADJACENT_SECRET",
    ),
  );
  await writeFile(sourceMap, tutorialMap([typed]));
  assert.deepEqual(await prior(typed.block), { path: oldIssued });
  await writeFile(
    sourceMap,
    tutorialMap([typed, { ...typed, block: "Practice B" }]),
  );
  assert.deepEqual(await prior(typed.block), { status: "fallback" });
  const dotted = "20 Tutorials/./Issued.pdf";
  const shared = (file: string) => ({
    ...typed,
    block: "Practice B",
    sources: [{ file, role: "questions", locator: "Q2" }],
  });
  await writeFile(sourceMap, tutorialMap([typed, shared(dotted)]));
  assert.deepEqual(
    await prior(typed.block),
    { status: "fallback" },
    "a dotted sibling path leaves the legacy owner ambiguous",
  );

  await writeFile(sourceMap, tutorialMap([typed], [dotted]));
  assert.deepEqual(await prior(typed.block), { status: "fallback" });
  await mkdir(join(module, "20 Tutorials"));
  await writeFile(join(module, issued), "synthetic source");
  const lower = "20 Tutorials/issued.pdf";
  const caseSensitive = await lstat(join(module, lower)).then(
    () => false,
    (error) => {
      assert.equal(error.code, "ENOENT");
      return true;
    },
  );
  if (caseSensitive) await writeFile(join(module, lower), "distinct source");
  await writeFile(sourceMap, tutorialMap([typed, shared(lower)]));
  assert.deepEqual(
    await prior(typed.block),
    caseSensitive ? { path: oldIssued } : { status: "fallback" },
    "case-sensitive volumes can keep the two legacy owners distinct",
  );
  const casePacket = await run(reader, [module, "--lesson", typed.block]);
  assert.equal(casePacket.status, 0, casePacket.stderr);
  assert.deepEqual(
    JSON.parse(casePacket.stdout).sourceMap.units[0].source.tutorials,
    caseSensitive ? [typed] : [typed, shared(lower)],
  );

  const aliasRecord = (target: string) =>
    record(`unit: "2"\ntarget: "${target}"`, "ADJACENT_SECRET");
  await writeFile(sourceMap, tutorialMap([typed]));
  await writeFile(join(module, oldIssued), aliasRecord(dotted));
  assert.deepEqual(await prior(typed.block), { status: "fallback" });
  await writeFile(
    sourceMap,
    tutorialMap(
      [{ ...typed, sources: shared(dotted).sources }],
      [],
      [
        {
          block: "Review",
          exercises: "Q3",
          units: ["2"],
          sources: [{ file: issued, locator: "Q3", role: "questions" }],
        },
      ],
    ),
  );
  assert.deepEqual(await prior(typed.block), { status: "fallback" });
  await writeFile(join(module, oldIssued), aliasRecord(issued));
  const alternate = "20 Tutorials/Reissue.pdf";
  const secondSheet = { file: alternate, role: "questions", locator: "Q2" };
  const otherEdition = `${tutorial}/0005-reissue.md`;
  await writeFile(
    join(module, otherEdition),
    record(
      `unit: "2"\ntarget: "${alternate}"\nsupersedes: "0003"`,
      "ADJACENT_SECRET",
    ),
  );
  await writeFile(
    sourceMap,
    tutorialMap([{ ...typed, sources: [...typed.sources, secondSheet] }]),
  );
  assert.deepEqual(await prior(typed.block), {
    paths: [otherEdition, oldIssued],
  });
  const deck = { file: issued, role: "notes", locator: "Activity" };
  await writeFile(sourceMap, tutorialMap([{ ...typed, sources: [deck] }]));
  assert.deepEqual(await prior(typed.block), { path: oldIssued });
  await writeFile(
    sourceMap,
    tutorialMap([{ ...typed, sources: [deck, secondSheet] }]),
  );
  assert.deepEqual(await prior(typed.block), { path: otherEdition });
  await writeFile(sourceMap, source);

  const before = await snapshot(module);
  assert.deepEqual(await prior(), { path: found });
  assert.deepEqual(await snapshot(module), before);
  assert.equal(await prior("missing"), undefined);

  const large = exact + "λ".repeat(4096);
  await writeFile(join(module, found), large);
  assert.deepEqual(await prior(), { path: found });
  const legacy = record('unit: "2"', "Earlier legacy coverage.");
  await writeFile(join(module, found), legacy);
  assert.deepEqual(await prior(), { path: found });
  const successor = `${lecture}/0003-correction.md`;
  await writeFile(join(module, successor), exact);
  assert.deepEqual(await prior(), { paths: [successor, found] });
  const correction = record(
    'unit: "2"\ntarget: "2"\nsupersedes: "0002"',
    "Corrected scope.",
  );
  await writeFile(join(module, successor), correction);
  assert.deepEqual(await prior(), { path: successor });

  const referenced = (digest: string, part: string, replaces = "") =>
    record(
      `unit: "2"\nsources: [{file: "Notes.pdf", locator: "${part}", sha256: "${digest.repeat(64)}"}]${replaces}`,
      "ADJACENT_SECRET",
    );
  await writeFile(join(module, found), referenced("a", "Q1"));
  for (const [edition, part] of [
    ["a", "Q2"],
    ["b", "Q1"],
    ["a", "Q1"],
  ] as const) {
    await writeFile(
      join(module, successor),
      referenced(edition, part, '\nsupersedes: "0002"'),
    );
    assert.deepEqual(await prior(), {
      path: successor,
      ...(edition === "a" && part === "Q1" ? {} : { replacedPaths: [found] }),
    });
  }
  await writeFile(join(module, found), legacy);
  await writeFile(join(module, successor), correction);

  const replica = `${lecture}/0002-séance (1).md`;
  await writeFile(join(module, replica), legacy);
  assert.deepEqual(await prior(), { path: successor });
  await writeFile(
    join(module, replica),
    record('unit: "2"\ntarget: "10"', "ADJACENT_SECRET"),
  );
  assert.deepEqual(await prior(), { path: successor });
  await writeFile(join(module, replica), `${legacy}A different session.\n`);
  assert.deepEqual(await prior(), {
    paths: [successor, replica, found],
    status: "fallback",
  });

  const replacementCollision = `${lecture}/0003-correction (1).md`;
  await rm(join(module, replica));
  await writeFile(
    join(module, replacementCollision),
    record('unit: "2"\ntarget: "10"', "ADJACENT_SECRET"),
  );
  assert.deepEqual(await prior(), { path: successor });
  await rm(join(module, replacementCollision));
  await writeFile(
    join(module, found),
    record('unit: "2"\nmode: practice', "Practice."),
  );
  await writeFile(
    join(module, successor),
    record('unit: "2"\nmode: review\nsupersedes: "0002"', "Review."),
  );
  assert.deepEqual(await prior(), { paths: [successor, found] });
  await writeFile(join(module, found), legacy);
  assert.deepEqual(await prior(), {
    paths: [successor, found],
    status: "fallback",
  });
  await writeFile(
    join(module, successor),
    record('unit: "2"\ntarget: "10"\nsupersedes: "0002"', "ADJACENT_SECRET"),
  );
  assert.deepEqual(await prior(), { path: found });
  await rm(join(module, successor));

  await writeFile(join(module, found), large);
  await writeFile(join(module, replica), large);
  assert.deepEqual(await prior(), { path: found });
  await writeFile(join(module, replica), `${large}Different suffix.`);
  assert.deepEqual(await prior(), { paths: [replica, found] });
  const oversizedReplica = `${large}${"λ".repeat(32768)}`;
  await writeFile(join(module, found), oversizedReplica);
  await writeFile(join(module, replica), oversizedReplica);
  assert.deepEqual(await prior(), {
    paths: [replica, found],
    status: "fallback",
  });
  await rm(join(module, replica));

  await writeFile(
    join(module, "AGENTS.md"),
    `${router}\nRead custom records.\n`,
  );
  assert.equal(await prior(), undefined);
  await writeFile(join(module, "AGENTS.md"), router);
  await writeFile(
    sourceMap,
    line({
      units: [...units, { ...units[1], unit: "02" }],
      exercise_sets: exerciseSets,
    }),
  );
  assert.equal(await prior(), undefined);
  await writeFile(sourceMap, source);

  const outside = join(cwd, "outside.md");
  await writeFile(outside, record('unit: "2"', "ADJACENT_SECRET"));
  await rm(join(module, found));
  await symlink(outside, join(module, found));
  assert.deepEqual(await prior(), { status: "fallback" });
  await rm(join(module, found));
  await writeFile(join(module, found), exact);

  const hidden = join(cwd, "hidden records");
  await mkdir(hidden);
  await writeFile(join(hidden, "0001-session.md"), exact);
  const moved = join(cwd, "ordinary records");
  await rename(join(module, lecture), moved);
  await symlink(hidden, join(module, lecture));
  assert.deepEqual(await prior(), { status: "fallback" });
  await rm(join(module, lecture));
  await rename(moved, join(module, lecture));

  // Long names force a second native directory batch before we reach 31 entries.
  for (let index = 3; index < 32; index++) {
    await writeFile(
      join(module, lecture, `${index}-${"unrelated".repeat(16)}.md`),
      "ADJACENT_SECRET",
    );
  }
  assert.deepEqual(await prior(), { path: found });
  for (let index = 32; index < 40; index++) {
    await writeFile(
      join(module, lecture, `${index}-session.md`),
      record('unit: "2"', "Another exact session."),
    );
  }
  assert.deepEqual(await prior(), { status: "fallback" });
  for (let index = 32; index < 40; index++)
    await rm(join(module, lecture, `${index}-session.md`));

  const malformed = join(module, lecture, "0040-malformed.md");
  await writeFile(malformed, `---\n${"x".repeat(2048)}\n---\n`);
  assert.deepEqual(await prior(), { status: "fallback" });
  await rm(malformed);
  for (let index = 32; index < 66; index++)
    await writeFile(join(module, lecture, `${index}-other.md`), "");
  assert.deepEqual(await prior(), { status: "fallback" });
});

test(
  "copied learn bundles live lesson controls and a checked target",
  onMac,
  async (t) => {
    const { cwd, module, run, reader, sourceMap } = await fixture(t, "AB1234");
    const router = "AGENTS.md";
    const profile = "00 Module Admin/00 Module Profile.md";
    const procedure = "docs/20 Teaching Procedure.md";
    const preferences = "70 Learning/templates/preferences.md";
    const localPreferences = "70 Learning/preferences.local.md";
    await mkdir(join(module, "docs"));
    await mkdir(join(module, "70 Learning/templates"), { recursive: true });
    const stock = (
      await readFile(
        "seed-templates/docs/20 Teaching Procedure.template.md",
        "utf8",
      )
    ).replaceAll("MODULE_CODE", "AB1234");
    const customized = stock.replace(
      "## Direct teaching",
      "## Direct teaching\n\nLocal convention — use λ 📖.",
    );
    await Promise.all([
      writeFile(join(module, router), "# Active router\n"),
      writeFile(join(module, profile), "Active Profile\n"),
      writeFile(join(module, procedure), customized),
      writeFile(join(module, preferences), "Shared preferences\n"),
    ]);

    const readLesson = (target = "  REVIEW  ") =>
      run(reader, [module, "--lesson", target]);
    const before = await snapshot(module);
    const direct = await readLesson();
    assert.equal(direct.status, 0, direct.stderr);
    const targeted = await run(reader, [module, "--target", "Review"]);
    assert.equal(targeted.status, 0, targeted.stderr);
    const checked = JSON.parse(direct.stdout);
    assert.deepEqual(checked, {
      ...JSON.parse(targeted.stdout),
      lesson: {
        router: { path: router, text: "# Active router\n" },
        profile: { path: profile, text: "Active Profile\n" },
        procedure: {
          path: procedure,
          scope: "direct",
          text: customized.slice(0, customized.indexOf("## Activity targets")),
        },
        preferences: { path: preferences, text: "Shared preferences\n" },
      },
    });
    assert.deepEqual(await snapshot(module), before);

    const [stockRouter, stockPreferences] = await Promise.all([
      readFile("seed-templates/AGENTS.template.md", "utf8").then((text) =>
        text.replaceAll("MODULE_CODE", "AB1234"),
      ),
      readFile(
        "seed-templates/70 Learning/templates/preferences.template.md",
        "utf8",
      ),
    ]);
    await Promise.all([
      writeFile(join(module, router), stockRouter),
      writeFile(join(module, procedure), stock),
      writeFile(join(module, preferences), stockPreferences),
    ]);
    const compact = await readLesson();
    assert.equal(compact.status, 0, compact.stderr);
    assert.deepEqual(JSON.parse(compact.stdout), {
      ...JSON.parse(targeted.stdout),
      lesson: {
        router: { path: router, stock: true },
        profile: { path: profile, text: "Active Profile\n" },
        procedure: { path: procedure, stock: true },
        preferences: { path: preferences, stock: true },
        priorWork: { status: "fallback" },
      },
    });

    const block = {
      block: "Named practice",
      exercises: "Q1–Q3",
      sources: [
        { file: "Issued.pdf", locator: "Q1–Q3", role: "questions" },
        { file: "Scheme.pdf", locator: "Q1–Q3", role: "solutions" },
      ],
    };
    const sibling = {
      ...block,
      block: "Other practice",
      sources: [{ file: "Reserved.pdf", locator: "Q4", role: "solutions" }],
    };
    const sharedSheet = {
      ...block,
      block: "Shared sheet",
      sources: [{ file: "./Issued.pdf", locator: "Q4", role: "questions" }],
    };
    const secondBlock = {
      ...block,
      sources: [{ file: "Éxtra.pdf", locator: "Q3", role: "questions" }],
    };
    const withTutorials = units.map((unit, i) => ({
      ...unit,
      source: {
        ...unit.source,
        tutorials: [
          sibling,
          "Legacy.md",
          sharedSheet,
          "E\u0301xtra.pdf",
          i === 0 ? block : secondBlock,
        ],
      },
    }));
    await writeFile(sourceMap, line({ units: withTutorials }));
    const sourceSnapshot = await snapshot(module);
    const narrow = await readLesson("Named practice");
    assert.equal(narrow.status, 0, narrow.stderr);
    const wide = await run(reader, [module, "--target", "Named practice"]);
    assert.equal(wide.status, 0, wide.stderr);
    const selected = JSON.parse(wide.stdout).sourceMap;
    assert.deepEqual(JSON.parse(narrow.stdout).sourceMap, {
      ...selected,
      units: withTutorials.map((unit, i) => ({
        ...unit,
        source: {
          ...unit.source,
          tutorials: [
            sharedSheet,
            "E\u0301xtra.pdf",
            i === 0 ? block : secondBlock,
          ],
        },
      })),
    });
    assert.deepEqual(selected.units, withTutorials);
    assert.deepEqual(await snapshot(module), sourceSnapshot);

    for (const [path, original] of [
      [router, stockRouter],
      [procedure, stock],
      [preferences, stockPreferences],
      [localPreferences, undefined],
    ] as const) {
      const control = join(module, path);
      await writeFile(control, `${original ?? ""}\nUse sibling blocks here.\n`);
      const local = await readLesson("Named practice");
      assert.equal(local.status, 0, local.stderr);
      assert.deepEqual(JSON.parse(local.stdout).sourceMap, selected, path);
      if (original === undefined) await rm(control);
      else await writeFile(control, original);
    }

    await writeFile(
      sourceMap,
      line({
        units: withTutorials,
        exercise_sets: [{ ...exerciseSets[0], block: "named practice" }],
      }),
    );
    const ambiguous = await readLesson("Named practice");
    assert.equal(ambiguous.status, 0, ambiguous.stderr);
    assert.deepEqual(
      JSON.parse(ambiguous.stdout).sourceMap,
      JSON.parse((await run()).stdout).sourceMap,
    );

    await writeFile(
      sourceMap,
      line({
        units: [
          ...withTutorials,
          {
            unit: "Unselected",
            source: { ...units[0]?.source, lectures: ["../outside.pdf"] },
          },
        ],
      }),
    );
    const offTarget = await readLesson("Named practice");
    assert.equal(offTarget.status, 1, offTarget.stderr);
    assert.equal(offTarget.stdout, "");
    assert.match(offTarget.stderr, /not module-relative/u);
    await writeFile(sourceMap, source);

    const editedRouter = `${stockRouter}\nRead the named local guidance first.\n`;
    const editedPreferences = stockPreferences.replace("Module's", "course’s");
    await Promise.all([
      writeFile(join(module, router), editedRouter),
      writeFile(join(module, procedure), customized),
      writeFile(join(module, preferences), editedPreferences),
    ]);
    const edited = await readLesson();
    assert.equal(edited.status, 0, edited.stderr);
    assert.deepEqual(JSON.parse(edited.stdout).lesson, {
      ...checked.lesson,
      router: { path: router, text: editedRouter },
      preferences: { path: preferences, text: editedPreferences },
    });

    await writeFile(join(module, preferences), Buffer.from([0xc0, 0xaf]));
    const malformed = await readLesson();
    assert.equal(malformed.status, 1, malformed.stderr);
    assert.equal(malformed.stdout, "");
    assert.match(malformed.stderr, /Control contains invalid UTF-8/u);
    await writeFile(join(module, preferences), editedPreferences);

    await writeFile(
      join(module, localPreferences),
      "Keep this personal preference.\n",
    );
    const unknownTarget = await readLesson("unknown");
    assert.equal(unknownTarget.status, 0, unknownTarget.stderr);
    const unknownLesson = JSON.parse(unknownTarget.stdout);
    assert.deepEqual(unknownLesson.lesson.localPreferences, {
      path: localPreferences,
      text: "Keep this personal preference.\n",
    });
    const plain = await run();
    assert.equal(plain.status, 0, plain.stderr);
    assert.deepEqual(
      unknownLesson.sourceMap,
      JSON.parse(plain.stdout).sourceMap,
    );
    for (const fallback of [
      customized.replace("## Activity targets", "## Activity targéts"),
      `${customized}\nA local restriction follows the stock tail.\n`,
      "# Teaching Procedure\n\nOlder local procedure.\n",
    ]) {
      await writeFile(join(module, procedure), fallback);
      const result = await readLesson("unknown");
      assert.equal(result.status, 0, result.stderr);
      const observed = JSON.parse(result.stdout);
      assert.deepEqual(observed.lesson.procedure, {
        path: procedure,
        scope: "full",
        text: fallback,
      });
    }

    await rm(join(module, localPreferences));
    await symlink(join(module, preferences), join(module, localPreferences));
    const linked = await readLesson();
    assert.equal(linked.status, 1, linked.stderr);
    assert.equal(linked.stdout, "");
    assert.match(linked.stderr, /preferences\.local\.md/u);
    await rm(join(module, localPreferences));
    const replacement = join(cwd, "changed-preferences.md");
    await writeFile(replacement, "Changed during observation.\n");
    const harness = await replacementReader(cwd, "preferences.md", 4);
    const changed = await run(harness, [
      reader,
      module,
      join(module, preferences),
      replacement,
      "--lesson",
      "Review",
    ]);
    assert.equal(changed.status, 1, changed.stderr);
    assert.equal(changed.stdout, "");
    assert.match(changed.stderr, /Lesson control changed during observation/u);
    assert.equal((await readLesson()).status, 0);
    await rm(join(module, procedure));
    const missing = await readLesson();
    assert.equal(missing.status, 1, missing.stderr);
    assert.equal(missing.stdout, "");
    assert.match(
      missing.stderr,
      /Missing lesson control: docs\/20 Teaching Procedure\.md/u,
    );
  },
);

test(
  "copied learn resolves padded names and keeps all tutorial coverage and source roles",
  onMac,
  async (t) => {
    const { module, reader, run, sourceMap } = await fixture(t);
    const readTarget = (target: string) =>
      run(reader, [module, "--target", target]);
    const tutorial = {
      block: "Tutorial 09",
      exercises: "Questions 1–4",
      sources: [
        { file: "Issued.pdf", locator: "Q1–4", role: "questions" },
        { file: "Annotated.pdf", locator: "Q1–4", role: "annotated questions" },
        {
          file: "Solutions.pdf",
          locator: "Q1–3",
          role: "solutions",
          missing: ["Q4 solution"],
        },
      ],
    };
    const [first, second] = units;
    assert.ok(first && second);
    const scope = [
      {
        unit: "Chapter 06",
        source: {
          ...first.source,
          teaching_weeks: [10],
          tutorials: [tutorial],
        },
      },
      { unit: "Handout 0", source: first.source },
      { unit: "Handout 00", source: second.source },
      {
        unit: "Chapter 07",
        source: {
          ...second.source,
          teaching_weeks: [11],
          tutorials: [{ ...tutorial, exercises: "Question 4" }],
        },
      },
    ];
    await writeFile(sourceMap, line({ units: scope }));
    const full = await run();
    assert.equal(full.status, 0, full.stderr);
    const chapter = await readTarget("  CHAPTER  6 ");
    assert.equal(chapter.status, 0, chapter.stderr);
    assert.deepEqual(JSON.parse(chapter.stdout).sourceMap, {
      ...JSON.parse(full.stdout).sourceMap,
      selection: { kind: "unit", name: "Chapter 06" },
      units: [scope[0]],
    });
    const match = await readTarget("tutorial 9");
    assert.equal(match.status, 0, match.stderr);
    assert.deepEqual(JSON.parse(match.stdout).sourceMap, {
      ...JSON.parse(full.stdout).sourceMap,
      selection: { kind: "tutorial", name: "Tutorial 09" },
      units: [scope[0], scope[3]],
    });
    assert.equal((await readTarget("Tutorial 09")).stdout, match.stdout);
    assert.equal((await readTarget("Handout 0")).stdout, full.stdout);
    assert.equal((await readTarget("Handout 000")).stdout, full.stdout);

    await writeFile(
      sourceMap,
      line({
        units: [
          ...scope,
          {
            unit: "Chapter 08",
            source: {
              ...second.source,
              tutorials: [{ ...tutorial, block: "Tutorial 9" }],
            },
          },
        ],
      }),
    );
    assert.equal((await readTarget("Tutorial 9")).stdout, (await run()).stdout);
  },
);

test(
  "copied learn validates an explicit personal teaching root under Research",
  onMac,
  async (t) => {
    const { admin, module, reader, run } = await fixture(
      t,
      "Modules/Research/Personal Study",
    );
    const definitionPath = "00 Module Admin/10 Module Definition.json";
    const definition = editModuleDefinition((value) => ({
      ...value,
      module: { code: "EX0001", title: "Personal Study" },
      exceptions: [
        {
          rule: "MF-ROOT-001",
          reason: "Standalone local location",
          evidence: ["course-site"],
        },
      ],
    }));
    const path = join(admin, "10 Module Definition.json");
    const readPersonal = () => run(reader, [module, "--personal"]);
    assert.match((await readPersonal()).stderr, /No readable control/u);
    await writeFile(path, definition);
    await writeFile(join(module, "AGENTS.md"), "# Personal Study\n");
    const before = await snapshot(module);
    const outcome = await readPersonal();
    assert.equal(outcome.status, 0, outcome.stderr);
    const result = JSON.parse(outcome.stdout);
    assert.deepEqual(result.definition, {
      path: definitionPath,
      sha256: sha256(definition),
      code: "EX0001",
      title: "Personal Study",
      academicYear: "2026-2027",
      semester: 1,
    });
    assert.equal(result.sourceMap.sha256, sha256(source));
    assert.deepEqual(await snapshot(module), before);

    await writeFile(
      path,
      definition.replace(
        '"schema_version": 3',
        '"schema_version": 3, "schema_version": 3',
      ),
    );
    const ambiguous = await readPersonal();
    assert.equal(ambiguous.status, 1);
    assert.match(ambiguous.stderr, /Duplicate object key/u);
    assert.equal(ambiguous.stdout, "");
    await rm(path);
    await symlink(join(module, "AGENTS.md"), path);
    const linked = await readPersonal();
    assert.equal(linked.status, 1);
    assert.equal(linked.stdout, "");
  },
);

test(
  "copied learn admits an evidenced non-semester workspace only through --personal",
  onMac,
  async (t) => {
    const { admin, cwd, module, reader, run } = await fixture(t, "EXAM");
    const path = join(admin, "10 Module Definition.json");
    const readPersonal = () => run(reader, [module, "--personal"]);
    const exceptions = [
      {
        rule: "MF-ROOT-001",
        reason: "Standalone local location",
        evidence: ["owner"],
      },
      {
        rule: "MF-DEFINITION-001",
        reason: "No academic term",
        evidence: ["owner"],
      },
      { rule: "MF-LEARNING-002", reason: "Project order", evidence: ["owner"] },
    ];
    const offering = {
      academic_year: "unknown",
      semester: "unknown",
      status: "active",
    };
    const ownerEvidence = {
      source: "Owner instructions",
      checked_at: "2026-12-26",
    };
    const definition = (fields: Record<string, unknown> = {}) =>
      editModuleDefinition((value) => ({
        ...value,
        module: { code: "EXAM", title: "Independent competition" },
        offering,
        evidence: { ...value.evidence, owner: ownerEvidence },
        exceptions,
        ...fields,
      }));
    const bytes = definition();
    await writeFile(path, bytes);
    const before = await snapshot(module);
    const result = await readPersonal();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).definition, {
      path: "00 Module Admin/10 Module Definition.json",
      sha256: sha256(bytes),
      code: "EXAM",
      title: "Independent competition",
      academicYear: "unknown",
      semester: "unknown",
    });
    assert.equal(JSON.parse((await run()).stdout).definition, undefined);
    assert.ok(
      validateDefinition(bytes, "EXAM", "Y2S1").findings.some(
        ({ status }) => status === "fail",
      ),
    );
    const store = createModuleTaskRegisterStore({
      moduleRoot: module,
      module: "EXAM",
      semester: "Y2S1",
      stateRoot: cwd,
    });
    await assert.rejects(() => store.read(), { code: "invalid-target" });
    assert.deepEqual(await snapshot(module), before);
    assert.deepEqual(await readdir(cwd), []);

    for (const [control, problem] of [
      [{ exceptions: exceptions.slice(1) }, /MF-ROOT-001/u],
      [
        { exceptions: [exceptions[0]] },
        /requires an evidenced MF-DEFINITION-001/u,
      ],
      [
        { exceptions: [...exceptions, { ...exceptions[0], rule: "garbage" }] },
        /unknown Module rule/u,
      ],
      [
        {
          exceptions: [
            { ...exceptions[0], evidence: ["absent"] },
            ...exceptions.slice(1),
          ],
        },
        /undeclared evidence/u,
      ],
      [
        {
          evidence: { owner: { ...ownerEvidence, checked_at: "2026-02-30" } },
        },
        /checked_at/u,
      ],
      [
        { offering: { ...offering, academic_year: "2026-2027" } },
        /academic_year/u,
      ],
      [{ offering: { ...offering, status: "cancelled" } }, /offering.status/u],
      [
        { module: { code: "EX0001", title: "Independent competition" } },
        /uppercase letters only/u,
      ],
      [{ contract_version: 9 }, /requires upgrade/u],
      [{ offering: { ...offering, extra: true } }, /undeclared field/u],
    ] as const) {
      await writeFile(path, definition(control));
      const rejected = await readPersonal();
      assert.equal(rejected.status, 1, rejected.stderr);
      assert.equal(rejected.stdout, "");
      assert.match(rejected.stderr, problem);
    }
  },
);

test(
  "copied learn refuses malformed, missing, and nonordinary maps",
  onMac,
  async (t) => {
    const { admin, cwd, sourceMap, refuse } = await fixture(t);
    await writeFile(sourceMap, '{"units":[],"units":[]}');
    await refuse(/Duplicate object key/u);
    await writeFile(sourceMap, `\uFEFF${source}`);
    await refuse(/JSON/u);
    await writeFile(sourceMap, source + "\0");
    await refuse(/JSON/u);
    await writeFile(sourceMap, Buffer.from([0xff, 0xfe, 0x00]));
    await refuse(/invalid UTF-8/u);
    await rm(sourceMap);
    await writeFile(join(admin, "40 Source Map.yaml"), "units: {}\n");
    await refuse(/No readable control/u);
    await promisify(execFile)("/usr/bin/mkfifo", [sourceMap]);
    await refuse(/Control is not a regular file/u);
    await rm(sourceMap);
    const replacement = join(cwd, "replacement.json");
    await writeFile(replacement, source);
    await symlink(replacement, sourceMap);
    await refuse(/Cannot open contained ordinary control/u);
  },
);

test(
  "copied learn refuses replacement during a Source Map read",
  onMac,
  async (t) => {
    const { cwd, module, reader, sourceMap, run } = await fixture(t);
    const replacement = join(cwd, "replacement.json");
    const replacementBytes = line({ units: [] });
    await writeFile(replacement, replacementBytes);
    const harness = await replacementReader(cwd, sourceMapName, 4);
    const result = await run(harness, [reader, module, sourceMap, replacement]);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /Source Map changed during observation/u);
    assert.equal(await readFile(sourceMap, "utf8"), replacementBytes);
    const reset = await run();
    assert.equal(reset.status, 0, reset.stderr);
    assert.equal(
      JSON.parse(reset.stdout).sourceMap.sha256,
      sha256(replacementBytes),
    );
  },
);

test(
  "the installed week reader lists titles, keeps answers private and refuses linked weeks",
  onMac,
  async (t) => {
    const { run, cwd, reader } = await fixture(t);
    const root = join(cwd, "AB1234");
    const folder = join(root, "Media Gallery", "Week 2");
    await mkdir(folder, { recursive: true });
    const show = (week: string) => run(reader, [root, "--week", week]);
    assert.deepEqual(JSON.parse((await show("2")).stdout).transcripts, []);
    const name = "AB1234-2026-01-16-Final Review.txt";
    await writeFile(join(folder, name), "Unrequested private answer");
    const output = await show("2");
    assert.equal(output.status, 0, output.stderr);
    assert.deepEqual(JSON.parse(output.stdout), {
      module: "AB1234",
      outcome: "read",
      week: 2,
      folder: "Media Gallery/Week 2",
      transcripts: [
        {
          path: "Media Gallery/Week 2/" + name,
          date: "2026-01-16",
          purpose: "Final Review",
        },
      ],
    });
    const lesson = name.replace(/\.txt$/u, ".md");
    await writeFile(join(folder, lesson), "Unrequested visual answer");
    await mkdir(join(folder, "assets"));
    const lessons = await show("2");
    assert.equal(lessons.status, 0, lessons.stderr);
    assert.deepEqual(JSON.parse(lessons.stdout).transcripts, [
      {
        date: "2026-01-16",
        purpose: "Final Review",
        path: `Media Gallery/Week 2/${lesson}`,
      },
    ]);
    await symlink(
      join(folder, name),
      join(folder, "AB1234-2026-01-17-Tutorial.md"),
    );
    assert.equal((await show("2")).status, 1);
    await rm(join(folder, "AB1234-2026-01-17-Tutorial.md"));
    for (const value of ["14", "0", "../../2", "02", ""])
      assert.equal((await show(value)).status, 1);
    await symlink(folder, join(root, "Media Gallery", "Week 3"));
    assert.equal((await show("3")).status, 1);
    await symlink(
      join(folder, name),
      join(folder, "AB1234-2026-01-17-Lecture.txt"),
    );
    assert.equal((await show("2")).status, 1);
  },
);
