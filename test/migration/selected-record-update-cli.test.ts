import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { sha256 } from "../../src/controls/canonical-json.js";
import { line } from "../../src/migration/record-activation-plan.js";
import { withModuleRecordOwner } from "../../src/mounted/module-record-owner.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "selected-record-update-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const drive = join(root, "Drive"),
    state = join(root, "state"),
    moduleRoot = join(drive, "Modules/Y1S1/AB1234"),
    selectorPath = join(moduleRoot, "00 Module Admin/01 Module Records.json"),
    candidate = join(root, "candidate.json"),
    config = join(root, "config.json");
  await mkdir(dirname(selectorPath), { recursive: true });
  await mkdir(state, { mode: 0o700 });
  const definition = {
    schema_version: 2,
    contract_version: 3,
    module: { code: "AB1234", title: "Fixture" },
    offering: { academic_year: "2025-2026", semester: 1, status: "past" },
    structure: {
      tutorials: { layout: "flat" },
      assessments: {
        quizzes: { enabled: false },
        tests: { enabled: false },
        assignments: { enabled: false },
      },
      projects: { enabled: false },
      labs: { enabled: false },
      resource_categories: [],
    },
    sources: {
      ntulearn: [
        { role: "primary", destination: "NTULearn", evidence: ["catalogue"] },
      ],
    },
    evidence: {
      catalogue: { source: "Catalogue.pdf", checked_at: "2026-11-29" },
    },
    exceptions: [],
  };
  const extraction = {
    book: "book",
    number: 1,
    title: "First",
    pages: [1, 2],
    file: "AB1234_Book_Chapter_01_First.pdf",
    source_sha256: "a".repeat(64),
  };
  const pathFor = (role: string, digest: string) =>
    join(moduleRoot, ".academic-os/module-records", role, `${digest}.json`);
  const seed = async (kind: string, record: unknown) => {
    const bytes = line({ kind, record, schemaVersion: 1 });
    const digest = sha256(bytes);
    await mkdir(dirname(pathFor(kind, digest)), { recursive: true });
    await writeFile(pathFor(kind, digest), bytes);
    return digest;
  };
  const selector = {
    kind: "module-record-selector",
    schemaVersion: 1,
    identity: { code: "AB1234", academicYear: "2025-2026", semester: 1 },
    records: {
      definition: await seed("definition", definition),
      "source-map": await seed("source-map", { units: [] }),
      "textbook-register": await seed("textbook-register", { extractions: [] }),
      "task-register": null,
    },
  };
  await writeFile(selectorPath, line(selector));
  await writeFile(
    join(dirname(selectorPath), "10 Module Definition.yaml"),
    "# retained legacy source\n",
  );
  await writeFile(
    config,
    JSON.stringify({
      driveMount: drive,
      stateRoot: state,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { root: "Modules/Y1S1", status: "active", modules: ["AB1234"] },
      },
    }),
  );
  const prepare = async (
    role = "definition",
    record: unknown = {
      ...definition,
      module: { ...definition.module, title: "Updated" },
    },
  ) => {
    const bytes = line({ kind: role, record, schemaVersion: 1 });
    await writeFile(candidate, bytes);
    return [
      "--config",
      config,
      "--semester",
      "Y1S1",
      "--module",
      "AB1234",
      "--role",
      role,
      "--candidate",
      candidate,
      "--expected-selector-sha256",
      sha256(line(selector)),
      "--candidate-sha256",
      sha256(bytes),
      "--json",
    ];
  };
  return {
    root,
    state,
    moduleRoot,
    selectorPath,
    selector,
    candidate,
    definition,
    extraction,
    pathFor,
    prepare,
  };
}
test("compiled preview/apply/repeat preserves other roles and immutable history", async (t) => {
  const f = await fixture(t),
    args = await f.prepare();
  const original = await readFile(f.selectorPath);
  const previousRecord = await readFile(
    f.pathFor("definition", f.selector.records.definition),
  );
  const preview = await runCli("module", "records", "preview", ...args);
  assert.equal(preview.exitCode, 0, preview.stdout);
  assert.equal(JSON.parse(preview.stdout).outcome, "previewed");
  assert.deepEqual(await readFile(f.selectorPath), original);
  const applied = await runCli("module", "records", "apply", ...args);
  assert.equal(applied.exitCode, 0, applied.stdout);
  const current = JSON.parse(await readFile(f.selectorPath, "utf8"));
  assert.equal(current.records["source-map"], f.selector.records["source-map"]);
  assert.equal(
    current.records["textbook-register"],
    f.selector.records["textbook-register"],
  );
  assert.deepEqual(
    await readFile(f.pathFor("definition", f.selector.records.definition)),
    previousRecord,
  );
  assert.equal(
    await readFile(
      join(dirname(f.selectorPath), "10 Module Definition.yaml"),
      "utf8",
    ),
    "# retained legacy source\n",
  );
  const repeated = await runCli("module", "records", "apply", ...args);
  assert.equal(repeated.exitCode, 0, repeated.stdout);
  assert.equal(JSON.parse(repeated.stdout).outcome, "already-selected");
});
for (const refusal of [
  "stale",
  "digest",
  "wrong-role",
  "invalid",
  "owner",
  "textbook-history",
])
  test(`compiled refuses ${refusal}`, async (t) => {
    const f = await fixture(t);
    let args = await f.prepare();
    if (refusal === "stale")
      args[args.indexOf("--expected-selector-sha256") + 1] = "a".repeat(64);
    if (refusal === "digest") await writeFile(f.candidate, "changed");
    if (refusal === "wrong-role")
      args[args.indexOf("--role") + 1] = "task-register";
    if (refusal === "invalid")
      args = await f.prepare("definition", { ...f.definition, structure: {} });
    if (refusal === "textbook-history") {
      const bytes = line({
        kind: "textbook-register",
        schemaVersion: 1,
        record: { extractions: [f.extraction] },
      });
      const digest = sha256(bytes);
      await writeFile(f.pathFor("textbook-register", digest), bytes);
      f.selector.records["textbook-register"] = digest;
      await writeFile(f.selectorPath, line(f.selector));
      args = await f.prepare("textbook-register", { extractions: [] });
    }
    const before = await readFile(f.selectorPath);
    const run = () => runCli("module", "records", "apply", ...args);
    const result =
      refusal === "owner"
        ? await withModuleRecordOwner(
            { stateRoot: f.state, moduleRoot: f.moduleRoot },
            run,
          )
        : await run();
    assert.notEqual(result.exitCode, 0, result.stdout);
    assert.deepEqual(await readFile(f.selectorPath), before);
  });
test("compiled interruption after candidate retention resumes safely", async (t) => {
  const f = await fixture(t),
    args = await f.prepare(),
    before = await readFile(f.selectorPath),
    hook = join(f.root, "hook.mjs");
  await writeFile(
    hook,
    `import fs from 'node:fs/promises'; import {syncBuiltinESMExports} from 'node:module'; const link=fs.link; fs.link=async (...args)=>{const result=await link(...args);if(String(args[1]).includes('/module-records/definition/'))process.exit(73);return result;};syncBuiltinESMExports();`,
  );
  const interrupted = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    "module",
    "records",
    "apply",
    ...args,
  );
  assert.equal(interrupted.exitCode, 73, interrupted.stdout);
  assert.deepEqual(await readFile(f.selectorPath), before);
  const resumed = await runCli("module", "records", "apply", ...args);
  assert.equal(resumed.exitCode, 0, resumed.stdout);
});

test("compiled ordered Source Map update and Textbook append preserve other roles", async (t) => {
  const f = await fixture(t);
  const source = {
    units: ["10", "2"].map((unit) => ({
      unit,
      source: { topics: [unit], lectures: [], textbook: [], tutorials: [] },
    })),
  };
  const args = await f.prepare("source-map", source);
  const result = await runCli("module", "records", "apply", ...args);
  assert.equal(result.exitCode, 0, result.stdout);
  const readback = await runCli(
    "migration",
    "read-records",
    "--root",
    f.moduleRoot,
    "--json",
  );
  assert.equal(readback.exitCode, 0, readback.stdout);
  assert.deepEqual(JSON.parse(readback.stdout).sourceMapUnitOrder, ["10", "2"]);
  Object.assign(f.selector, JSON.parse(await readFile(f.selectorPath, "utf8")));
  const append = await f.prepare("textbook-register", {
    extractions: [f.extraction],
  });
  const applied = await runCli("module", "records", "apply", ...append);
  assert.equal(applied.exitCode, 0, applied.stdout);
  const current = JSON.parse(await readFile(f.selectorPath, "utf8"));
  assert.equal(current.records["source-map"], f.selector.records["source-map"]);
  Object.assign(f.selector, current);
  const again = await f.prepare("textbook-register", {
    extractions: [
      f.extraction,
      {
        ...f.extraction,
        number: 2,
        title: "Second",
        pages: [3, 4],
        file: "AB1234_Book_Chapter_02_Second.pdf",
      },
    ],
  });
  const second = await runCli("module", "records", "apply", ...again);
  assert.equal(second.exitCode, 0, second.stdout);
});

test("compiled interruption after selector rename finishes exact owned readback on repeat", async (t) => {
  const f = await fixture(t),
    args = await f.prepare(),
    hook = join(f.root, "after-rename.mjs");
  await writeFile(
    hook,
    `import fs from 'node:fs/promises'; import {syncBuiltinESMExports} from 'node:module'; const rename=fs.rename; fs.rename=async (...args)=>{const result=await rename(...args);if(String(args[1]).endsWith('/01 Module Records.json'))process.exit(74);return result;};syncBuiltinESMExports();`,
  );
  const interrupted = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    "module",
    "records",
    "apply",
    ...args,
  );
  assert.equal(interrupted.exitCode, 74, interrupted.stdout);
  const resumed = await runCli("module", "records", "apply", ...args);
  assert.equal(resumed.exitCode, 0, resumed.stdout);
  assert.equal(JSON.parse(resumed.stdout).outcome, "already-selected");
});

test("compiled competing selector after candidate installation wins without overwrite", async (t) => {
  const f = await fixture(t),
    args = await f.prepare(),
    hook = join(f.root, "competing.mjs");
  const competing = line({
    ...f.selector,
    records: { ...f.selector.records, "source-map": null },
  }).toString("utf8");
  await writeFile(
    hook,
    `import fs from 'node:fs/promises';import {syncBuiltinESMExports} from 'node:module';const link=fs.link;fs.link=async(...args)=>{const result=await link(...args);if(String(args[1]).includes('/module-records/definition/'))await fs.writeFile(${JSON.stringify(f.selectorPath)},${JSON.stringify(competing)});return result;};syncBuiltinESMExports();`,
  );
  const result = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    "module",
    "records",
    "apply",
    ...args,
  );
  assert.notEqual(result.exitCode, 0, result.stdout);
  assert.match(result.stdout, /selector changed/);
  assert.equal(await readFile(f.selectorPath, "utf8"), competing);
});
