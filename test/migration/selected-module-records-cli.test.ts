import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";
import { createMcpDispatcher } from "../../src/operations/dispatch-mcp-message.js";
import { createModuleRecordsTool } from "../../src/operations/module-records-tool.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const identity = { academicYear: "2025-2026", code: "AB1234", semester: 1 };
const definition = {
  contract_version: 3,
  module: { code: "AB1234", title: "Fixture" },
  offering: { academic_year: "2025-2026", semester: 1, status: "past" },
  schema_version: 2,
};
const content = (topics: string[]) => ({
  lectures: [],
  textbook: [],
  topics,
  tutorials: [],
});
const units = [
  { source: content(["Ten"]), unit: "10" },
  { source: content(["Two"]), unit: "2" },
];
const digest = (bytes: string) =>
  createHash("sha256").update(bytes).digest("hex");
const line = (value: unknown) => `${JSON.stringify(value)}\n`;

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "selected-academic-records-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const drive = join(root, "Drive");
  const module = join(drive, "Modules", "Y1S1", "AB1234");
  const admin = join(module, "00 Module Admin");
  const selector = join(admin, "01 Module Records.json");
  await mkdir(admin, { recursive: true });
  const record = async (kind: string, value: unknown, declared = kind) => {
    const bytes = line({ kind: declared, record: value, schemaVersion: 1 });
    const hash = digest(bytes);
    const path = join(
      module,
      ".academic-os",
      "module-records",
      kind,
      `${hash}.json`,
    );
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return { hash, path, bytes };
  };
  const def = await record("definition", definition);
  const map = await record("source-map", { units });
  const task = await record("task-register", {
    list_id: "fixture-list",
    tasks: [{ status: "open", task_id: "fixture-task", title: "Fixture task" }],
  });
  const records = {
    definition: def.hash,
    "source-map": map.hash,
    "task-register": task.hash,
    "textbook-register": null,
  };
  const authority = {
    identity,
    kind: "module-record-selector",
    records,
    schemaVersion: 1,
  };
  const args = ["migration", "read-records", "--root", module, "--json"];
  return {
    root,
    drive,
    module,
    admin,
    selector,
    record,
    authority,
    def,
    map,
    task,
    args,
  };
}

test("reads only selected immutable records and reports the ordered Source Map", async (t) => {
  const { admin, selector, authority, record, def, args } = await fixture(t);
  await writeFile(
    join(admin, "10 Module Definition.yaml"),
    "legacy bytes stay here\n",
  );
  const noSelector = await runCli(...args);
  assert.equal(noSelector.exitCode, 0, noSelector.stdout);
  assert.equal(JSON.parse(noSelector.stdout).outcome, "legacy");
  await writeFile(selector, line(authority));
  const unselected = await record("textbook-register", { extractions: [] });
  await writeFile(unselected.path, "invalid unselected bytes");

  const selected = await runCli(...args);
  assert.equal(selected.exitCode, 0, selected.stdout);
  assert.deepEqual(JSON.parse(selected.stdout), {
    schemaVersion: 1,
    outcome: "selected",
    module: "AB1234",
    selectorSha256: digest(line(authority)),
    hashes: authority.records,
    sourceMapUnitOrder: ["10", "2"],
  });
  assert.equal((await runCli(...args)).stdout, selected.stdout);
  assert.equal(await readFile(selector, "utf8"), line(authority));
  assert.equal(await readFile(def.path, "utf8"), def.bytes);
  assert.equal(
    await readFile(join(admin, "10 Module Definition.yaml"), "utf8"),
    "legacy bytes stay here\n",
  );
  const preview = await runCli(
    "migration",
    "records",
    "--root",
    dirname(admin),
    "--json",
  );
  assert.equal(preview.exitCode, 2, preview.stdout);
  assert.ok(
    JSON.parse(preview.stdout).records.every(
      ({ code }: { code: string }) => code === "canonical-head-present",
    ),
  );
});

test("the configured MCP action returns the compiled CLI authority and refuses a damaged selection", async (t) => {
  const { root, drive, selector, authority, map, record, args } =
    await fixture(t);
  await writeFile(selector, line(authority));
  const stateRoot = join(root, "state");
  await mkdir(stateRoot);
  const config = join(root, "configuration.json");
  await writeFile(
    config,
    JSON.stringify({
      driveMount: drive,
      stateRoot,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { root: "Modules/Y1S1", status: "active", modules: ["AB1234"] },
      },
    }),
  );
  const dispatch = createMcpDispatcher({
    tools: [createModuleRecordsTool(config)],
    serverInfo: { name: "academic-os", title: "Academic OS", version: "2.1.0" },
  });
  const call = async (module: string) => {
    const response = await dispatch({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "module_read_records",
        arguments: { semester: "Y1S1", module },
      },
    });
    assert.ok(response && !response.error);
    const result = response.result as {
      isError: boolean;
      content: { text: string }[];
    };
    return {
      failed: result.isError,
      report: JSON.parse(result.content[0]?.text ?? ""),
    };
  };
  const local = await runCli(...args);
  assert.equal(local.exitCode, 0, local.stdout);
  assert.deepEqual(await call("AB1234"), {
    failed: false,
    report: JSON.parse(local.stdout),
  });
  assert.equal((await call("AB4321")).failed, true);
  const otherTerm = await record("definition", {
    ...definition,
    offering: { ...definition.offering, semester: 2 },
  });
  await writeFile(
    selector,
    line({
      ...authority,
      identity: { ...identity, semester: 2 },
      records: { ...authority.records, definition: otherTerm.hash },
    }),
  );
  assert.equal((await runCli(...args)).exitCode, 0);
  const wrongTerm = await call("AB1234");
  assert.equal(wrongTerm.failed, true);
  assert.match(wrongTerm.report.failure.message, /configured semester Y1S1/u);
  await writeFile(selector, line(authority));
  await writeFile(map.path, "changed selected record");
  const refused = await call("AB1234");
  assert.equal(refused.failed, true);
  assert.match(
    refused.report.failure.message,
    /Selected record bytes differ from the digest/u,
  );
});

test("refuses corrupt bytes, wrong role, wrong offering and conflicting selectors", async (t) => {
  const { admin, selector, authority, map, record, args } = await fixture(t);
  const assertRefusal = async (message: RegExp) => {
    const found = await runCli(...args);
    assert.equal(found.exitCode, 2, found.stdout);
    assert.match(found.stdout, message);
  };
  await writeFile(selector, line(authority));
  await writeFile(
    map.path,
    line({ kind: "source-map", record: { units: [] }, schemaVersion: 1 }),
  );
  await assertRefusal(/Selected record bytes differ from the digest/u);
  await writeFile(map.path, map.bytes);
  await rm(map.path);
  await assertRefusal(/Selected record is missing or unreadable/u);
  await symlink(selector, map.path);
  await assertRefusal(/Selected record is missing or unreadable/u);
  await rm(map.path);
  await writeFile(map.path, map.bytes);

  const wrongRole = await record("source-map", { units }, "textbook-register");
  await writeFile(
    selector,
    line({
      ...authority,
      records: { ...authority.records, "source-map": wrongRole.hash },
    }),
  );
  await assertRefusal(/declares the wrong role/u);
  await writeFile(
    selector,
    line({ ...authority, identity: { ...identity, semester: 2 } }),
  );
  await assertRefusal(/Definition conflicts with the selector identity/u);
  await writeFile(
    selector,
    line({ ...authority, identity: { ...identity, code: "AB4321" } }),
  );
  await assertRefusal(/identity differs from the Module root/u);

  await writeFile(selector, `${JSON.stringify(authority, null, 2)}\n`);
  await assertRefusal(/not canonical JSON/u);
  await writeFile(selector, line(authority));
  const head = join(admin, "00 Module.json");
  await writeFile(head, "{}\n");
  await assertRefusal(/Two incompatible Module control selectors/u);
  await rm(selector);
  const canonicalOnly = await runCli(...args);
  assert.equal(canonicalOnly.exitCode, 0, canonicalOnly.stdout);
  assert.equal(JSON.parse(canonicalOnly.stdout).outcome, "canonical");
});

test("refuses a selector changed during mounted observation", async (t) => {
  const { root, selector, authority, def, args } = await fixture(t);
  await writeFile(selector, line(authority));
  const hook = join(root, "change-selection.mjs");
  const updatedAuthority = line({
    ...authority,
    records: { ...authority.records, "task-register": null },
  });
  await writeFile(
    hook,
    `import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
const open = fs.open;
fs.open = async (path, ...options) => {
  if (path === ${JSON.stringify(def.path)})
    await fs.writeFile(${JSON.stringify(selector)}, ${JSON.stringify(updatedAuthority)});
  return open(path, ...options);
};
syncBuiltinESMExports();
`,
  );
  const changed = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    ...args,
  );
  assert.equal(changed.exitCode, 2, changed.stdout);
  assert.match(
    changed.stdout,
    /Module record authority changed during observation/u,
  );
  assert.equal(await readFile(selector, "utf8"), updatedAuthority);
});
