import { editModuleDefinition } from "../fixtures/module-controls.js";
import { recordBehaviorEvidence } from "../support/rule-evidence.js";
import assert from "node:assert/strict";
import {
  mkdir,
  link,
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
 if(p.startsWith(${JSON.stringify(join(dirname(f.register), ".curation-"))}) && flags==="wx")process.exit(71);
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
  await link(f.source, f.copy);
  const linked = await f.apply();
  assert.equal(linked.exitCode, 2);
  assert.match(linked.stdout, /linked/u);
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

it("protects the register from a short stage and recovers both sides of an interrupted exchange", async (t) => {
  const f = await fixture(t);
  const directory = dirname(f.register);
  const pending = join(directory, ".curation-exchange");
  const preload = `import fs from "node:fs/promises"; import {syncBuiltinESMExports} from "node:module";
 const open=fs.open;fs.open=async(p,flags,...args)=>{
  const file=await open(p,flags,...args);
  if(p.startsWith(${JSON.stringify(join(directory, ".curation-"))})&&flags==="wx"){
   const write=file.writeFile.bind(file);
   file.writeFile=text=>write(text.slice(0,27));
  }
  return file;
 };syncBuiltinESMExports();`;
  const short = await f.apply({
    NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(preload)}`,
  });
  assert.equal(short.exitCode, 2);
  assert.match(short.stdout, /Incomplete decision/u);
  assert.equal(await readFile(f.register, "utf8"), "");
  const stop = `import proc from "node:child_process";import {syncBuiltinESMExports} from "node:module";
 const spawn=proc.spawn;proc.spawn=(file,args,options)=>{
  if(args[0]==="exchange"&&args[1]===".curation-exchange")process.exit(72);
  return spawn(file,args,options);
 };syncBuiltinESMExports();`;
  const staged = await f.apply({
    NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(stop)}`,
  });
  assert.equal(staged.exitCode, 72, staged.stdout + staged.stderr);
  assert.equal(await readFile(f.register, "utf8"), "");
  const next = await readFile(pending, "utf8");
  assert.equal(validateCurationRegister(next).status, "pass");
  const schedule = await readFile(f.schedulePath);
  await rm(f.schedulePath);
  assert.equal((await f.apply()).exitCode, 2);
  assert.equal(await readFile(f.register, "utf8"), "");
  assert.equal(await readFile(pending, "utf8"), next);
  await writeFile(f.schedulePath, schedule);
  const readback = await runCli(
    "routine",
    "morning",
    "--config",
    f.configPath,
    "--json",
  );
  assert.match(readback.stdout, /publication interrupted/u);
  const after = `import fs from "node:fs/promises";import {syncBuiltinESMExports} from "node:module";
 const unlink=fs.unlink;fs.unlink=async p=>{if(p===${JSON.stringify(pending)})process.exit(73);return unlink(p);};syncBuiltinESMExports();`;
  await rm(f.index);
  const committed = await f.apply({
    NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(after)}`,
  });
  assert.equal(committed.exitCode, 73, committed.stdout + committed.stderr);
  assert.equal(await readFile(f.register, "utf8"), next);
  assert.equal(await readFile(pending, "utf8"), "");
  await rm(f.index);
  await rm(f.schedulePath);
  const placed = await readFile(f.copy);
  await writeFile(f.copy, "new annotation");
  assert.equal((await f.apply()).exitCode, 2);
  assert.equal(await readFile(pending, "utf8"), "");
  assert.equal(await readFile(f.copy, "utf8"), "new annotation");
  await writeFile(f.copy, placed);
  const retry = await f.apply();
  assert.equal(retry.exitCode, 0, retry.stdout + retry.stderr);
  assert.equal(JSON.parse(retry.stdout).outcome, "unchanged");
  assert.equal(await readFile(f.register, "utf8"), next);
  await assert.rejects(stat(pending), { code: "ENOENT" });
});

function history(decision: string, checksum?: string, path?: string) {
  return `${JSON.stringify({
    schema_version: 3,
    integration: "ntulearn",
    source_id: "example",
    source_path: "03 Example/Slides.pdf",
    role: "lecture",
    timestamp: "2026-01-01T00:00:00Z",
    decision,
    checksum,
    destination: path,
    evidence: "Module owner reviewed this source.",
    ...(decision === "rederived"
      ? { derived: ["00 Module Admin/40 Source Map.json"] }
      : {}),
  })}\n`;
}

it("requires an unambiguous site, standing decision and exact content for unsited history", async (t) => {
  const f = await fixture(t);
  const digest = sha256(await readFile(f.source, "utf8"));
  for (const action of ["source-only", "rederived"]) {
    await writeFile(f.register, history(action, digest));
    const site = await f.preview();
    assert.equal(site.recorded, 1);
    assert.deepEqual(site.pending, []);
  }
  const old = history("source-only", digest);
  for (const rows of [
    history("source-only", sha256("different")),
    old + history("withdrawn"),
    old + history("requires-decision", digest),
  ]) {
    await writeFile(f.register, rows);
    assert.equal((await f.preview()).pending.length, 1);
  }
  await writeFile(f.register, old);
  await writeFile(
    join(f.moduleRoot, writtenControlPaths.definition),
    editModuleDefinition((d) => ({
      ...d,
      sources: {
        ntulearn: [
          {
            role: "primary",
            destination: "NTULearn",
            evidence: ["course-site"],
          },
          {
            role: "tutorials",
            destination: "NTULearn Extra",
            evidence: ["course-site"],
          },
        ],
      },
    })),
  );
  await publishFixture(f.config, f.configPath, [
    { key: "Example", courseId: "one", destination: f.mirror },
    {
      key: "Extra",
      courseId: "two",
      destination: join(f.moduleRoot, "NTULearn Extra"),
    },
  ]);
  const ambiguous = await f.preview();
  assert.equal(ambiguous.pending.length, 1);
  assert.match(ambiguous.pending[0].reason, /site/u);
});

it("shows competing copy paths instead of silently choosing a matching digest", async (t) => {
  const f = await fixture(t);
  const digest = sha256(await readFile(f.source, "utf8"));
  const other = destination.replace("01.pdf", "02.pdf");
  await writeFile(
    f.register,
    history("curated", digest, destination) +
      history("curated", digest, other).replace("03 Example/", "04 Other/"),
  );
  const site = await f.preview();
  assert.equal(site.duplicates, 0);
  assert.deepEqual(site.pending[0].matches, [destination, other]);
  assert.match(site.pending[0].reason, /multiple/i);
});

it("retains a concurrent register edit across exchange and blocks further writes", async (t) => {
  const f = await fixture(t);
  const pending = join(dirname(f.register), ".curation-exchange");
  const manual = history("requires-decision");
  const inject = `import proc from "node:child_process";import {appendFileSync} from "node:fs";import {syncBuiltinESMExports} from "node:module";
 const spawn=proc.spawn;proc.spawn=(file,args,options)=>{
 if(args[0]==="exchange"&&args[1]===".curation-exchange")appendFileSync(${JSON.stringify(f.register)},${JSON.stringify(manual)});
 return spawn(file,args,options);
 };syncBuiltinESMExports();`;
  const r = await f.apply({
    NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(inject)}`,
  });
  assert.equal(r.exitCode, 2, r.stdout + r.stderr);
  assert.match(r.stdout, /inspect .curation-exchange/u);
  const current = await readFile(f.register, "utf8");
  assert.equal(
    JSON.parse(current).source_id,
    `ntulearn:edition:${f.input.edition}`,
  );
  await rm(f.index);
  assert.equal((await f.apply()).exitCode, 2);
  assert.equal(await readFile(f.register, "utf8"), current);
  assert.equal(await readFile(pending, "utf8"), manual);
  const morning = await runCli(
    "routine",
    "morning",
    "--config",
    f.configPath,
    "--json",
  );
  assert.match(morning.stdout, /publication interrupted/u);
});
