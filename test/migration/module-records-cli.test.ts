import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { runCli } from "../support/run-cli.js";

const definition = `schema_version: 2
contract_version: 3
module: {code: AB1234, title: Synthetic module}
offering: {academic_year: 2025-2026, semester: 1, status: past}
`;
const sourceMap = `# Preserve the original annotation.
units:
  10:
    topics: [Ten]
    lectures: []
    textbook: []
    tutorials: []
  2:
    topics: [Two]
    lectures: []
    textbook: []
    tutorials: []
`;
const canonicalSourceMap =
  '{"kind":"source-map","record":{"units":[{"source":{"lectures":[],"textbook":[],"topics":["Ten"],"tutorials":[]},"unit":"10"},{"source":{"lectures":[],"textbook":[],"topics":["Two"],"tutorials":[]},"unit":"2"}]},"schemaVersion":1}';
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const fileHash = (json: string) => hash(`${json}\n`);

async function fixture(t: TestContext) {
  const container = await mkdtemp(join(tmpdir(), "academic-os-json-records-"));
  t.after(() => rm(container, { force: true, recursive: true }));
  const module = join(container, "AB1234");
  const admin = join(module, "00 Module Admin");
  await mkdir(admin, { recursive: true });
  return { module, admin };
}

test("previews exact JSON record bytes and retains source map declaration order", async (t) => {
  const { module, admin } = await fixture(t);
  const task =
    "list_id: synthetic-list\ntasks:\n  - task_id: synthetic-owned-task\n    status: completed\n";
  const textbook =
    "extractions:\n  - title: Synthetic reference\n    pages: [14, 16]\n";
  const sources = {
    "10 Module Definition.yaml": definition,
    "30 Task Register.yaml": task,
    "40 Source Map.yaml": sourceMap,
    "50 Textbook Register.yaml": textbook,
  };
  for (const [name, body] of Object.entries(sources))
    await writeFile(join(admin, name), body);

  const args = ["migration", "records", "--root", module, "--json"];
  const first = await runCli(...args);
  assert.equal(first.exitCode, 0, first.stdout);
  const report = JSON.parse(first.stdout);
  assert.equal(report.outcome, "planned");
  assert.equal(report.records.length, 4);
  const entry = (kind: string) =>
    report.records.find((item: { kind: string }) => item.kind === kind);
  assert.equal(
    entry("definition").candidateSha256,
    fileHash(
      '{"kind":"definition","record":{"contract_version":3,"module":{"code":"AB1234","title":"Synthetic module"},"offering":{"academic_year":"2025-2026","semester":1,"status":"past"},"schema_version":2},"schemaVersion":1}',
    ),
  );
  assert.equal(entry("source-map").sourceSha256, hash(sourceMap));
  assert.equal(
    entry("source-map").candidateSha256,
    fileHash(canonicalSourceMap),
  );
  assert.equal(entry("source-map").sourceHasComments, true);
  assert.equal(
    entry("task-register").candidateSha256,
    fileHash(
      '{"kind":"task-register","record":{"list_id":"synthetic-list","tasks":[{"status":"completed","task_id":"synthetic-owned-task"}]},"schemaVersion":1}',
    ),
  );
  assert.equal(
    entry("textbook-register").candidateSha256,
    fileHash(
      '{"kind":"textbook-register","record":{"extractions":[{"pages":[14,16],"title":"Synthetic reference"}]},"schemaVersion":1}',
    ),
  );
  assert.doesNotMatch(
    first.stdout,
    /synthetic-owned-task|Synthetic reference/u,
  );
  assert.equal((await runCli(...args)).stdout, first.stdout);
  assert.deepEqual((await readdir(admin)).sort(), Object.keys(sources).sort());
  for (const [name, body] of Object.entries(sources))
    assert.equal(await readFile(join(admin, name), "utf8"), body);
});

test("preserves absent controls and refuses ambiguous targets and lossy scalars", async (t) => {
  const { module, admin } = await fixture(t);
  await writeFile(join(admin, "10 Module Definition.yaml"), definition);
  const preview = async () => {
    const result = await runCli(
      "migration",
      "records",
      "--root",
      module,
      "--json",
    );
    return { result, plan: JSON.parse(result.stdout) };
  };
  const absent = await preview();
  assert.equal(absent.result.exitCode, 0, absent.result.stdout);
  assert.equal(
    absent.plan.records.filter(
      (entry: { outcome: string }) => entry.outcome === "absent",
    ).length,
    3,
  );

  const duplicate = join(admin, "10 Module Definition.json");
  const lossy = join(admin, "50 Textbook Register.yaml");
  await writeFile(duplicate, "{}\n");
  await writeFile(lossy, "quantity: 9007199254740991.1\n");
  const refused = await preview();
  assert.equal(refused.result.exitCode, 2, refused.result.stdout);
  assert.equal(refused.plan.outcome, "refused");
  assert.deepEqual(
    refused.plan.records
      .filter((entry: { outcome: string }) => entry.outcome === "refused")
      .map((entry: { code: string }) => entry.code),
    ["target-already-present", "unsupported-yaml-number"],
  );
  assert.equal(await readFile(duplicate, "utf8"), "{}\n");
  assert.equal(await readFile(lossy, "utf8"), "quantity: 9007199254740991.1\n");

  await writeFile(join(admin, "00 Module.json"), "{}\n");
  const existing = await preview();
  assert.equal(existing.result.exitCode, 2, existing.result.stdout);
  assert.deepEqual(
    existing.plan.records.map((entry: { code: string }) => entry.code),
    Array.from({ length: 4 }, () => "canonical-head-present"),
  );
});
