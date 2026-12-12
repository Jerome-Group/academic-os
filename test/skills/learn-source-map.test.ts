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
import { test, type TestContext } from "node:test";
import { promisify } from "node:util";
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
function run([script, root, targetPath, replacement]) {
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
  return Function("$", "args", ObjC.unwrap(source) + "\\nreturn run(args);")(bridge, [root]);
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
