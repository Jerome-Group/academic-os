import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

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

test("previews an unadmitted canonical Definition from exact legacy bytes", async (t) => {
  const { module, admin } = await fixture(t);
  const sourcePath = join(admin, "10 Module Definition.yaml");
  const source =
    definition.replace("contract_version: 3", "contract_version: 4") +
    `# Keep the archived wording.
structure:
  tutorials: {layout: grouped, groups: [G1, G2], evidence: [historical]}
  assessments:
    quizzes: {enabled: false, evidence: []}
    tests: {enabled: unknown}
    assignments: {enabled: false}
  projects: {enabled: false}
  labs: {enabled: true, evidence: [historical]}
  resource_categories:
    - {name: 10 Formula Sheets, evidence: [historical]}
sources:
  ntulearn:
    - {role: primary, destination: NTULearn, evidence: [historical]}
evidence:
  historical: {source: NTULearn/Syllabus/Course syllabus.pdf, checked_at: 2025-09-08}
exceptions: []
`;
  const identityPath = join(module, "identity.json");
  const identity = {
    $schema: "urn:academic-os:module-identity:1",
    schemaVersion: 1,
    module: "module:synthetic:canonical-definition",
    moduleCode: "AB1234",
    title: "Synthetic module",
  };
  const identityBytes = JSON.stringify(identity);
  await writeFile(sourcePath, source);
  await writeFile(identityPath, identityBytes);
  const args = (observedIdentity = identityPath) => [
    "migration",
    "records",
    "--root",
    module,
    "--canonical-definition",
    "--source-sha256",
    hash(source),
    "--identity",
    observedIdentity,
    "--json",
  ];
  const preview = (observedIdentity = identityPath) =>
    runCli(...args(observedIdentity));
  const first = await preview();
  assert.equal(first.exitCode, 0, first.stdout);
  const result = JSON.parse(first.stdout);
  assert.equal(result.outcome, "projected");
  assert.equal(result.authority, "unadmitted");
  assert.deepEqual(result.effects, []);
  assert.equal(result.source.sha256, hash(source));
  assert.equal(result.source.contractVersion, 4);
  assert.equal(result.source.hasComments, true);
  assert.equal(result.identitySha256, hash(identityBytes));
  assert.deepEqual(result.identity, identity);
  assert.equal(result.definition.$schema, "urn:academic-os:module-data:1");
  assert.equal(result.definition.role, "definition");
  assert.equal(result.definition.module, identity.module);
  const definitionBytes = JSON.stringify(result.definition, (_key, value) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  );
  assert.equal(result.definitionSha256, hash(definitionBytes));
  assert.equal(result.definition.offering.semester.value, 1);
  assert.equal(result.definition.offering.timezone.kind, "unknown");
  assert.deepEqual(result.definition.structure.tutorials.groups, ["G1", "G2"]);
  assert.equal(result.definition.structure.quizzes.value, false);
  assert.equal(result.definition.structure.tests.kind, "unknown");
  assert.equal(result.definition.structure.labs.value, true);
  assert.equal(result.definition.importers[0].root, "NTULearn");
  assert.equal(
    result.definition.structure.labs.evidence[0].id,
    result.proposedRetainedOriginal.id,
  );
  assert.deepEqual(result.proposedRetainedOriginal.locator, {
    kind: "retained-original",
    path: `.academic-os/retained-inputs/${hash(source)}`,
    byteLength: Buffer.byteLength(source),
    byteSha256: hash(source),
  });
  assert.deepEqual(result.unresolvedCitations, [
    {
      id: "historical",
      source: "NTULearn/Syllabus/Course syllabus.pdf",
      checkedAt: "2025-09-08",
    },
  ]);
  assert.ok(
    result.unresolvedCitationLinks.some(
      (link: { field: string }) => link.field === "structure.labs",
    ),
  );
  assert.equal((await preview()).stdout, first.stdout);
  const alias = join(module, "identity-parent-alias");
  await symlink(module, alias);
  assert.equal(
    (await preview(join(alias, "identity.json"))).stdout,
    first.stdout,
  );
  assert.ok(
    result.unresolvedCitationLinks.some(
      (link: { field: string; ids: string[] }) =>
        link.field === "structure.assessments.quizzes" && link.ids.length === 0,
    ),
  );
  assert.deepEqual(await readdir(admin), ["10 Module Definition.yaml"]);
  assert.equal(await readFile(sourcePath, "utf8"), source);
  assert.equal(await readFile(identityPath, "utf8"), identityBytes);

  const refuse = async (
    code: string,
    run: ReturnType<typeof preview> = preview(),
  ) => {
    const result = await run;
    assert.equal(result.exitCode, 2, result.stdout);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      module: "AB1234",
      authority: "unadmitted",
      effects: [],
      outcome: "refused",
      code,
    });
  };
  await writeFile(
    sourcePath,
    `${source}# Changed after the digest was recorded.\n`,
  );
  await refuse("definition-source-digest-mismatch");
  await writeFile(sourcePath, source);
  await writeFile(identityPath, "{}");
  await refuse("invalid-module-identity");
  await writeFile(
    identityPath,
    JSON.stringify({ ...identity, title: "Other title" }),
  );
  await refuse("module-identity-mismatch");
  await writeFile(identityPath, identityBytes);

  const hook = join(module, "change-definition-identity.mjs");
  const changedIdentity = JSON.stringify({
    ...identity,
    title: "Changed title",
  });
  await writeFile(
    hook,
    `import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
const lstat = fs.lstat;
const identityPath = ${JSON.stringify(identityPath)};
let observations = 0;
fs.lstat = async (path, ...options) => {
  if (path === identityPath && ++observations === 3)
    await fs.writeFile(identityPath, ${JSON.stringify(changedIdentity)});
  return lstat(path, ...options);
};
syncBuiltinESMExports();
`,
  );
  await refuse(
    "preview-input-changed",
    runCliWithEnvironment(
      { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
      ...args(),
    ),
  );
  assert.equal(await readFile(identityPath, "utf8"), changedIdentity);
  await writeFile(identityPath, identityBytes);
  assert.equal((await preview()).stdout, first.stdout);

  for (const competitor of [
    "00 Module.json",
    "01 Module Records.json",
    "10 Module Definition.json",
  ]) {
    const path = join(admin, competitor);
    await writeFile(path, "{}");
    await refuse("competing-definition-authority");
    assert.equal(await readFile(path, "utf8"), "{}");
    await rm(path);
  }
  assert.equal(await readFile(sourcePath, "utf8"), source);
  assert.equal(await readFile(identityPath, "utf8"), identityBytes);
  assert.deepEqual((await readdir(module)).sort(), [
    "00 Module Admin",
    "change-definition-identity.mjs",
    "identity-parent-alias",
    "identity.json",
  ]);
});

test("rejects invalid Definition preview flags before opening the Module", async (t) => {
  const { module } = await fixture(t);
  const result = await runCli(
    "migration",
    "records",
    "--root",
    join(module, "missing"),
    "--canonical-definition",
    "--json",
  );
  assert.equal(result.exitCode, 2, result.stdout);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid-arguments");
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
