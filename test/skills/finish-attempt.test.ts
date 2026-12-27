import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  copyFile,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { setTimeout } from "node:timers/promises";

type Candidate = { name: string; origin: string };
type Artifact = { path: string; sha256: string; role: string };
type Plan = { destinationName: string; sha256: string };
type Result = {
  status: string;
  code?: string;
  message?: string;
  candidates?: Candidate[];
  pending?: { name?: string; code: string }[];
  plan?: Plan;
  receipt?: { artifact: Artifact };
  recoveryPath?: string;
};

const sha256 = (data: string) =>
  createHash("sha256").update(data).digest("hex");
const source = "%PDF-1.7\nSynthetic worked attempt\n";
const second = "%PDF-1.7\nSynthetic second attempt\n";
const dates = ["2026-12-26", "2026-12-27"];

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "finish-attempt-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const script = join(root, "installed-finish", "scripts", "attempt.mjs");
  const inbox = join(root, "Native Downloads");
  const desktop = join(root, "Desktop");
  const custom = join(root, "Configured Inbox");
  const module = join(root, "Sample Module");
  const admin = join(module, "00 Module Admin");
  const definition = join(admin, "10 Module Definition.json");
  const area = join(module, "70 Learning", "20 Tutorials");
  const home = join(area, "Tutorial A");
  await Promise.all(
    [
      inbox,
      desktop,
      custom,
      admin,
      home,
      join(root, "installed-finish", "scripts"),
    ].map((path) => mkdir(path, { recursive: true })),
  );
  await copyFile("skills/finish/scripts/attempt.mjs", script);
  const definitionText = '{"module":"SAMPLE"}\n';
  await writeFile(definition, definitionText);
  const target = {
    kind: "module",
    root: module,
    definitionSha256: sha256(definitionText),
    area: "20 Tutorials",
    folder: "Tutorial A",
  };
  const run = (request: unknown, expectedExit = 0) =>
    new Promise<Result>((resolve, reject) => {
      const child = spawn(process.execPath, [script], {
        cwd: root,
        env: { PATH: "", HOME: root, TMPDIR: root },
        stdio: "pipe",
      });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8").on("data", (text: string) => {
        stdout += text;
      });
      child.stderr.setEncoding("utf8").on("data", (text: string) => {
        stderr += text;
      });
      child.on("error", reject);
      child.on("close", (exit) => {
        try {
          assert.equal(stderr, "");
          assert.equal(exit, expectedExit, stdout);
          resolve(JSON.parse(stdout));
        } catch (error) {
          reject(error);
        }
      });
      child.stdin.end(JSON.stringify(request));
    });
  const discover = (inboxName?: string) =>
    run({
      action: "discover",
      inboxes: [desktop, inbox, custom],
      target,
      ...(inboxName && { inboxName }),
      stem: "Tutorial A",
    });
  const select = (inventory: Result, name: string) => {
    const result = inventory.candidates?.find((entry) => entry.name === name);
    assert.ok(result, name);
    return result;
  };
  const prepare = (candidate: Candidate, date = dates[0], expectedExit = 0) =>
    run(
      { action: "prepare", candidate, target, stem: "Tutorial A", date },
      expectedExit,
    );
  const preserve = (plan: Plan | undefined, expectedExit = 0) =>
    run({ action: "preserve", plan, matched: true }, expectedExit);
  return {
    root,
    inbox,
    desktop,
    custom,
    definition,
    home,
    target,
    run,
    discover,
    select,
    prepare,
    preserve,
  };
}

const platform = { skip: !["darwin", "linux"].includes(process.platform) };

test(
  "installed attempt helper preserves exact originals and recovers only explicitly moved inbox copies",
  platform,
  async (t) => {
    const f = await fixture(t);
    const original = join(f.inbox, "Annotated.pdf");
    await Promise.all([
      writeFile(original, source),
      writeFile(join(f.desktop, "Same name.pdf"), second),
      writeFile(join(f.custom, "Later.pdf"), second),
      writeFile(join(f.inbox, "Open.pdf.crdownload"), source),
      writeFile(join(f.inbox, "Disguised.pdf"), "#!/bin/sh\n", { mode: 0o600 }),
      writeFile(join(f.inbox, "Program.pdf"), source, { mode: 0o700 }),
      symlink(original, join(f.desktop, "Symlink.pdf")),
    ]);
    await writeFile(join(f.inbox, "MultiLink.pdf"), source);
    await link(join(f.inbox, "MultiLink.pdf"), join(f.custom, "HardLink.pdf"));
    if (process.platform === "darwin") {
      const alias = join(f.inbox, "Alias.pdf");
      await writeFile(alias, source);
      execFileSync("/usr/bin/xattr", [
        "-w",
        "-x",
        "com.apple.FinderInfo",
        "0000000000000000800000000000000000000000000000000000000000000000",
        alias,
      ]);
    }
    const recent = await f.discover();
    assert.ok(
      recent.pending?.some(
        ({ name, code }) =>
          name === "Annotated.pdf" && code === "download-active",
      ),
    );
    await setTimeout(2_050);
    const inventory = await f.discover();
    for (const unsafe of [
      "Program.pdf",
      "Symlink.pdf",
      "HardLink.pdf",
      "Open.pdf.crdownload",
    ]) {
      assert.ok(inventory.pending?.some(({ name }) => name === unsafe));
      assert.ok(!inventory.candidates?.some(({ name }) => name === unsafe));
    }
    if (process.platform === "darwin")
      assert.ok(
        inventory.pending?.some(
          ({ name, code }) => name === "Alias.pdf" && code === "finder-alias",
        ),
      );
    await f.prepare(f.select(inventory, "Disguised.pdf"), dates[0], 1);
    const first = await f.prepare(f.select(inventory, "Annotated.pdf"));
    await f.run({ action: "preserve", plan: first.plan, matched: false }, 1);
    assert.deepEqual(await readdir(f.home), []);
    const result = await f.preserve(first.plan);
    assert.equal(result.status, "preserved");
    assert.deepEqual(result.receipt?.artifact, {
      path: "70 Learning/20 Tutorials/Tutorial A/Tutorial A_Attempt.pdf",
      sha256: sha256(source),
      role: "attempt",
    });
    const saved = join(f.home, "Tutorial A_Attempt.pdf");
    assert.equal(await readFile(saved, "utf8"), source);
    assert.equal(await readFile(original, "utf8"), source);
    assert.equal((await f.preserve(first.plan)).status, "reused");

    const later = await f.prepare(f.select(inventory, "Later.pdf"), dates[1]);
    assert.equal(
      later.plan?.destinationName,
      "Tutorial A_Attempt 2026-12-27.pdf",
    );
    assert.equal((await f.preserve(later.plan)).status, "preserved");
    assert.deepEqual((await readdir(f.home)).sort(), [
      "Tutorial A_Attempt 2026-12-27.pdf",
      "Tutorial A_Attempt.pdf",
    ]);
    const alreadyFiled = await f.prepare(
      f.select(inventory, "Later.pdf"),
      "2026-12-29",
    );
    assert.equal(
      alreadyFiled.plan?.destinationName,
      later.plan?.destinationName,
    );
    assert.equal((await f.preserve(alreadyFiled.plan)).status, "reused");

    const project = join(f.root, "Sample Project");
    const projectAdmin = join(project, "00 Project Admin");
    const researchHome =
      "20 Supervisor Meetings/2026-12-26 Example/20 Exercises/03 Examples";
    const personal = join(f.root, "Personal Teaching");
    await Promise.all([
      mkdir(projectAdmin, { recursive: true }),
      mkdir(join(project, researchHome), { recursive: true }),
      mkdir(join(personal, "20 Tutorials"), { recursive: true }),
    ]);
    const projectDefinition = '{"project":"EXAMPLE"}';
    await writeFile(
      join(projectAdmin, "10 Project Definition.json"),
      projectDefinition,
    );
    const structures = [
      {
        target: {
          kind: "research",
          root: project,
          definitionSha256: sha256(projectDefinition),
          area: "20 Exercises",
          meeting: "2026-12-26 Example",
          unit: "03 Examples",
        },
        home: researchHome,
      },
      {
        target: { kind: "personal", root: personal, area: "20 Tutorials" },
        home: "20 Tutorials",
      },
    ];
    for (const { target, home } of structures) {
      const prepared = await f.run({
        action: "prepare",
        candidate: f.select(inventory, "Later.pdf"),
        target,
        stem: "Example",
        date: dates[0],
      });
      const saved = await f.preserve(prepared.plan);
      assert.equal(saved.receipt?.artifact.path, `${home}/Example_Attempt.pdf`);
      assert.equal(
        await readFile(join(target.root, home, "Example_Attempt.pdf"), "utf8"),
        second,
      );
      if (target.kind === "personal")
        await f.run({ action: "cleanup", receipt: saved.receipt }, 1);
    }
    const rediscovered = await f.discover();
    const preserved = f.select(rediscovered, "Tutorial A_Attempt.pdf");
    assert.equal(preserved.origin, "preserved");
    assert.equal(
      (await f.preserve((await f.prepare(preserved, dates[1])).plan)).status,
      "reused",
    );

    const cleanup = { action: "cleanup", receipt: result.receipt };
    const parked = `${saved}.parked`;
    await rename(saved, parked);
    await writeFile(saved, second);
    assert.equal((await f.run(cleanup, 2)).code, "copy-unverified");
    assert.equal(await readFile(original, "utf8"), source);
    await rm(saved);
    await rename(parked, saved);
    const moved = await f.run(cleanup);
    assert.equal(moved.status, "moved");
    assert.ok(
      moved.recoveryPath?.startsWith(join(f.inbox, ".aos-attempt-recovery-")),
    );
    assert.ok(moved.recoveryPath);
    assert.equal(await readFile(moved.recoveryPath, "utf8"), source);
    await assert.rejects(lstat(original), { code: "ENOENT" });
    assert.equal(await readFile(saved, "utf8"), source);
    assert.equal((await f.run(cleanup)).status, "already-moved");
    assert.equal((await f.preserve(first.plan)).status, "reused");
  },
);

test(
  "installed attempts refuse renamed parents, changed source and authority, and occupied names",
  platform,
  async (t) => {
    const f = await fixture(t);
    const sourcePath = join(f.inbox, "Prepared.pdf");
    const changedPath = join(f.inbox, "Changed.pdf");
    await Promise.all([
      writeFile(sourcePath, source),
      writeFile(changedPath, source),
    ]);
    await setTimeout(2_050);
    const inventory = await f.discover();
    const prepared = await f.prepare(f.select(inventory, "Prepared.pdf"));
    const changed = await f.prepare(f.select(inventory, "Changed.pdf"));
    const parked = `${f.home} original`;
    await rename(f.home, parked);
    await mkdir(f.home);
    assert.equal(
      (await f.preserve(prepared.plan, 2)).code,
      "directory-changed",
    );
    assert.deepEqual(await readdir(f.home), []);
    await rm(f.home, { recursive: true });
    await rename(parked, f.home);

    await writeFile(changedPath, second);
    assert.equal((await f.preserve(changed.plan, 2)).code, "source-changed");
    assert.equal(await readFile(changedPath, "utf8"), second);
    assert.deepEqual(await readdir(f.home), []);

    const definition = await readFile(f.definition);
    await writeFile(f.definition, "{}");
    assert.equal(
      (await f.preserve(prepared.plan, 2)).code,
      "authority-changed",
    );
    await writeFile(f.definition, definition);

    const saved = join(f.home, "Tutorial A_Attempt.pdf");
    await writeFile(saved, second);
    assert.equal((await f.preserve(prepared.plan, 2)).code, "attempt-conflict");
    assert.equal(await readFile(saved, "utf8"), second);
    assert.equal(await readFile(sourcePath, "utf8"), source);
  },
);

test(
  "installed attempts replay an interrupted exclusive publication and keep any partial stage hidden",
  platform,
  async (t) => {
    const f = await fixture(t);
    const sourcePath = join(f.inbox, "Picked.pdf");
    await writeFile(sourcePath, source);
    await setTimeout(2_050);
    const selected = await f.prepare(
      f.select(await f.discover(), "Picked.pdf"),
    );
    const plan = selected.plan;
    assert.ok(plan);
    const key = sha256(`${plan.destinationName}\0${plan.sha256}`).slice(0, 32);
    const stage = join(f.home, `.aos-attempt-${key}-${randomUUID()}`);
    const partial = join(f.home, `.aos-attempt-${key}-${randomUUID()}`);
    const saved = join(f.home, plan.destinationName);
    await writeFile(partial, "incomplete", { mode: 0o400 });
    const independent = join(f.inbox, "Independent.pdf");
    await writeFile(independent, source);
    await link(independent, saved);
    assert.equal((await f.preserve(plan, 2)).code, "unsafe-file");
    assert.equal((await lstat(saved)).nlink, 2);
    await rm(saved);

    await writeFile(stage, second, { mode: 0o400 });
    await link(stage, saved);
    assert.equal((await f.preserve(plan, 2)).code, "attempt-conflict");
    assert.equal(await readFile(stage, "utf8"), second);
    assert.equal(await readFile(saved, "utf8"), second);
    await rm(saved);
    await rm(stage);

    await writeFile(stage, source, { mode: 0o400 });
    await link(stage, saved);
    const fresh = await f.discover("Picked.pdf");
    const recovered = await f.prepare(f.select(fresh, "Picked.pdf"));
    assert.equal(recovered.plan?.destinationName, plan.destinationName);
    assert.equal((await lstat(saved)).nlink, 2);
    const result = await f.preserve(recovered.plan);
    assert.equal(result.status, "reused");
    assert.equal(await readFile(saved, "utf8"), source);
    assert.equal(await readFile(sourcePath, "utf8"), source);
    await assert.rejects(lstat(stage), { code: "ENOENT" });
    assert.equal((await lstat(saved)).nlink, 1);
    assert.equal(await readFile(partial, "utf8"), "incomplete");
    await writeFile(sourcePath, second);
    const cleanup = await f.run(
      { action: "cleanup", receipt: result.receipt },
      2,
    );
    assert.equal(cleanup.code, "source-changed");
    assert.equal(await readFile(sourcePath, "utf8"), second);
  },
);

test(
  "installed attempt helper selects an exact name in a crowded Downloads folder",
  platform,
  async (t) => {
    const f = await fixture(t);
    for (let index = 0; index < 65; index += 1)
      await writeFile(join(f.inbox, `Download ${index}.pdf`), source);
    const chosen = "The issued work.pdf";
    await writeFile(join(f.inbox, chosen), source);
    await symlink(join(f.inbox, chosen), join(f.inbox, "Linked.pdf"));
    await setTimeout(2_050);
    assert(
      (await f.discover()).pending?.some(({ code }) => code === "scan-limited"),
    );
    const exact = await f.discover(chosen);
    assert.deepEqual(
      exact.candidates?.map(({ name }) => name),
      [chosen],
    );
    const prepared = await f.prepare(f.select(exact, chosen));
    assert.equal((await f.preserve(prepared.plan)).status, "preserved");
    assert.equal(await readFile(join(f.inbox, chosen), "utf8"), source);
    const linked = await f.discover("Linked.pdf");
    assert.equal(
      linked.candidates?.some(({ origin }) => origin === "inbox"),
      false,
    );
    assert(linked.pending?.some(({ code }) => code === "unsafe-file"));
  },
);
