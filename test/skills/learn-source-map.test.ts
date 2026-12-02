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
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { promisify } from "node:util";
import {
  generationPath,
  headPath,
  moduleCode as canonicalModule,
} from "../controls/fixtures.js";
import { contract9Fixture } from "../controls/module-data-fixtures.js";
import { verificationFixture } from "../controls/module-verification-fixtures.js";

const onMac = { skip: process.platform !== "darwin" };
const selectorName = "01 Module Records.json";
const sourceMapName = "40 Source Map.yaml";
const moduleCode = "AB1234";
const line = (value: unknown) => `${JSON.stringify(value)}\n`;
const sha256 = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

const content = (topics: string[]) => ({
  lectures: [],
  textbook: [],
  topics,
  tutorials: [],
});
const selectedUnits = [
  { source: content(["Ten — téxt"]), unit: "10" },
  { source: content(["Two 📖"]), unit: "2" },
];
const legacy = `units:
  10:
    lectures: []
    textbook: []
    topics: [Legacy ten]
    tutorials: []
  2:
    lectures: []
    textbook: []
    topics: [Legacy two]
    tutorials: []
`;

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
        ? sha256(await readFile(path))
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

async function fixture(t: TestContext, name = moduleCode) {
  const scratch = await mkdtemp(
    join(await realpath(tmpdir()), "copied-learn-"),
  );
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const installed = join(scratch, "copied learn");
  const emptyPath = join(scratch, "empty path");
  const cwd = join(scratch, "unrelated directory");
  const module = join(scratch, name);
  const admin = join(module, "00 Module Admin");
  const legacyMap = join(admin, sourceMapName);
  await Promise.all([
    cp("skills/learn", installed, { recursive: true }),
    mkdir(emptyPath),
    mkdir(cwd),
    mkdir(admin, { recursive: true }),
  ]);
  await writeFile(legacyMap, legacy);
  const reader = join(installed, "scripts/read-source-map.js");
  const selector = join(admin, selectorName);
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
  const selectedRecord = async (
    kind: string,
    record: unknown,
    declared = kind,
  ) => {
    const bytes = line({ kind: declared, record, schemaVersion: 1 });
    const hash = sha256(bytes);
    const relative = `.academic-os/module-records/${kind}/${hash}.json`;
    const path = join(module, relative);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return { bytes, hash, path, relative };
  };
  const select = async () => {
    const definition = await selectedRecord("definition", {
      contract_version: 9,
      module: { code: moduleCode, title: "Synthetic module" },
      offering: { academic_year: "2025-2026", semester: 1 },
      schema_version: 2,
    });
    const map = await selectedRecord("source-map", { units: selectedUnits });
    const tasks = await selectedRecord("task-register", { tasks: [] });
    const textbooks = await selectedRecord("textbook-register", {
      extractions: [],
    });
    const authority = {
      identity: { academicYear: "2025-2026", code: moduleCode, semester: 1 },
      kind: "module-record-selector",
      records: {
        definition: definition.hash,
        "source-map": map.hash,
        "task-register": tasks.hash,
        "textbook-register": textbooks.hash,
      },
      schemaVersion: 1,
    };
    await writeFile(selector, line(authority));
    return { authority, map, tasks };
  };
  const refuse = async (message: RegExp) => {
    const before = await snapshot(module);
    const result = await run();
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
    assert.deepEqual(await snapshot(module), before);
  };
  return {
    admin,
    cwd,
    installed,
    module,
    reader,
    selector,
    legacyMap,
    run,
    select,
    refuse,
    selectedRecord,
  };
}

test(
  "copied learn reads exact selected units with older pins and no CLI on PATH",
  onMac,
  async (t) => {
    const { installed, module, run, select } = await fixture(t);
    const { authority, map } = await select();
    const docs = join(module, "docs");
    await mkdir(docs);
    await Promise.all([
      writeFile(
        join(module, "AGENTS.md"),
        "When the selector exists, run `academic-os migration read-records --root <module-root> --json`.\n",
      ),
      writeFile(
        join(docs, "20 Teaching Procedure.md"),
        "Read the exact selected records through `migration read-records --root <module-root> --json`.\n",
      ),
    ]);
    assert.match(
      await readFile(join(installed, "SKILL.md"), "utf8"),
      /For the Source Map read, this satisfies\s+older pinned instructions that name `migration read-records`\. Follow the live pins for all\s+other actions\./u,
    );
    const before = await snapshot(module);
    const result = await run();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "selected",
      module: moduleCode,
      selectorSha256: sha256(line(authority)),
      sourceMap: {
        path: map.relative,
        sha256: map.hash,
        units: selectedUnits,
        exerciseSets: [],
      },
    });
    assert.equal((await run()).stdout, result.stdout);
    assert.deepEqual(await snapshot(module), before);
  },
);

test(
  "copied learn verifies the complete generated Contract 9 Source Map",
  onMac,
  async (t) => {
    const { cwd, module, reader, run, refuse } = await fixture(
      t,
      canonicalModule,
    );
    const controls = contract9Fixture();
    for (const file of controls) {
      assert.equal(file.kind, "file");
      const path = join(module, file.path);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, file.bytes);
    }
    const before = await snapshot(module);
    const result = await run();
    assert.equal(result.status, 0, result.stderr);
    const selected = JSON.parse(result.stdout);
    assert.equal(selected.outcome, "canonical");
    assert.equal(selected.module, canonicalModule);
    assert.equal(
      selected.selectorSha256,
      sha256(await readFile(join(module, headPath))),
    );
    assert.equal(selected.sourceMap.availability.kind, "mapped");
    assert.deepEqual(
      selected.sourceMap.units.map(
        ({ id, label }: { id: string; label: string }) => [id, label],
      ),
      [
        ["unit:10", "10"],
        ["unit:2", "2"],
      ],
    );
    assert.equal(
      selected.sourceMap.sha256,
      sha256(await readFile(join(module, selected.sourceMap.path))),
    );
    assert.equal(selected.sourceMap.artifactPaths.length, 1);
    assert.equal(selected.sourceMap.artifactPaths[0].id, "artifact:questions");
    assert.equal((await run()).stdout, result.stdout);
    assert.deepEqual(await snapshot(module), before);

    const source = join(module, selected.sourceMap.path);
    const original = await readFile(source);
    await writeFile(source, Buffer.concat([original, Buffer.from("\n")]));
    await refuse(/controls do not match the selected generation/u);
    await writeFile(source, original);
    const replacement = join(cwd, "replacement-source-map.json");
    await writeFile(replacement, Buffer.concat([original, Buffer.from("\n")]));
    const harness = await replacementReader(cwd, "generation.json", 4);
    const changed = await run(harness, [reader, module, source, replacement]);
    assert.equal(changed.status, 1, changed.stderr);
    assert.equal(changed.stdout, "");
    assert.match(changed.stderr, /controls changed during observation/u);
    await writeFile(source, original);
    const manifest = join(module, generationPath);
    await rm(manifest);
    await refuse(/manifest differs from the selected head/u);
  },
);

test(
  "copied learn validates an empty fragment in a generated Verification control",
  onMac,
  async (t) => {
    const { module, run, refuse } = await fixture(t, canonicalModule);
    const install = async (fragmentSha256: string) => {
      const controls = contract9Fixture(
        verificationFixture(undefined, (value) => {
          if (value.role !== "learning-records" || value.schemaVersion !== 2)
            return value;
          const review = value.assessments[0];
          assert.ok(review && "recordVersion" in review);
          const criterion = review.criteria[0];
          assert.ok(
            criterion?.applicability === "applies" &&
              criterion.basis.kind === "inferred",
          );
          const [fragment] = criterion.basis.sources;
          fragment.location.length = 0;
          fragment.fragmentSha256 = fragmentSha256;
          return value;
        }),
      );
      for (const file of controls) {
        assert.equal(file.kind, "file");
        const path = join(module, file.path);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, file.bytes);
      }
    };
    await install(sha256(new Uint8Array()));
    const before = await snapshot(module);
    const result = await run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).outcome, "canonical");
    assert.deepEqual(await snapshot(module), before);
    await install("0".repeat(64));
    await refuse(/controls do not match the selected generation/u);
  },
);

test(
  "copied learn preserves ordered legacy YAML on a personal path",
  onMac,
  async (t) => {
    const name = "Personal Maths";
    const { module, run, legacyMap, refuse } = await fixture(t, name);
    const before = await snapshot(module);
    const result = await run();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "legacy",
      module: name,
      sourceMap: {
        path: `00 Module Admin/${sourceMapName}`,
        sha256: sha256(legacy),
        units: [
          { unit: "10", source: content(["Legacy ten"]) },
          { unit: "2", source: content(["Legacy two"]) },
        ],
        exerciseSets: [],
      },
    });
    assert.deepEqual(await snapshot(module), before);
    await writeFile(legacyMap, "units: [invalid]\n");
    await refuse(/invalid legacy Source Map/u);
    await rm(legacyMap);
    await refuse(/Missing or invalid legacy Source Map/u);
  },
);

test(
  "copied learn refuses inconsistent selection with valid retained YAML",
  onMac,
  async (t) => {
    const { admin, selector, select, refuse, selectedRecord } =
      await fixture(t);
    const { authority, map, tasks } = await select();
    await writeFile(map.path, "changed selected map\n");
    await refuse(/bytes differ from the digest for source-map/u);
    await rm(map.path);
    await refuse(/Selected record is missing or unreadable/u);
    await writeFile(map.path, map.bytes);
    await writeFile(tasks.path, "unreadable selected task register\n");
    await refuse(/bytes differ from the digest for task-register/u);
    await writeFile(tasks.path, tasks.bytes);

    const wrongRole = await selectedRecord(
      "source-map",
      { units: selectedUnits },
      "textbook-register",
    );
    const selectMap = (hash: string | null) =>
      writeFile(
        selector,
        line({
          ...authority,
          records: { ...authority.records, "source-map": hash },
        }),
      );
    await selectMap(wrongRole.hash);
    await refuse(/declares the wrong role/u);
    await selectMap(null);
    await refuse(/Selected Source Map is absent/u);
    await writeFile(selector, line({ ...authority, schemaVersion: 2 }));
    await refuse(/Invalid versioned JSON record/u);
    await writeFile(
      selector,
      line(authority).replace(
        '"schemaVersion":1',
        '"schemaVersion":1,"schemaVersion":1',
      ),
    );
    await refuse(/Invalid versioned JSON record/u);
    await writeFile(selector, `\uFEFF${line(authority)}`);
    await refuse(/Invalid versioned JSON record/u);
    await writeFile(selector, Buffer.from([0xff, 0xfe, 0x00]));
    await refuse(/Invalid versioned JSON record/u);
    await writeFile(selector, `${JSON.stringify(authority, null, 2)}\n`);
    await refuse(/not canonical JSON/u);
    await writeFile(
      selector,
      line({
        ...authority,
        identity: { ...authority.identity, semester: 2 },
      }),
    );
    await refuse(/Definition conflicts with the selector identity/u);

    await writeFile(selector, line(authority));
    await writeFile(join(admin, "00 Module.json"), "{}\n");
    await refuse(/Two incompatible Module control selectors/u);
    await rm(selector);
    await refuse(/Generated Contract 9 head is invalid/u);
  },
);

test(
  "copied learn refuses nonordinary authority and selected paths",
  onMac,
  async (t) => {
    const { cwd, selector, legacyMap, refuse, select } = await fixture(t);
    const { authority, map } = await select();
    await rm(selector);
    await promisify(execFile)("/usr/bin/mkfifo", [selector]);
    await refuse(/Control is not a regular file/u);
    await rm(selector);
    await symlink(legacyMap, selector);
    await refuse(/Cannot open contained ordinary control/u);
    await rm(selector);
    await writeFile(selector, line(authority));
    await rm(map.path);
    await symlink(legacyMap, map.path);
    await refuse(/Cannot open contained ordinary control/u);
    const parent = dirname(map.path);
    await rm(parent, { recursive: true });
    await symlink(cwd, parent);
    await refuse(/Cannot open contained ordinary control/u);
  },
);

test(
  "copied learn refuses a valid selector replaced during the open of selected records",
  onMac,
  async (t) => {
    const { cwd, module, reader, selector, run, select } = await fixture(t);
    const { authority } = await select();
    const replacement = join(cwd, "replacement-selector.json");
    const replacementBytes = line({
      ...authority,
      records: { ...authority.records, "task-register": null },
    });
    await writeFile(replacement, replacementBytes);
    const harness = await replacementReader(cwd, "source-map", 1);
    const result = await run(harness, [reader, module, selector, replacement]);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(
      result.stderr,
      /Module record authority changed during observation/u,
    );
    assert.equal(await readFile(selector, "utf8"), replacementBytes);
    const reset = await run();
    assert.equal(reset.status, 0, reset.stderr);
    assert.equal(
      JSON.parse(reset.stdout).selectorSha256,
      sha256(replacementBytes),
    );
  },
);
