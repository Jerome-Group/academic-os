import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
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
