import { recordBehaviorEvidence } from "../support/rule-evidence.js";
import assert from "node:assert/strict";
import {
  mkdir,
  readFile,
  writeFile,
  rm,
  stat,
  symlink,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { it, type TestContext } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { validateCurationRegister } from "../../src/conformance/validate-curation-register.js";
import {
  attachment,
  changeJson,
  publishFixture,
  researchFixture,
} from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const destination =
  "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_01.pdf";
async function fixture(t: TestContext) {
  const f = await morningFixture(t);
  const mirror = join(f.moduleRoot, "NTULearn");
  const register = join(f.moduleRoot, writtenControlPaths.curationRegister);
  const copy = join(f.moduleRoot, destination);
  const path = join(f.root, "decision.json");
  await mkdir(dirname(copy), { recursive: true });
  const { schedulePath } = await publishFixture(f.config, f.configPath, [
    { key: "Example", courseId: "one", destination: mirror },
  ]);
  const args = ["imports", "curate", "--config", f.configPath, "--json"];
  const preview = async () => {
    const r = await runCli(...args);
    assert.equal(r.exitCode, 0, r.stdout + r.stderr);
    return JSON.parse(r.stdout).sites[0];
  };
  const report = await preview();
  assert.equal(report.pending.length, 1);
  assert.equal(report.pending[0].path, attachment);
  assert.ok(report.context.homes.includes(dirname(destination)));
  const input = {
    target: report.target,
    edition: report.pending[0].edition,
    decision: "curated",
    destination,
    evidence: "Module Profile identifies the first lecture.",
  };
  await writeFile(path, JSON.stringify(input));
  const apply = (environment: NodeJS.ProcessEnv = {}) =>
    runCliWithEnvironment(environment, ...args, "--apply", path);
  return {
    ...f,
    copy,
    path,
    input,
    apply,
    preview,
    schedulePath,
    mirror,
    register,
    source: join(mirror, attachment),
  };
}

it("resumes after exclusive placement and commits one decision across SQLite loss", async (t) => {
  const f = await fixture(t);
  const preload = `import fs from "node:fs/promises";import {syncBuiltinESMExports} from "node:module";
 const open=fs.open;fs.open=async(p,flags,...args)=>{
 if(p===${JSON.stringify(f.register)} && (flags & fs.constants.O_APPEND))process.exit(71);
 return open(p,flags,...args);
 };syncBuiltinESMExports();`;
  const interrupted = await f.apply({
    NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(preload)}`,
  });
  assert.equal(
    interrupted.exitCode,
    71,
    interrupted.stdout + interrupted.stderr,
  );
  assert.equal(await readFile(f.register, "utf8"), "");
  const identity = (await stat(f.copy)).ino;
  assert.deepEqual(await readFile(f.copy), await readFile(f.source));
  await rm(f.index);
  const retry = await f.apply();
  assert.equal(retry.exitCode, 0, retry.stdout + retry.stderr);
  assert.equal(JSON.parse(retry.stdout).outcome, "recorded");
  const line = await readFile(f.register, "utf8");
  assert.equal(validateCurationRegister(line).status, "pass");
  assert.equal(validateCurationRegister(line + line).status, "fail");
  assert.equal(
    validateCurationRegister(
      line.replace(JSON.parse(line).site_id, "a".repeat(64)),
    ).status,
    "fail",
  );
  assert.equal(
    JSON.parse(line).source_id,
    `ntulearn:edition:${f.input.edition}`,
  );
  await rm(f.index);
  assert.equal(JSON.parse((await f.apply()).stdout).outcome, "unchanged");
  assert.equal((await stat(f.copy)).ino, identity);
  assert.equal(await readFile(f.register, "utf8"), line);
  assert.deepEqual((await f.preview()).pending, []);
  await writeFile(f.copy, "annotated");
  const readback = await runCli(
    "routine",
    "morning",
    "--config",
    f.configPath,
    "--json",
    "--rebuild",
  );
  assert.equal(readback.exitCode, 2);
  assert.match(readback.stdout, /academic copy/u);
  assert.notEqual((await f.apply()).exitCode, 0);
  assert.equal(await readFile(f.copy, "utf8"), "annotated");
  assert.equal(await readFile(f.register, "utf8"), line);
});

it("refuses occupied unsafe stale or unrelated placements without touching originals", async (t) => {
  const f = await fixture(t);
  await writeFile(f.copy, "unique notes");
  const refused = await f.apply();
  assert.equal(refused.exitCode, 2);
  assert.match(refused.stdout, /Destination occupied/u);
  assert.equal(await readFile(f.copy, "utf8"), "unique notes");
  await rm(f.copy);
  await symlink(f.source, f.copy);
  assert.notEqual((await f.apply()).exitCode, 0);
  await rm(f.copy);
  for (const altered of [
    { destination: "NTULearn/MH2100_Lecture_01.pdf" },
    { target: "Y2S1/AB1234" },
    {
      destination:
        "10 Learning Materials/10 Lecture Materials/../../MH2100_Lecture_01.pdf",
    },
    { destination: "30 Assessments/20 Tests/MH2100_Test_01.pdf" },
    { destination: "10 Learning Materials/10 Lecture Materials/lecture.pdf" },
  ]) {
    await writeFile(f.path, JSON.stringify({ ...f.input, ...altered }));
    assert.notEqual((await f.apply()).exitCode, 0);
  }
  await writeFile(f.path, JSON.stringify(f.input));
  await changeJson(f.schedulePath, (d) => {
    d.status = "failed";
  });
  assert.notEqual((await f.apply()).exitCode, 0);
  assert.equal(await readFile(f.source, "utf8"), "example slides");
  assert.equal(await readFile(f.register, "utf8"), "");
  await assert.rejects(stat(f.copy), { code: "ENOENT" });
});

it("reuses one verified academic copy while preserving the second source identity", async (t) => {
  const f = await fixture(t);
  const r = await f.apply();
  assert.equal(r.exitCode, 0, r.stdout + r.stderr);
  const manifest = join(f.mirror, "Source manifest.json");
  await changeJson<{ entries: [Record<string, unknown>] }>(manifest, (d) => {
    d.entries[0].sourceIdentity = sha256("another");
  });
  const hash = sha256(await readFile(manifest, "utf8"));
  await changeJson(join(f.mirror, "Sync status.json"), (r) => {
    r.manifestSha256 = hash;
  });
  const duplicate = await f.preview();
  assert.equal(duplicate.duplicates, 1);
  assert.equal(duplicate.recorded, 0);
  assert.deepEqual(duplicate.pending, []);
  assert.notEqual((await f.apply()).exitCode, 0);
  assert.equal(
    JSON.parse(await readFile(f.register, "utf8")).source_id,
    `ntulearn:edition:${f.input.edition}`,
  );
});

it("matches independent Research evidence without changing reading or project status", async (t) => {
  const f = await morningFixture(t);
  assert.ok(f.config.semesters.Y2S1);
  f.config.semesters.Y2S1.modules = [];
  const { project } = await researchFixture(f.config);
  const mirror = join(project, "NTULearn");
  await publishFixture(f.config, f.configPath, [
    { key: "Project", courseId: "_123_1", destination: mirror },
  ]);
  const entry = JSON.parse(
    await readFile(join(mirror, "Source manifest.json"), "utf8"),
  ).entries[0];
  const body = JSON.stringify({
    ...entry,
    schemaVersion: 2,
    originalPath: attachment,
    fingerprint: sha256("link"),
  });
  const citation = `NTULearn/Source editions/${entry.sourceIdentity}/${sha256(body)}.json`;
  const copy = "10 Source Materials/10 Programme and Project/Example.pdf";
  for (const path of [citation, copy])
    await mkdir(dirname(join(project, path)), { recursive: true });
  await writeFile(join(project, citation), body);
  await writeFile(
    join(project, copy),
    await readFile(join(mirror, attachment)),
  );
  const path = join(project, "00 Project Admin/20 Source Register.json");
  const register = JSON.stringify({
    sources: [
      {
        id: "slides",
        title: "Sample",
        authority: "primary",
        storage: "project",
        role: "programme",
        status: "queued",
        local_file: copy,
        locator: "https://ntulearn.ntu.edu.sg/ultra/courses/_123_1/outline",
        evidence: `Exact source SHA-256 ${entry.sha256}. Receipt "${citation}".`,
      },
    ],
  });
  await writeFile(path, register);
  const args = ["imports", "curate", "--config", f.configPath, "--json"];
  const r = await runCli(...args);
  assert.equal(r.exitCode, 0, r.stdout + r.stderr);
  const [site] = JSON.parse(r.stdout).sites;
  assert.equal(site.target, "Research/example");
  assert.equal(site.recorded, 1);
  assert.deepEqual(site.pending, []);
  const archive = "90 Resources/10 Preparation Archive/Example.pdf";
  await mkdir(dirname(join(project, archive)), { recursive: true });
  await writeFile(
    join(project, archive),
    await readFile(join(mirror, attachment)),
  );
  const historical = register
    .replace(copy, archive)
    .replace('"role":"programme"', '"role":"historical"');
  await writeFile(path, historical);
  assert.equal(JSON.parse((await runCli(...args)).stdout).sites[0].recorded, 1);
  await writeFile(path, register.replace(copy, `NTULearn/${attachment}`));
  const wrong = await runCli(...args);
  assert.equal(wrong.exitCode, 2);
  assert.match(wrong.stdout, /must be beneath/u);
  await writeFile(path, register);
  const input = join(f.root, "selection.json");
  await writeFile(
    input,
    JSON.stringify({
      target: site.target,
      edition: sha256(
        JSON.stringify([
          site.siteId,
          entry.sourceIdentity,
          entry.version,
          entry.sha256,
        ]),
      ),
      decision: "source-only",
      evidence: "Reviewed",
    }),
  );
  assert.notEqual((await runCli(...args, "--apply", input)).exitCode, 0);
  await writeFile(join(project, citation), `${body} `);
  const altered = await runCli(...args);
  assert.equal(altered.exitCode, 2);
  assert.match(altered.stdout, /invalid importer receipt/u);
  assert.equal(await readFile(path, "utf8"), register);
});

it("does not repeat a source-only decision on a warm read or rebuild", async (t) => {
  const f = await fixture(t);
  await writeFile(
    f.path,
    JSON.stringify({
      target: f.input.target,
      edition: f.input.edition,
      decision: "source-only",
      evidence: "Read in the mirror.",
    }),
  );
  assert.equal((await f.apply()).exitCode, 0);
  const before = await readFile(f.register, "utf8");
  await rm(f.index);
  const retry = await f.apply();
  const after = await readFile(f.register, "utf8");
  const review = await f.preview();
  recordBehaviorEvidence("MF-CURATION-006", () => {
    assert.equal(JSON.parse(before).decision, "source-only");
    assert.equal(JSON.parse(retry.stdout).outcome, "unchanged");
    assert.equal(after, before);
    assert.deepEqual(review.pending, []);
  });
});
