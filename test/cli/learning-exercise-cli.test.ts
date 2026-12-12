import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { readControlDocument } from "../../src/conformance/control-document.js";
import {
  encodeCanonicalJson,
  sha256,
} from "../../src/controls/canonical-json.js";
import { validModuleControls } from "../fixtures/module-controls.js";
import { runCli } from "../support/run-cli.js";

it("selects a multi-unit review exercise without creating coverage; refuses invalid or unavailable sources", async () => {
  const root = await mkdtemp(join(tmpdir(), "review-exercise-"));
  try {
    await mkdir(join(root, "00 Module Admin"));
    await mkdir(join(root, "30 Assessments", "40 Finals"), { recursive: true });
    const file = "30 Assessments/40 Finals/Review_Questions.pdf";
    const path = join(root, file);
    const mapPath = join(root, "00 Module Admin", "40 Source Map.yaml");
    const map = `units:
  Handout 1: {topics: [First], lectures: [], textbook: [], tutorials: []}
  Handout 2: {topics: [Second], lectures: [], textbook: [], tutorials: []}
exercise_sets:
  - block: Review Part I
    exercises: Questions 1-10
    units: [Handout 1, Handout 2]
    sources:
      - {file: ${file}, locator: Questions 1-10, role: questions}
`;
    await writeFile(mapPath, map);
    await writeFile(path, "synthetic issued bytes");
    const select = () =>
      runCli(
        "learning",
        "exercise",
        "--root",
        root,
        "--target",
        "Review Part I",
        "--json",
      );
    const result = await select();
    assert.equal(result.exitCode, 0, result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.pattern, "tutorial");
    assert.deepEqual(report.units, ["Handout 1", "Handout 2"]);
    assert.equal(report.unit, undefined);
    assert.deepEqual(report.writes, []);
    assert.equal(
      report.sources[0].sha256,
      createHash("sha256").update("synthetic issued bytes").digest("hex"),
    );
    assert.match(report.sources[0].sha256, /^[a-f0-9]{64}$/u);
    assert.equal(await readFile(mapPath, "utf8"), map);
    await assert.rejects(
      readFile(join(root, "70 Learning", "20 Tutorials", "records", "0001.md")),
    );
    await writeFile(
      mapPath,
      map.replace("[Handout 1, Handout 2]", "[Invented]"),
    );
    assert.equal((await select()).exitCode, 2);
    await writeFile(mapPath, map);
    await rm(path);
    assert.equal((await select()).exitCode, 2);
    await symlink(mapPath, path);
    assert.equal((await select()).exitCode, 2);
    await rm(path);
    await writeFile(path, "");
    assert.equal((await select()).exitCode, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses a selected absent Source Map role despite a usable retained YAML exercise", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "review-exercise-authority-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = join(temp, "MH2100");
  const admin = join(root, "00 Module Admin");
  await mkdir(admin, { recursive: true });
  const mapPath = join(admin, "40 Source Map.yaml");
  const file = "issued-questions.txt";
  const questions = "synthetic issued questions";
  const yaml = `units:
  Review: {topics: [Practice], lectures: [], textbook: [], tutorials: []}
exercise_sets:
  - block: Past Paper Review
    exercises: Question 1
    units: [Review]
    sources:
      - {file: ${file}, locator: Question 1, role: questions}
`;
  const definitionPath = join(admin, "10 Module Definition.yaml");
  const legacyDefinition = validModuleControls().definition ?? "";
  const parsed = readControlDocument(legacyDefinition);
  assert.ok("value" in parsed);
  await writeFile(definitionPath, legacyDefinition);
  await writeFile(mapPath, yaml);
  await writeFile(join(root, file), questions);

  const exercise = () =>
    runCli(
      "learning",
      "exercise",
      "--root",
      root,
      "--target",
      "Past Paper Review",
      "--json",
    );
  const legacy = await exercise();
  assert.equal(legacy.exitCode, 0, legacy.stdout + legacy.stderr);
  assert.equal(
    JSON.parse(legacy.stdout).sourceMapSha256,
    sha256(Buffer.from(yaml)),
  );

  const bytes = Buffer.concat([
    encodeCanonicalJson({
      kind: "definition",
      record: parsed.value,
      schemaVersion: 1,
    }),
    Buffer.from("\n"),
  ]);
  const digest = sha256(bytes);
  const records = join(root, ".academic-os", "module-records", "definition");
  await mkdir(records, { recursive: true });
  await writeFile(join(records, `${digest}.json`), bytes);
  const selector = join(admin, "01 Module Records.json");
  const selection = Buffer.concat([
    encodeCanonicalJson({
      identity: { code: "MH2100", academicYear: "2026-2027", semester: 1 },
      kind: "module-record-selector",
      records: {
        definition: digest,
        "source-map": null,
        "task-register": null,
        "textbook-register": null,
      },
      schemaVersion: 1,
    }),
    Buffer.from("\n"),
  ]);
  await writeFile(selector, selection);

  const refused = await exercise();
  assert.equal(refused.exitCode, 2, refused.stdout + refused.stderr);
  const report = JSON.parse(refused.stdout);
  assert.equal(report.error?.code, "invalid-target");
  assert.equal(report.error?.message, "Selected source-map is missing.");
  assert.equal(await readFile(mapPath, "utf8"), yaml);
  assert.equal(await readFile(join(root, file), "utf8"), questions);
  assert.deepEqual(await readFile(selector), selection);
});
