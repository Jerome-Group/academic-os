import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkProfiles,
  FULL_CHECK_PROFILE_TIMEOUT_MS,
} from "../../src/capabilities/checks.js";
import { runRepositoryRepair } from "../../src/routine/repository-repair.js";
import {
  createRepositoryRepairPorts,
  runRepositoryProcess,
} from "../../src/routine/repository-repair-adapters.js";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "repair-checkout-"));
  const primary = join(root, "primary");
  const release = join(root, "release");
  const privateStateRoot = join(root, "private");
  await mkdir(primary);
  const git = async (args: string[], cwd = primary) => {
    const result = await runRepositoryProcess({
      executable: "/usr/bin/git",
      args,
      cwd,
    });
    assert.equal(result.code, 0, result.output);
    return result.output.trim();
  };
  await git(["init", "--bare", join(root, "remote.git")]);
  await git(["init", "-b", "main"]);
  await writeFile(join(primary, "synthetic"), "Synthetic baseline.\n");
  await writeFile(
    join(primary, "package.json"),
    JSON.stringify({ name: "synthetic-repair", version: "1.0.0" }),
  );
  await writeFile(
    join(primary, "package-lock.json"),
    JSON.stringify({
      name: "synthetic-repair",
      version: "1.0.0",
      lockfileVersion: 3,
      packages: {},
    }),
  );
  await writeFile(join(primary, ".gitignore"), "node_modules/\n");
  const commit = async (cwd = primary) => {
    await git(["add", "."], cwd);
    await git(
      [
        "-c",
        "user.name=Synthetic",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "-m",
        "Synthetic baseline",
      ],
      cwd,
    );
    return git(["rev-parse", "HEAD"], cwd);
  };
  const base = await commit();
  await git(["remote", "add", "origin", join(root, "remote.git")]);
  await git(["push", "origin", "main"]);
  await git(["worktree", "add", "--detach", release, base]);
  const input = {
    repositoryRoot: release,
    privateStateRoot,
    codexPath: process.execPath,
    ghPath: process.execPath,
  };
  return {
    root,
    primary,
    release,
    base,
    git,
    commit,
    input,
    ports: createRepositoryRepairPorts(input),
    close: () => rm(root, { recursive: true, force: true }),
  };
}

test("scheduled adapter bounds bootstrap separately and retains Full evidence", async (t) => {
  const f = await fixture();
  const codexPath = join(f.root, "fixture-codex");
  const control = join(f.root, "control");
  const visits = join(f.root, "sandbox-visits.jsonl");
  const fullCommand = [
    "node",
    "dist/src/cli.js",
    "capabilities",
    "check",
    "--profile",
    "full",
    "--log",
    "<private-log>",
    "--json",
  ];
  try {
    await symlink(resolve("node_modules"), join(f.root, "node_modules"));
    await writeFile(join(f.primary, ".gitignore"), "node_modules/\ndist/\n");
    await writeFile(
      join(f.primary, "package.json"),
      JSON.stringify({
        name: "synthetic-repair",
        version: "1.0.0",
        type: "module",
        scripts: {
          ...Object.fromEntries(
            checkProfiles.full.map((action) => [action, "node -e ''"]),
          ),
          build: "node bootstrap.mjs",
          "rule-coverage:check": "node rule-coverage.mjs",
        },
      }),
    );
    await writeFile(
      join(f.primary, "bootstrap.mjs"),
      `import { cpSync, existsSync } from "node:fs";
if (process.env.FIXTURE_BOOTSTRAP_MODE === "failure") {
  console.error("controlled bootstrap failure");
  process.exit(7);
}
if (!existsSync("dist/src/cli.js")) cpSync(${JSON.stringify(resolve("dist/src"))}, "dist/src", { recursive: true });
console.log("fixture bootstrap completed");
`,
    );
    await mkdir(join(f.primary, "scripts"));
    await writeFile(
      join(f.primary, "rule-coverage.mjs"),
      `const mode = process.env.FIXTURE_BOOTSTRAP_MODE;
if (mode.startsWith("full-")) {
  console.log("first-run fixture failure");
  console.log("x".repeat(mode === "full-truncated" ? 600_000 : 32_000));
  process.exitCode = 9;
}
`,
    );
    await writeFile(
      join(f.primary, "scripts/synthetic-cheatsheet-journey.mjs"),
      "console.log('fixture journey completed');\n",
    );
    await writeFile(
      codexPath,
      `#!${process.execPath}
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
const args = process.argv.slice(2);
assert.equal(args[0], "sandbox");
assert.equal(args[3], "--include-managed-config");
assert.equal(args[5], process.cwd());
assert.match(args[7], /network = { enabled = false }/);
assert.equal(args[8], "--allow-unix-socket");
assert.equal(args[9], process.env.TMPDIR);
assert.equal(args[10], "--");
assert.equal(process.env.ACADEMIC_OS_REPOSITORY_FIXTURE_TRANSPORT, "unix");
const command = args.slice(11);
const mode = readFileSync(${JSON.stringify(control)}, "utf8");
const build = command[0] === "npm";
const privateLog = build ? undefined : command.at(-2);
if (privateLog) {
  assert.equal(dirname(privateLog), process.env.TMPDIR);
  assert.match(privateLog, /full-check-[0-9a-f-]+\\.json$/u);
}
const observed = command.map((argument) => argument === privateLog ? "<private-log>" : argument);
assert.deepEqual(observed, build ? ["npm", "run", "build"] : ${JSON.stringify(fullCommand)});
appendFileSync(${JSON.stringify(visits)}, JSON.stringify({ command: observed, pid: process.pid }) + "\\n");
if (build && mode === "timeout") {
  console.log("controlled bootstrap timeout");
  setInterval(() => {}, 10_000);
} else {
  const run = spawnSync(command[0], command.slice(1), {
    env: { ...process.env, FIXTURE_BOOTSTRAP_MODE: mode },
    stdio: "inherit",
  });
  if (privateLog && mode === "full-missing") unlinkSync(privateLog);
  if (privateLog && mode === "full-different") {
    const report = JSON.parse(readFileSync(privateLog, "utf8"));
    report.checks[0].outputSha256 = "0".repeat(64);
    writeFileSync(privateLog, JSON.stringify(report, null, 2) + "\\n");
  }
  if (privateLog && (mode === "full-capsule-changed" || mode === "full-capsule-extra")) {
    const report = JSON.parse(readFileSync(privateLog, "utf8"));
    const stage = report.checks.find(({ action }) => action === "npm run rule-coverage:check");
    assert.match(stage.privateDiagnostics.stdout, /first-run fixture failure/u);
    if (mode === "full-capsule-extra") stage.privateDiagnostics.extra = "unbound fixture output";
    else stage.privateDiagnostics.stdout = stage.privateDiagnostics.stdout.replace("first-run", "stale-run");
    writeFileSync(privateLog, JSON.stringify(report, null, 2) + "\\n");
  }
  process.exitCode = run.status ?? 1;
}
`,
      { mode: 0o700 },
    );
    const ports = createRepositoryRepairPorts({ ...f.input, codexPath });
    const candidate = await ports.createCandidate({
      base: await f.commit(),
      directory: join(f.root, "candidate"),
      branch: "codex/fixture-bootstrap-check",
    });
    const deadlines: number[] = [];
    const schedule = globalThis.setTimeout;
    const now = performance.now.bind(performance);
    const cancel = globalThis.clearTimeout;
    let elapsed = 0;
    let bootstrapTimer: NodeJS.Timeout | undefined;
    let expedite = false;
    t.mock.method(performance, "now", () => now() + elapsed);
    t.mock.method(
      globalThis,
      "setTimeout",
      (...[callback, delay, ...args]: Parameters<typeof setTimeout>) => {
        if (delay === undefined || delay < 100_000)
          return schedule(callback, delay, ...args);
        deadlines.push(Math.round(delay / 1_000) * 1_000);
        if (delay > 480_000) return schedule(callback, delay, ...args);
        bootstrapTimer = schedule(callback, expedite ? 1_200 : delay, ...args);
        return bootstrapTimer;
      },
    );
    t.mock.method(
      globalThis,
      "clearTimeout",
      (...[timer]: Parameters<typeof clearTimeout>) => {
        if (bootstrapTimer !== undefined && timer === bootstrapTimer) {
          elapsed += 480_000;
          bootstrapTimer = undefined;
        }
        cancel(timer);
      },
    );
    for (const { mode, exitCode } of [
      { mode: "failure", exitCode: 7 },
      { mode: "timeout", exitCode: null },
      { mode: "retry", exitCode: 0 },
    ]) {
      const evidence = join(f.root, mode);
      const checkLog = join(evidence, "check.log");
      await writeFile(control, mode);
      expedite = mode === "timeout";
      const receipt = await ports.checks(candidate, evidence);
      const expected =
        exitCode === 0
          ? [
              ["bootstrap build", 0],
              ["check", 0],
            ]
          : [["bootstrap build", exitCode]];
      assert.equal(receipt.passed, exitCode === 0);
      assert.equal(receipt.diagnosticsComplete, true);
      assert.deepEqual(
        receipt.actions.map(({ action, exitCode }) => [action, exitCode]),
        expected,
      );
      const bootstrapLog = await readFile(join(evidence, "bootstrap.log"));
      assert.match(
        bootstrapLog.toString(),
        new RegExp(
          exitCode === 0
            ? "fixture bootstrap completed"
            : `controlled bootstrap ${mode}`,
        ),
      );
      assert.equal(
        receipt.actions[0]?.outputSha256,
        createHash("sha256").update(bootstrapLog).digest("hex"),
      );
      if (exitCode === 0) {
        const output = await readFile(checkLog);
        const full = JSON.parse(output.toString());
        assert.equal(full.profile, "full");
        assert.equal(full.outcome, "passed");
        assert.deepEqual(
          full.checks.map(
            ({ action, outcome }: { action: string; outcome: string }) => [
              action,
              outcome,
            ],
          ),
          [
            ...checkProfiles.full.map((action) => [
              `npm run ${action}`,
              "passed",
            ]),
            ["synthetic cheatsheet journey", "passed"],
          ],
        );
        assert.equal(
          receipt.actions[1]?.outputSha256,
          createHash("sha256").update(output).digest("hex"),
        );
      } else {
        await assert.rejects(lstat(checkLog), { code: "ENOENT" });
      }
    }
    const failedModes = [
      "full-failed",
      "full-truncated",
      "full-missing",
      "full-different",
      "full-capsule-changed",
      "full-capsule-extra",
    ];
    for (const mode of failedModes) {
      const evidence = join(f.root, mode);
      await writeFile(control, mode);
      const receipt = await ports.checks(candidate, evidence);
      assert.equal(receipt.passed, false);
      assert.equal(receipt.diagnosticsComplete, mode === "full-failed");
      assert.deepEqual(
        receipt.actions.map(({ action, exitCode }) => [action, exitCode]),
        [
          ["bootstrap build", 0],
          ["check", 1],
        ],
      );
      assert.doesNotMatch(
        JSON.stringify(receipt),
        /first-run fixture failure/u,
      );
      const publicEvidence = await readFile(
        join(evidence, "check.log"),
        "utf8",
      );
      assert.doesNotMatch(
        publicEvidence,
        /first-run fixture failure|"privateDiagnostics"\s*:/u,
      );
      const diagnostics = join(evidence, "full-check-diagnostics.json");
      if (
        [
          "full-missing",
          "full-different",
          "full-capsule-changed",
          "full-capsule-extra",
        ].includes(mode)
      ) {
        await assert.rejects(lstat(diagnostics), { code: "ENOENT" });
        continue;
      }
      assert.equal((await lstat(diagnostics)).mode & 0o777, 0o600);
      const retained = JSON.parse(await readFile(diagnostics, "utf8"));
      const { privateDiagnostics } = retained.checks.find(
        ({ action }: { action: string }) =>
          action === "npm run rule-coverage:check",
      );
      assert.equal(privateDiagnostics.truncated, mode === "full-truncated");
      if (mode === "full-failed") {
        assert.match(privateDiagnostics.stdout, /first-run fixture failure/u);
        assert.ok(Buffer.byteLength(privateDiagnostics.stdout) > 32_000);
      }
    }
    t.mock.restoreAll();
    assert.deepEqual(deadlines, [
      480_000,
      480_000,
      480_000,
      FULL_CHECK_PROFILE_TIMEOUT_MS + 60_000,
      ...failedModes.flatMap(() => [
        480_000,
        FULL_CHECK_PROFILE_TIMEOUT_MS + 60_000,
      ]),
    ]);
    const invocations = (await readFile(visits, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      invocations.map(({ command }) => command),
      [
        ["npm", "run", "build"],
        ["npm", "run", "build"],
        ["npm", "run", "build"],
        fullCommand,
        ...failedModes.flatMap(() => [["npm", "run", "build"], fullCommand]),
      ],
    );
    for (const { pid } of invocations)
      assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
    assert.equal(await ports.releaseCandidate?.(candidate), true);
    await assert.rejects(lstat(candidate.root), { code: "ENOENT" });
    assert.match(
      await readFile(join(f.root, "retry", "check.log"), "utf8"),
      /"outcome": "passed"/u,
    );
  } finally {
    t.mock.restoreAll();
    await f.close();
  }
});

test("production snapshot admits exact clean detached baseline and main, refuses dirty, stale and mutable non-main", async () => {
  const f = await fixture();
  try {
    assert.equal(
      await f.git(["rev-parse", "--git-common-dir"], f.release),
      join(f.primary, ".git"),
    );
    const snapshot = await f.ports.snapshot();
    assert.equal(snapshot.base, f.base);
    assert.equal(snapshot.clean, true);
    assert.equal(snapshot.baselineOnly, true);
    const main = await createRepositoryRepairPorts({
      ...f.input,
      repositoryRoot: f.primary,
    }).snapshot();
    assert.equal(main.clean, true);
    assert.equal(main.baselineOnly, false);
    await writeFile(join(f.release, "synthetic"), "Dirty release.\n");
    assert.equal((await f.ports.snapshot()).clean, false);
    await f.git(["restore", "synthetic"], f.release);
    await writeFile(join(f.release, "unexpected"), "Untracked release file.\n");
    assert.equal((await f.ports.snapshot()).clean, false);
    await rm(join(f.release, "unexpected"));
    await f.git(["switch", "-c", "codex/synthetic"], f.release);
    assert.equal((await f.ports.snapshot()).clean, false);
    await f.git(["switch", "--detach"], f.release);
    await writeFile(join(f.primary, "synthetic"), "New upstream.\n");
    const next = await f.commit();
    await f.git(["push", "origin", "main"]);
    const stale = await f.ports.snapshot();
    assert.equal(stale.base, next);
    assert.equal(stale.clean, false);
    assert.equal(await f.git(["rev-parse", "HEAD"], f.release), f.base);
    assert.equal(await f.git(["branch", "--show-current"]), "main");
    assert.equal(await f.git(["status", "--porcelain"]), "");
  } finally {
    await f.close();
  }
});

test("a fresh repair follows protected main only in the configured dedicated checkout", async () => {
  const f = await fixture();
  try {
    const managed = join(f.root, "managed");
    await f.git([
      "clone",
      "--branch",
      "main",
      join(f.root, "remote.git"),
      managed,
    ]);
    await writeFile(join(f.primary, "synthetic"), "New protected main.\n");
    await writeFile(join(f.primary, "settings"), "New protected file.\n");
    const latest = await f.commit();
    await f.git(["push", "origin", "main"]);
    const input = { ...f.input, repositoryRoot: managed };
    const forbidden = async () =>
      assert.fail("This attempt must never use a worker or GitHub mutation.");
    const ports = {
      ...createRepositoryRepairPorts(input),
      async checks(candidate: { root: string; base: string }) {
        assert.equal(candidate.base, latest);
        assert.notEqual(candidate.root, managed);
        assert.equal(
          await f.git(["rev-parse", "HEAD"], candidate.root),
          latest,
        );
        assert.equal(
          await readFile(join(candidate.root, "synthetic"), "utf8"),
          "New protected main.\n",
        );
        return { passed: true, digest: "synthetic-check", actions: [] };
      },
      issue: forbidden,
      implement: forbidden,
    };
    const configured = { ...input, ports, fastForwardDedicatedCheckout: true };
    const revision = () => f.git(["rev-parse", "HEAD"], managed);

    const checkOnly = await runRepositoryRepair({
      ...configured,
      checkOnly: true,
    });
    assert.equal(checkOnly.code, "primary-checkout-not-clean");
    assert.equal(await revision(), f.base);
    assert.equal(
      (await runRepositoryRepair({ ...input, ports })).code,
      "primary-checkout-not-clean",
    );
    assert.equal(await revision(), f.base);

    await writeFile(join(managed, "untracked"), "Preserve this.\n");
    assert.equal(
      (await runRepositoryRepair(configured)).code,
      "primary-checkout-not-clean",
    );
    assert.equal(await revision(), f.base);
    assert.equal(
      await readFile(join(managed, "untracked"), "utf8"),
      "Preserve this.\n",
    );
    await rm(join(managed, "untracked"));

    await writeFile(join(managed, ".git/info/exclude"), "\n/settings\n", {
      flag: "a",
    });
    await writeFile(join(managed, "settings"), "Ignored local bytes.\n");
    assert.equal(await f.git(["status", "--porcelain"], managed), "");
    assert.equal(
      (await runRepositoryRepair(configured)).code,
      "repository-preflight-unavailable",
    );
    assert.equal(await revision(), f.base);
    assert.equal(
      await readFile(join(managed, "settings"), "utf8"),
      "Ignored local bytes.\n",
    );
    await rm(join(managed, "settings"));

    await f.git(["switch", "--detach"], managed);
    assert.equal(
      (await runRepositoryRepair(configured)).code,
      "primary-checkout-not-clean",
    );
    assert.equal(await revision(), f.base);
    await f.git(["switch", "-c", "other"], managed);
    assert.equal(
      (await runRepositoryRepair(configured)).code,
      "primary-checkout-not-clean",
    );
    assert.equal(await revision(), f.base);
    await f.git(["switch", "main"], managed);

    const hooks = join(f.root, "hooks");
    await mkdir(hooks);
    const hookOutput = join(hooks, "ran");
    await writeFile(
      join(hooks, "post-merge"),
      '#!/bin/sh\n: > "$(dirname "$0")/ran"\n',
      { mode: 0o700 },
    );
    await f.git(["config", "core.hooksPath", hooks], managed);
    await f.git(["config", "branch.main.mergeOptions", "--squash"], managed);
    const advanced = await runRepositoryRepair(configured);
    assert.equal(advanced.outcome, "healthy", JSON.stringify(advanced));
    assert.equal(await revision(), latest);
    assert.equal(await f.git(["branch", "--show-current"], managed), "main");
    assert.equal(await f.git(["status", "--porcelain"], managed), "");
    assert.equal(
      await readFile(join(managed, "settings"), "utf8"),
      "New protected file.\n",
    );
    assert.equal(
      await readFile(join(managed, "synthetic"), "utf8"),
      "New protected main.\n",
    );
    assert.ok(advanced.evidence);
    assert.deepEqual(
      JSON.parse(
        await readFile(
          join(advanced.evidence, "checkout-fast-forward.json"),
          "utf8",
        ),
      ),
      { from: f.base, to: latest },
    );
    assert.equal(await f.git(["rev-parse", "HEAD"], f.release), f.base);
    await assert.rejects(readFile(hookOutput), { code: "ENOENT" });

    await writeFile(join(managed, "synthetic"), "Dedicated local commit.\n");
    const local = await f.commit(managed);
    assert.equal(
      (await runRepositoryRepair(configured)).code,
      "primary-checkout-not-clean",
    );
    assert.equal(await revision(), local);
    await writeFile(
      join(f.primary, "synthetic"),
      "Different protected commit.\n",
    );
    const upstream = await f.commit();
    await f.git(["push", "origin", "main"]);
    assert.equal(
      (await runRepositoryRepair(configured)).code,
      "primary-checkout-not-clean",
    );
    assert.equal(await f.git(["rev-parse", "origin/main"], managed), upstream);
    assert.equal(await revision(), local);
    assert.equal(
      await readFile(join(managed, "synthetic"), "utf8"),
      "Dedicated local commit.\n",
    );
  } finally {
    await f.close();
  }
});

test("detached baseline uses an isolated real candidate, leaves both original worktrees unchanged and stops unhealthy repair before publication", async () => {
  for (const passed of [true, false]) {
    const f = await fixture();
    try {
      const ports = {
        ...f.ports,
        checks: async (candidate: { root: string; base: string }) => {
          assert.notEqual(candidate.root, f.release);
          assert.equal(
            await f.git(["rev-parse", "HEAD"], candidate.root),
            f.base,
          );
          assert.match(
            await f.git(["branch", "--show-current"], candidate.root),
            /^codex\/daily-repair-/u,
          );
          assert.equal(
            await readFile(join(candidate.root, "synthetic"), "utf8"),
            "Synthetic baseline.\n",
          );
          return { passed, digest: "synthetic-check", actions: [] };
        },
        issue: async () => {
          assert.fail("Detached baseline must not publish an issue");
        },
        implement: async () => {
          assert.fail("Detached baseline must not dispatch repair");
        },
        publish: async () => {
          assert.fail("Detached baseline must not publish repair");
        },
        merge: async () => {
          assert.fail("Detached baseline must not merge repair");
        },
      };
      const report = await runRepositoryRepair({ ...f.input, ports });
      assert.equal(report.outcome, passed ? "healthy" : "blocked");
      assert.equal(
        report.code,
        passed
          ? undefined
          : "detached-release-requires-mutable-repair-checkout",
      );
      if (passed) assert.equal(report.candidateCleanup, "released");
      for (const cwd of [f.primary, f.release]) {
        assert.equal(await f.git(["rev-parse", "HEAD"], cwd), f.base);
        assert.equal(await f.git(["status", "--porcelain"], cwd), "");
      }
      assert.equal(await f.git(["branch", "--show-current"], f.release), "");
      assert.equal(await f.git(["branch", "--show-current"]), "main");
    } finally {
      await f.close();
    }
  }
});

test("detached baseline refuses a previous mutable publication resume and preserves its state", async () => {
  const f = await fixture();
  try {
    const directory = join(f.input.privateStateRoot, "repository-repair");
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const statePath = join(directory, "state.json");
    const state = JSON.stringify({
      stage: "awaiting-checks",
      fingerprint: "failure",
      issue: 1,
      pullRequest: 2,
      head: "head",
      candidate: { root: "unused" },
      evidence: "unused",
    });
    await writeFile(statePath, state, { mode: 0o600 });
    const report = await runRepositoryRepair({
      ...f.input,
      fastForwardDedicatedCheckout: true,
      ports: {
        ...f.ports,
        snapshot: async (options) => {
          assert.equal(options, undefined);
          return await f.ports.snapshot();
        },
        pullRequest: async () => {
          assert.fail("Detached release must not resume publication");
        },
      },
    });
    assert.equal(
      report.code,
      "detached-release-requires-mutable-repair-checkout",
    );
    assert.equal(await readFile(statePath, "utf8"), state);
    const unavailable = await runRepositoryRepair({
      ...f.input,
      ports: {
        ...f.ports,
        snapshot: async () => {
          throw new Error("Synthetic remote unavailable");
        },
        pullRequest: async () => {
          assert.fail("Unavailable resume observation must not publish");
        },
      },
    });
    assert.equal(unavailable.code, "repository-resume-preflight-unavailable");
    assert.equal(unavailable.pullRequest, 2);
    assert.equal(await readFile(statePath, "utf8"), state);
  } finally {
    await f.close();
  }
});

test("repository repair admission formal source bindings match compiled maintenance sources", async () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const coverage: { sourceHashes: Record<string, string> } = JSON.parse(
    await readFile(
      join(root, ".agents/skills/repository-repair-admission/coverage.json"),
      "utf8",
    ),
  );
  for (const [file, expected] of Object.entries(coverage.sourceHashes)) {
    assert.equal(
      createHash("sha256")
        .update(await readFile(join(root, file)))
        .digest("hex"),
      expected,
      file,
    );
  }
});
