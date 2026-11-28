import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const textbook = `# Source annotations stay in the original.
extractions:
  - book: Greer
    number: II
    title: Second Topic
    pages: [14, 16]
    file: AB1234_Greer_Chapter_02_Second_Topic.pdf
    source_sha256: "${"a".repeat(64)}"
  - book: Greer
    number: 1
    title: First Topic
    pages: [4, 13]
    file: AB1234_Greer_Chapter_01_First_Topic.pdf
    source_sha256: "${"a".repeat(64)}"
`;
const expected = `{"kind":"textbook-register","record":{"extractions":[{"book":"Greer","file":"AB1234_Greer_Chapter_02_Second_Topic.pdf","number":"II","pages":[14,16],"source_sha256":"${"a".repeat(64)}","title":"Second Topic"},{"book":"Greer","file":"AB1234_Greer_Chapter_01_First_Topic.pdf","number":1,"pages":[4,13],"source_sha256":"${"a".repeat(64)}","title":"First Topic"}]},"schemaVersion":1}\n`;
const digest = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

async function fixture(t: TestContext, source = textbook) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "academic-os-textbook-stage-")),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const module = join(root, "AB1234");
  const admin = join(module, "00 Module Admin");
  const original = join(admin, "50 Textbook Register.yaml");
  const stage = join(root, "staging");
  await mkdir(admin, { recursive: true });
  await mkdir(stage, { mode: 0o700 });
  await writeFile(original, source);
  await writeFile(
    join(admin, "10 Module Definition.yaml"),
    "schema_version: 2\ncontract_version: 3\nmodule: {code: AB1234, title: Synthetic module}\noffering: {academic_year: 2025-2026, semester: 1, status: past}\n",
  );
  const preview = await runCli(
    "migration",
    "records",
    "--root",
    module,
    "--json",
  );
  assert.equal(preview.exitCode, 0, preview.stdout);
  const binding = JSON.parse(preview.stdout).records.find(
    (record: { kind: string }) => record.kind === "textbook-register",
  );
  assert.equal(binding.outcome, "candidate");
  const args = [
    "migration",
    "stage-textbook",
    "--root",
    module,
    "--stage-dir",
    stage,
    "--source-sha256",
    binding.sourceSha256,
    "--candidate-sha256",
    binding.candidateSha256,
    "--json",
  ];
  return { root, module, admin, original, stage, binding, args };
}

test("stages the exact preview and original with repeatable independent readback", async (t) => {
  const { admin, original, stage, binding, args } = await fixture(t);
  const initialMetadata = await stat(original);
  const result = await runCli(...args);
  assert.equal(result.exitCode, 0, result.stdout);
  const receipt = JSON.parse(result.stdout);
  assert.equal(receipt.outcome, "staged");
  assert.equal(receipt.sourceHasComments, true);
  const savedOriginal = await readFile(join(stage, "original.yaml"));
  const savedCandidate = await readFile(join(stage, "candidate.json"));
  assert.equal(savedOriginal.toString("utf8"), textbook);
  assert.equal(savedCandidate.toString("utf8"), expected);
  assert.equal(digest(savedOriginal), binding.sourceSha256);
  assert.equal(digest(savedCandidate), binding.candidateSha256);
  assert.equal(receipt.candidateBytes, savedCandidate.byteLength);
  assert.deepEqual(
    JSON.parse(await readFile(join(stage, "receipt.json"), "utf8")),
    receipt,
  );
  const installed = await stat(join(stage, "candidate.json"));
  const repeat = await runCli(...args);
  assert.equal(repeat.exitCode, 0, repeat.stdout);
  assert.equal(repeat.stdout, result.stdout);
  assert.equal((await stat(join(stage, "candidate.json"))).ino, installed.ino);
  assert.equal(await readFile(original, "utf8"), textbook);
  assert.equal((await stat(original)).mtimeMs, initialMetadata.mtimeMs);
  assert.deepEqual((await readdir(admin)).sort(), [
    "10 Module Definition.yaml",
    "50 Textbook Register.yaml",
  ]);
});

test("refuses stale input, wrong projection and malformed extraction before staging", async (t) => {
  const { module, original, stage, args } = await fixture(t);
  const mountedStage = join(module, "staging");
  await mkdir(mountedStage, { mode: 0o700 });
  const inside = [...args];
  inside[inside.indexOf("--stage-dir") + 1] = mountedStage;
  const protectedScope = await runCli(...inside);
  assert.equal(protectedScope.exitCode, 2, protectedScope.stdout);
  assert.match(protectedScope.stdout, /unsafe-state-root/u);
  assert.deepEqual(await readdir(mountedStage), []);

  const wrong = [...args];
  wrong[wrong.indexOf("--candidate-sha256") + 1] = "f".repeat(64);
  const candidate = await runCli(...wrong);
  assert.equal(candidate.exitCode, 2, candidate.stdout);
  assert.match(candidate.stdout, /candidate differs from the preview/u);
  await writeFile(original, textbook.replace("Second Topic", "Edited"));
  const stale = await runCli(...args);
  assert.equal(stale.exitCode, 2, stale.stdout);
  assert.match(
    stale.stdout,
    /source is unreadable or differs from the preview/u,
  );
  assert.deepEqual(await readdir(stage), []);

  const invalid = await fixture(t, "extractions: [{book: Greer}]\n");
  const malformed = await runCli(...invalid.args);
  assert.equal(malformed.exitCode, 2, malformed.stdout);
  assert.match(malformed.stdout, /does not match the extraction contract/u);
  assert.deepEqual(await readdir(invalid.stage), []);
});

test("resumes a killed process only from verified staged bytes", {
  skip: process.platform === "win32",
}, async (t) => {
  const { root, original, stage, args } = await fixture(t);
  const interrupt = join(root, "interrupt.mjs");
  await writeFile(
    interrupt,
    `import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { dirname } from "node:path";
const rename = fs.rename;
fs.rename = async (from, to) => {
  await rename(from, to);
  if (to.endsWith("/original.yaml")) {
    const directory = await fs.open(dirname(to));
    await directory.sync();
    await directory.close();
    process.kill(process.pid, "SIGKILL");
  }
};
syncBuiltinESMExports();
`,
  );
  const killed = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(interrupt).href}` },
    ...args,
  );
  assert.equal(killed.exitCode, -1, killed.stderr);
  assert.equal(await readFile(join(stage, "original.yaml"), "utf8"), textbook);
  await assert.rejects(lstat(join(stage, "receipt.json")), { code: "ENOENT" });
  const saved = await stat(join(stage, "original.yaml"));
  const resumed = await runCli(...args);
  assert.equal(resumed.exitCode, 0, resumed.stdout);
  assert.equal((await stat(join(stage, "original.yaml"))).ino, saved.ino);
  assert.equal(await readFile(join(stage, "candidate.json"), "utf8"), expected);
  assert.equal(await readFile(original, "utf8"), textbook);

  const conflict = await fixture(t);
  await writeFile(join(conflict.stage, "candidate.json"), expected, {
    mode: 0o600,
  });
  const refused = await runCli(...conflict.args);
  assert.equal(refused.exitCode, 2, refused.stdout);
  assert.match(refused.stdout, /without its preceding records/u);
  await assert.rejects(lstat(join(conflict.stage, "receipt.json")), {
    code: "ENOENT",
  });
});

test("withholds the receipt if source bytes change after the candidate is written", async (t) => {
  const { root, original, stage, args } = await fixture(t);
  const edit = join(root, "change-source.mjs");
  await writeFile(
    edit,
    `import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
const rename = fs.rename;
fs.rename = async (from, to) => {
  await rename(from, to);
  if (to.endsWith("/candidate.json"))
    await fs.appendFile(process.env.TEXTBOOK_TEST_SOURCE, "# later source change\\n");
};
syncBuiltinESMExports();
`,
  );
  const changed = await runCliWithEnvironment(
    {
      NODE_OPTIONS: `--import=${pathToFileURL(edit).href}`,
      TEXTBOOK_TEST_SOURCE: original,
    },
    ...args,
  );
  assert.equal(changed.exitCode, 2, changed.stdout);
  assert.match(
    changed.stdout,
    /source is unreadable or differs from the preview/u,
  );
  assert.equal(await readFile(join(stage, "candidate.json"), "utf8"), expected);
  assert.equal(await readFile(join(stage, "original.yaml"), "utf8"), textbook);
  await assert.rejects(lstat(join(stage, "receipt.json")), { code: "ENOENT" });
});
