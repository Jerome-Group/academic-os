import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFile,
  link,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { sha256 } from "../../src/checksum.js";
import { writtenControlPaths as paths } from "../../src/conformance/control-paths.js";
import { moduleDecisions } from "../../src/conformance/validate-curation-register.js";
import { withPublisher } from "../../src/curation/publication.js";
import { planLaunchdJob } from "../../src/launchd/index.js";
import { latest, objectPath } from "../../src/papers/catalog.js";
import { describePaperJob } from "../../src/papers/launchd.js";
import { refresh } from "../../src/papers/mirror.js";
import { nextRefresh } from "../../src/papers/run.js";
import {
  flatModuleDefinition,
  validModuleControls,
} from "../fixtures/module-controls.js";
import { paper } from "../fixtures/paper.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const read = (p: string) => readFile(p, "utf8");
const cover =
  "NANYANG TECHNOLOGICAL UNIVERSITY\nSEMESTER II EXAMINATION 2024-2025\nMH2100 - Calculus III\nApril 2025 TIME ALLOWED 2 HOURS\nINSTRUCTIONS TO CANDIDATES\nAnswer all questions.";
const bytes = paper(cover, "first");
const term = "2024-2025 Semester 2";
const issued = `MH2100 ${term}.pdf`;
const relative = "30 Assessments/40 Finals/MH2100_Final_2025_Questions.pdf";
async function fixture(t: TestContext) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "paper-")));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const driveMount = join(dir, "Drive"),
    stateRoot = join(dir, "state"),
    root = join(dir, "mirror"),
    sourceRoot = join(dir, "archive");
  const folder = join(sourceRoot, term);
  for (const p of [join(driveMount, "Y2S1"), stateRoot, root, folder])
    await mkdir(p, { recursive: true, mode: 0o700 });
  const papers = { root, sourceRoot };
  const config = {
    driveMount,
    stateRoot,
    papers,
    semester: "Y2S1",
    module: "MH2100",
    semesterRoots: { Y2S1: "Y2S1" },
  };
  const path = join(dir, "test.json"),
    profile = join(dir, "profile.md"),
    definition = join(dir, "definition.json");
  await writeFile(path, JSON.stringify(config));
  await writeFile(profile, validModuleControls().profile ?? "");
  await writeFile(definition, flatModuleDefinition);
  const source = join(folder, issued);
  await writeFile(source, bytes);
  const module = join(driveMount, "Y2S1", "MH2100");
  const seed = async () => {
    const result = await runCli(
      "seed",
      "--config",
      path,
      "--definition",
      definition,
      "--profile",
      profile,
      "--json",
      "--apply",
    );
    assert.equal(result.exitCode, 0, result.stdout);
    return JSON.parse(result.stdout);
  };
  const run = async (expected: number, ...args: string[]) => {
    const p = await runCli("papers", ...args, "--config", path, "--json");
    assert.equal(p.exitCode, expected, p.stdout + p.stderr);
    return JSON.parse(p.stdout);
  };
  const mirror = () => run(0, "refresh", "--apply", "--mirror-only");
  return {
    run,
    mirror,
    seed,
    root,
    folder,
    dir,
    sourceRoot,
    stateRoot,
    path,
    source,
    module,
    papers,
    destination: join(module, relative),
    map: join(module, paths.sourceMap),
    register: join(module, paths.curationRegister),
  };
}
it("mirrors unique bytes once and keeps previous indexes through loss and revision", async (t) => {
  const f = await fixture(t);
  await copyFile(f.source, join(f.folder, `MH2222 ${term}.pdf`));
  assert.equal((await f.run(0, "refresh")).stats.wanted, 1);
  assert.deepEqual(await readdir(f.root), []);
  const first = await f.mirror();
  assert.equal(first.stats.transferred, 1);
  assert.equal(first.stats.bytesTransferred, Buffer.byteLength(bytes));
  assert.equal(first.stats.duplicates, 1);
  assert.equal(first.mirror.papers, 2);
  const second = await f.mirror();
  assert.deepEqual(first.mirror, second.mirror);
  assert.equal(second.stats.transferred, 0);
  assert.equal(second.stats.changed, false);
  const changed = paper(cover, "second");
  await writeFile(f.source, changed);
  const revision = await f.mirror();
  assert.equal(revision.stats.revisions, 1);
  assert.equal(revision.stats.transferred, 1);
  assert.equal((await latest(f.papers))?.index.previous, first.mirror.digest);
  assert.equal(await read(objectPath(f.root, sha256(bytes))), bytes);
  assert.equal(await read(objectPath(f.root, sha256(changed))), changed);
  await unlink(f.source);
  assert.match((await f.run(2, "refresh", "--apply")).error, /Missing/u);
  const status = await f.run(0, "status");
  assert.equal(status.refresh.lastSuccess, revision.checkedAt);
  assert.deepEqual(status.mirror, revision.mirror);
  assert.equal(status.refresh.outcome, "failed");
  await writeFile(f.source, changed);
  assert.equal((await f.mirror()).stats.transferred, 0);
});
it("resumes a stopped copy without exposing a partial index or retransferring verified bytes", async (t) => {
  const f = await fixture(t);
  await writeFile(join(f.folder, `MH2222 ${term}.pdf`), paper(cover, "second"));
  let published = 0;
  await assert.rejects(
    withPublisher(f.dir, async (publish) =>
      refresh(
        f.papers,
        undefined,
        (await stat(f.root)).dev,
        async () => {
          if (++published === 2) throw new Error("stop transfer");
          return publish();
        },
        true,
      ),
    ),
    /stop transfer/u,
  );
  assert.equal(await latest(f.papers), undefined);
  assert.deepEqual(await readdir(join(f.root, "objects")), [
    `${sha256(bytes)}.pdf`,
  ]);
  assert.equal((await f.mirror()).stats.transferred, 1);
  const object = objectPath(f.root, sha256(bytes));
  await writeFile(object, "changed");
  assert.match((await f.run(2, "refresh", "--apply")).error, /differ/u);
  assert.equal(await read(object), "changed");
});
it("seeds a Module offline, verifies final bytes and provenance and does not rewrite accepted work", async (t) => {
  const f = await fixture(t);
  const first = await f.mirror();
  await rename(f.sourceRoot, join(f.dir, "offline"));
  assert.equal((await f.run(2, "refresh", "--apply")).outcome, "failed");
  const seed = await f.seed();
  assert.match(seed.evidence.join(" "), /finals added 1, held 0/u);
  assert.equal(await read(f.destination), bytes);
  const map = await read(f.map),
    register = await read(f.register);
  assert.deepEqual(JSON.parse(map).finals, [
    { questions: relative, academic_year: "2024-2025", semester: 2 },
  ]);
  const rows = [...moduleDecisions(register).values()];
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.sha256, sha256(bytes));
  assert.equal(rows[0]?.archive?.receipt, first.mirror.digest);
  assert.equal(rows[0]?.relativePath, `${term}/${issued}`);
  const stamp = async () =>
    Promise.all(
      [f.map, f.register, f.destination].map(
        async (p) => (await stat(p, { bigint: true })).mtimeNs,
      ),
    );
  const before = await stamp();
  const result = await f.run(0, "file", "--apply");
  assert.deepEqual(result.targets[0].existing, [relative]);
  assert.deepEqual(result.targets[0].additions, []);
  assert.deepEqual(await stamp(), before);
  assert.equal(await read(f.map), map);
  assert.equal(await read(f.register), register);
  assert.equal(result.modelCalls, 0);
  await writeFile(f.destination, "personal");
  assert.equal((await f.run(3, "file", "--apply")).targets[0].held.length, 1);
  assert.equal(await read(f.destination), "personal");
  assert.equal(await read(f.register), register);
});
it("keeps aliases, answers, other courses and misleading or practice covers outside finals", async (t) => {
  const f = await fixture(t);
  await rename(f.source, join(f.folder, `MH2222 ${term}.pdf`));
  await f.mirror();
  assert.match((await f.seed()).evidence.join(" "), /finals added 0, held 0/u);
  for (const [path, title] of [
    [`MH2100 MH1111 ${term}.pdf`, cover],
    [`MH2100 ${term} Practice.pdf`, cover],
    [`MH2100 ${term} Answers.pdf`, cover],
    [issued, cover.replace("MH2100", "MH9999")],
  ] as const)
    await writeFile(join(f.folder, path), paper(title, path));
  const mixed = await f.run(3, "refresh", "--apply");
  assert.equal(mixed.targets[0].held.length, 2);
  assert.equal(mixed.targets[0].matched, 4);
  for (const title of [
    `SOLUTIONS\n${cover}`,
    cover.replace("2024-2025", "2023-2024"),
    cover.replace("II EXAM", "I EXAM"),
    `${cover}\nSAMPLE FINAL EXAMINATION`,
    `${cover}\nThis paper is a trial exam.`,
    `${cover}\nModel answers`,
    cover.replace("Calculus", "Statistics"),
    `PRACTICE\n${cover}`,
  ]) {
    await writeFile(f.source, paper(title, "cover"));
    assert.deepEqual(
      (await f.run(3, "refresh", "--apply")).targets[0].additions,
      [],
    );
  }
  await assert.rejects(read(f.destination), { code: "ENOENT" });
  assert.equal(moduleDecisions(await read(f.register)).size, 0);
});
it("rejects a practice declaration below the heading on offline seed and accepts ordinary question text", async (t) => {
  const f = await fixture(t);
  const mock = paper(
    cover.replace(
      "Answer all questions.",
      "This is a mock examination provided for practice only.\nIt is not an issued final examination.",
    ),
    "mock",
  );
  await writeFile(f.source, mock);
  await f.mirror();
  const offline = join(f.dir, "offline");
  await rename(f.sourceRoot, offline);
  const report = await f.seed();
  assert.match(report.evidence.join(" "), /finals added 0, held 1/u);
  await assert.rejects(read(f.destination), { code: "ENOENT" });
  assert.equal(moduleDecisions(await read(f.register)).size, 0);
  await rename(offline, f.sourceRoot);
  const real = paper(
    cover +
      "\nQuestion 1. The sample tests have average scores of 60 and 80.\nFind the mean for the combined scores.\nQuestion 2. A player spends two hours a day in practice. Find the mean.",
    "issued",
  );
  await writeFile(f.source, real);
  const result = await f.run(0, "refresh", "--apply");
  assert.deepEqual(result.targets[0].additions, [relative]);
  assert.equal(await read(f.destination), real);
  assert.equal(await read(objectPath(f.root, sha256(mock))), mock);
});
it("rejects source links, linked copies, redirected shelves and edits to the published index", async (t) => {
  const f = await fixture(t);
  const alias = join(f.folder, "alias.pdf");
  await symlink(f.source, alias);
  await f.run(2, "refresh", "--apply");
  assert.equal(await latest(f.papers), undefined);
  await unlink(alias);
  await f.mirror();
  const object = objectPath(f.root, sha256(bytes));
  await link(object, join(f.dir, "alias.pdf"));
  await f.run(2, "refresh", "--apply");
  await unlink(join(f.dir, "alias.pdf"));
  const hidden = join(f.dir, "hidden");
  await rename(f.root, hidden);
  await symlink(hidden, f.root);
  await f.run(2, "refresh", "--apply");
  await unlink(f.root);
  await rename(hidden, f.root);
  const indexes = join(f.root, "indexes");
  await writeFile(join(indexes, (await readdir(indexes))[0] ?? ""), "{}");
  await f.run(2, "file", "--apply");
  assert.equal(await read(f.source), bytes);
});
it("pins quarterly Singapore times and refreshes through the installed runner", async (t) => {
  const f = await fixture(t);
  await f.seed();
  const runner = fileURLToPath(
    new URL("../../src/papers/launchd-runner.js", import.meta.url),
  );
  const description = describePaperJob(process.execPath, runner, f.path);
  const job = planLaunchdJob({
    description,
    homeDirectory: f.dir,
    uid: 501,
    hostTimeZone: "Asia/Singapore",
  });
  assert.equal(job.runAtLoad, false);
  const times = JSON.parse(
    execFileSync(
      "/usr/bin/python3",
      [
        "-I",
        "-B",
        "-c",
        "import sys,plistlib,json; print(json.dumps(plistlib.loads(sys.stdin.buffer.read())['StartCalendarInterval']))",
      ],
      { input: job.plist, encoding: "utf8" },
    ),
  );
  assert.deepEqual(
    times,
    [3, 6, 9, 12].map((Month) => ({ Month, Day: 1, Hour: 10, Minute: 15 })),
  );
  assert.equal(
    nextRefresh(new Date("2027-12-01T02:15:00Z")),
    "2028-03-01T02:15:00.000Z",
  );
  assert.throws(
    () =>
      planLaunchdJob({
        description,
        homeDirectory: f.dir,
        uid: 501,
        hostTimeZone: "UTC",
      }),
    /timezone/u,
  );
  const value = JSON.parse(
    execFileSync(process.execPath, job.programArguments.slice(1), {
      encoding: "utf8",
    }),
  );
  assert.equal(value.targets[0].additions.length, 1);
  assert.equal(await read(f.destination), bytes);
});
it("reconciles an interrupted register exchange and preserves a newer Module edit", async (t) => {
  const f = await fixture(t);
  await f.seed();
  await f.mirror();
  const stop = `import proc from "node:child_process";import {syncBuiltinESMExports} from "node:module";
 const spawn=proc.spawn;proc.spawn=(file,args,options)=>{
  if(args[0]==="exchange"&&args[2]==="20 Curation Register.jsonl")process.exit(72);
  return spawn(file,args,options);
 };syncBuiltinESMExports();`;
  const staged = await runCliWithEnvironment(
    {
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(stop)}`,
    },
    "papers",
    "file",
    "--config",
    f.path,
    "--apply",
    "--json",
  );
  assert.equal(staged.exitCode, 72, staged.stdout + staged.stderr);

  assert.equal(await read(f.destination), bytes);
  const map = await read(f.map);
  assert.equal(JSON.parse(map).finals[0].questions, relative);
  assert.equal(moduleDecisions(await read(f.register)).size, 0);
  await writeFile(f.map, `${map} `);
  assert.match(
    (await f.run(3, "file", "--apply")).targets[0].error,
    /changed/u,
  );
  assert.equal(await read(f.map), `${map} `);
  await writeFile(f.map, map);
  await writeFile(
    join(f.folder, `MH2999 ${term}.pdf`),
    paper(cover, "additional"),
  );
  await f.mirror();
  await f.run(0, "file", "--apply");
  assert.equal(moduleDecisions(await read(f.register)).size, 1);
  assert.equal(await read(f.map), map);
  assert.deepEqual(
    (await f.run(0, "file", "--apply")).targets[0].additions,
    [],
  );
});
