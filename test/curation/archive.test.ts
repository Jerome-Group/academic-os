import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { excerpt } from "../../src/curation/evidence.js";
import type { Placement } from "../../src/curation/records.js";
import {
  relate,
  type StudyMap,
  unrelate,
} from "../../src/curation/relationships.js";

it("retains only surviving unit links when editions share a destination", () => {
  const map: StudyMap = {
    units: ["A", "B"].map((unit) => ({
      unit,
      source: { topics: [unit], lectures: [], tutorials: [], textbook: [] },
    })),
  };
  const first: Placement = {
    destination: "Shared.txt",
    section: "lectures",
    role: "lecture",
    units: ["A", "B"],
    block: "",
    locator: "Whole file",
  };
  const second = { ...first, units: ["B"] };
  const owners = new Map([
    ["first", first],
    ["second", second],
  ]);
  relate(map, first);
  unrelate(map, first, owners, "first");
  assert.deepEqual(
    map.units.map((u) => u.source.lectures),
    [[], ["Shared.txt"]],
  );
  owners.delete("first");
  unrelate(map, second, owners, "second");
  assert.deepEqual(
    map.units.map((u) => u.source.lectures),
    [[], []],
  );
});

it("reads teaching ZIP member names without extracting scripts or exposing private lists", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "archive-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const zip = join(dir, "Introduction.zip");
  const add = async (name: string) => {
    await writeFile(join(dir, name), "print('contents must stay private')");
    execFileSync("/usr/bin/zip", ["-q", zip, name], { cwd: dir });
    await rm(join(dir, name));
  };
  await add("Introduction.pdf");
  await add("examples.py");
  const body = await excerpt(zip, dir);
  assert.match(body, /Introduction\.pdf/u);
  assert.match(body, /examples\.py/u);
  assert.doesNotMatch(body, /contents must stay private/u);
  assert.deepEqual(await readdir(dir), ["Introduction.zip"]);
  await add("Student_List.csv");
  await assert.rejects(excerpt(zip, dir), /personal records/u);
});

it("limits filing tools to short previews and comparisons for the current batch", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "inspection-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const id = "a".repeat(64);
  await writeFile(
    join(dir, "inspection.json"),
    JSON.stringify([
      {
        id,
        name: "Guide.pdf",
        body: `${"b".repeat(1800)}end-marker`,
        nearby: ["Outline"],
      },
    ]),
  );
  const requests = [
    { method: "tools/list" },
    ...["preview_source", "compare_placements", "modify_file"].map((name) => ({
      method: "tools/call",
      params: { name, arguments: { id } },
    })),
    {
      method: "tools/call",
      params: { name: "preview_source", arguments: { id: "another" } },
    },
    {
      method: "tools/call",
      params: { name: "preview_source", arguments: { id, path: "Guide.pdf" } },
    },
  ];
  const result = execFileSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../../src/curation/inspect-packet.js", import.meta.url),
      ),
    ],
    {
      cwd: dir,
      encoding: "utf8",
      input: `${requests
        .map((r, i) => JSON.stringify({ ...r, id: i, jsonrpc: "2.0" }))
        .join("\n")}\n`,
    },
  );
  const [tools, preview, compare, write, unknown, path] = result
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    tools.result.tools.map((tool: { name: string }) => tool.name),
    ["preview_source", "compare_placements"],
  );
  assert.match(preview.result.content[0].text, /Guide.pdf/u);
  assert.doesNotMatch(preview.result.content[0].text, /end-marker/u);
  assert.match(compare.result.content[0].text, /Outline/u);
  assert.ok(write.error && unknown.result.isError && path.error);
  assert.deepEqual(await readdir(dir), ["inspection.json"]);
});
