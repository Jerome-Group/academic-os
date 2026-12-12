import assert from "node:assert/strict";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { sha256Bytes } from "../../src/checksum.js";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { createMcpDispatcher } from "../../src/operations/dispatch-mcp-message.js";
import {
  createConfiguredOperationsTools,
  OPERATIONS_SERVER_INFO,
} from "../../src/operations/run-operations-server.js";
import { morningFixture } from "../fixtures/morning.js";
import { runCli } from "../support/run-cli.js";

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
