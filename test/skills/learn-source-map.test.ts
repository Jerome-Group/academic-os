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
      },
    });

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

    await writeFile(
      sourceMap,
      line({
        units: [
          units[0],
          {
            ...units[1],
            source: { ...units[1]?.source, lectures: ["../outside"] },
          },
        ],
      }),
    );
    const invalid = await readLesson("10");
    assert.equal(invalid.status, 1, invalid.stderr);
    assert.equal(invalid.stdout, "");
    assert.match(invalid.stderr, /not module-relative/u);
    await writeFile(sourceMap, source);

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
