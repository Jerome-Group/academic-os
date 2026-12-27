import assert from "node:assert/strict";
import {
  appendFile,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { sha256Bytes } from "../../src/checksum.js";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { createMcpDispatcher } from "../../src/operations/dispatch-mcp-message.js";
import {
  createConfiguredOperationsTools,
  OPERATIONS_SERVER_INFO,
} from "../../src/operations/run-operations-server.js";
import { editModuleDefinition } from "../fixtures/module-controls.js";
import { morningFixture } from "../fixtures/morning.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

test("CLI and Operations agree on exact bytes and teaching order, and reject ambiguous JSON", async (t) => {
  const f = await morningFixture(t);
  const map = join(f.moduleRoot, writtenControlPaths.sourceMap);
  const units = ["10", "2"].map((unit) => ({
    unit,
    source: { topics: [], lectures: [], tutorials: [], textbook: [] },
  }));
  await writeFile(map, JSON.stringify({ units }));
  const read = () =>
    runCli("module", "inspect", "--root", f.moduleRoot, "--json");
  const result = await read();
  assert.equal(result.exitCode, 0, result.stdout);
  const report = JSON.parse(result.stdout);
  await writeFile(
    f.configPath,
    JSON.stringify({
      ...f.config,
      tasks: {
        credentials: {
          scheduledRead: join(f.root, "read.json"),
          interactiveWrite: join(f.root, "write.json"),
        },
      },
    }),
  );
  const dispatch = createMcpDispatcher({
    tools: await createConfiguredOperationsTools(f.configPath),
    serverInfo: OPERATIONS_SERVER_INFO,
  });
  const tool = async (failed = false) => {
    const reply = await dispatch({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "module_read_records",
        arguments: { semester: "Y2S1", module: "MH2100" },
      },
    });
    assert.ok(reply?.result);
    const result = reply.result as {
      isError: boolean;
      content: [{ text: string }];
    };
    assert.equal(result.isError, failed, result.content[0].text);
    return result.content[0].text;
  };
  assert.deepEqual(JSON.parse(await tool()), report);
  assert.deepEqual(report.sourceMapUnitOrder, ["10", "2"]);
  assert.equal(report.records.length, 4);
  for (const { path, sha256 } of report.records)
    assert.equal(sha256Bytes(await readFile(join(f.moduleRoot, path))), sha256);
  await appendFile(f.register, " ");
  const expected = structuredClone(report);
  const task = expected.records.find(
    (row: { role: string }) => row.role === "taskRegister",
  );
  const next = sha256Bytes(await readFile(f.register));
  assert.notEqual(task.sha256, next);
  task.sha256 = next;
  assert.deepEqual(JSON.parse((await read()).stdout), expected);
  assert.deepEqual(JSON.parse(await tool()), expected);
  for (const { path, sha256 } of expected.records)
    assert.equal(sha256Bytes(await readFile(join(f.moduleRoot, path))), sha256);
  const previous = await readFile(f.register);
  const row = { title: "Review", status: "open", task_id: "id" };
  for (const tasks of [
    [row, row],
    [{ ...row, provenance: { unsupported: "unsupported" } }],
  ]) {
    await writeFile(f.register, JSON.stringify({ list_id: "list", tasks }));
    assert.equal((await read()).exitCode, 2);
    assert.match(await tool(true), /Task IDs|provenance/u);
  }
  await writeFile(f.register, previous);
  await writeFile(map, '{"units":[],"units":[]}');
  assert.equal((await read()).exitCode, 2);
  assert.match(await tool(true), /unique|duplicate/iu);
});

test("explicit personal inspection uses Definition identity and reads the four selected records without writes", async (t) => {
  const f = await morningFixture(t);
  const moduleRoot = join(await realpath(f.root), "Independent study");
  await rename(f.moduleRoot, moduleRoot);
  const definitionPath = join(moduleRoot, writtenControlPaths.definition);
  const exceptions = ["MF-ROOT-001", "MF-DEFINITION-001"].map((rule) => ({
    rule,
    reason: "Independent study outside any semester",
    evidence: ["owner"],
  }));
  const standalone = editModuleDefinition((value) => ({
    ...value,
    module: { code: "EXAM", title: "Independent study" },
    offering: {
      academic_year: "unknown",
      semester: "unknown",
      status: "active",
    },
    evidence: {
      ...value.evidence,
      owner: { source: "Owner instructions", checked_at: "2026-12-01" },
    },
    exceptions,
  }));
  await writeFile(
    join(moduleRoot, writtenControlPaths.sourceMap),
    JSON.stringify({
      units: ["10", "2"].map((unit) => ({
        unit,
        source: { topics: [], lectures: [], tutorials: [], textbook: [] },
      })),
    }),
  );

  const read = (...args: string[]) =>
    runCli("module", "inspect", ...args, "--json");
  const personal = () => read("--personal", "--root", moduleRoot);
  const roles = [
    "definition",
    "sourceMap",
    "taskRegister",
    "textbookRegister",
  ] as const;
  const records = roles.map(
    (role) => [role, writtenControlPaths[role]] as const,
  );
  const readBytes = () =>
    Promise.all(records.map(([, path]) => readFile(join(moduleRoot, path))));
  for (const [code, definition] of [
    ["EXAM", standalone],
    ["MH2100", editModuleDefinition()],
  ] as const) {
    await writeFile(definitionPath, definition);
    await writeFile(
      join(moduleRoot, writtenControlPaths.textbookRegister),
      JSON.stringify({
        extractions: [
          {
            book: "Example",
            number: 1,
            title: "First",
            pages: [1, 2],
            file: `${code}_Example_Chapter_01_First.pdf`,
            source_sha256: "a".repeat(64),
          },
        ],
      }),
    );
    const before = await readBytes();
    const result = await personal();
    assert.equal(result.exitCode, 0, result.stdout);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "valid",
      module: code,
      records: records.map(([role, path], index) => {
        const bytes = before[index];
        assert.ok(bytes);
        return { role, path, sha256: sha256Bytes(bytes) };
      }),
      sourceMapUnitOrder: ["10", "2"],
    });
    assert.deepEqual(await personal(), result);
    assert.deepEqual(await readBytes(), before);
  }

  const refuses = (
    run: Awaited<ReturnType<typeof read>>,
    error: string,
    message?: RegExp,
  ) => {
    assert.equal(run.exitCode, 2, run.stdout);
    const failure = JSON.parse(run.stdout);
    assert.equal(failure.error.code, error);
    if (message) assert.match(failure.error.message, message);
  };
  // Edit identity after the first Definition read, as Source Map reading starts.
  const inject = `
    import fs from "node:fs/promises";
    import { syncBuiltinESMExports } from "node:module";
    const open = fs.open;
    fs.open = async (path, ...args) => {
      if (path === ${JSON.stringify(join(moduleRoot, writtenControlPaths.sourceMap))})
        await fs.appendFile(${JSON.stringify(definitionPath)}, " ");
      return open(path, ...args);
    };
    syncBuiltinESMExports();`;
  refuses(
    await runCliWithEnvironment(
      {
        NODE_OPTIONS: `--import=data:text/javascript;base64,${Buffer.from(inject).toString("base64")}`,
      },
      "module",
      "inspect",
      "--personal",
      "--root",
      moduleRoot,
      "--json",
    ),
    "invalid-target",
    /Definition changed/u,
  );
  const retried = await personal();
  assert.equal(retried.exitCode, 0, retried.stdout);
  assert.equal(
    JSON.parse(retried.stdout).records[0].sha256,
    sha256Bytes(await readFile(definitionPath)),
  );
  refuses(
    await read("--root", moduleRoot),
    "invalid-target",
    /module code as the basename/u,
  );
  refuses(
    await read("--personal", "--config", f.configPath),
    "invalid-arguments",
  );
  refuses(
    await read(
      "--personal",
      "--root",
      moduleRoot,
      "--semester",
      "Y2S1",
      "--module",
      "MH2100",
    ),
    "invalid-arguments",
  );
  await writeFile(
    definitionPath,
    editModuleDefinition(
      (value) => ({ ...value, exceptions: exceptions.slice(1) }),
      standalone,
    ),
  );
  refuses(
    await personal(),
    "invalid-target",
    /requires an evidenced MF-ROOT-001/u,
  );

  const linkedRoot = join(f.root, "linked");
  await symlink(moduleRoot, linkedRoot);
  refuses(
    await read("--personal", "--root", linkedRoot),
    "invalid-target",
    /ordinary Module directory/u,
  );
  await rm(definitionPath);
  const saved = join(f.root, "definition.json");
  await writeFile(saved, standalone);
  await symlink(saved, definitionPath);
  refuses(await personal(), "symlink-target");
});
