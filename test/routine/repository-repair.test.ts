import assert from "node:assert/strict";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { digestProcessDiagnostics } from "../../src/capabilities/checks.js";
import {
  eligibleRepositoryRepairPaths,
  readRepositoryRepairStatus,
  repositoryMergeReady,
  runRepositoryRepair,
} from "../../src/routine/repository-repair.js";
import {
  createRepositoryRepairPorts,
  renderRepositoryRepairIssue,
  renderRepositoryRepairPullRequest,
  repositoryDiagnosticSignature,
  repositorySandboxArguments,
  runRepositoryProcess,
} from "../../src/routine/repository-repair-adapters.js";
import { repositoryFixtureRoot } from "../../src/routine/repository-repair-process.js";
import {
  repositoryModelIsolationArguments,
  runRepositoryRepairSession,
} from "../../src/routine/repository-repair-session.js";
import type {
  RepositoryCandidate,
  RepositoryRepairPorts,
} from "../../src/routine/repository-repair-types.js";
import { conformanceReady } from "../support/repository-repair-hosted-state.js";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "repo-repair-test-"));
  const repositoryRoot = join(root, "repo"),
    privateStateRoot = join(root, "private");
  await mkdir(repositoryRoot);
  const fixtureRootPath = join(root, "fixture-temp");
  await mkdir(fixtureRootPath, { mode: 0o700 });
  const fixtureRoot = await realpath(fixtureRootPath);
  const calls: string[] = [];
  let checks = 0;
  const state = conformanceReady("candidate", "base");
  const ports: RepositoryRepairPorts = {
    snapshot: async () => ({
      base: "base",
      clean: true,
      baselineOnly: false,
      toolsDigest: "tools",
    }),
    createCandidate: async (input) => ({
      root: input.directory,
      base: input.base,
      branch: input.branch,
    }),
    checks: async () => {
      calls.push("check");
      checks++;
      return {
        passed: checks > 1,
        digest: "failure",
        actions: [
          {
            action: "check",
            exitCode: checks > 1 ? 0 : 1,
            outputSha256: "stable",
          },
        ],
      };
    },
    issue: async () => {
      calls.push("issue");
      return 1;
    },
    implement: async () => {
      calls.push("implement");
    },
    changes: async () => ({
      paths: ["src/example.ts", "test/example.test.ts"],
      unsafeEntries: false,
      regression: true,
    }),
    commit: async () => "candidate",
    review: async (_c, head, evidence) => {
      calls.push("review");
      return { head, reviewer: evidence, approved: true, findings: [] };
    },
    publish: async () => {
      calls.push("publish");
      return 2;
    },
    pullRequest: async () => state,
    landingProof: async () => "passed",
    merge: async () => {
      calls.push("merge");
      return "a".repeat(40);
    },
    merged: async () => true,
    conclude: async () => {
      calls.push("conclude");
    },
    rollout: async () => ({ postmergeVerified: true, rolledOut: true }),
  };
  return {
    root,
    fixtureRoot,
    calls,
    state,
    ports,
    input: {
      repositoryRoot,
      privateStateRoot,
      codexPath: "fixture",
      ghPath: "fixture",
      ports,
    },
    close: async () => rm(root, { recursive: true, force: true }),
  };
}

test("green checks use no model/GitHub and release own lock for next day", async () => {
  const f = await fixture();
  try {
    f.ports.checks = async () => ({ passed: true, digest: "ok", actions: [] });
    for (let n = 0; n < 2; n++)
      assert.equal((await runRepositoryRepair(f.input)).outcome, "healthy");
    assert.deepEqual(f.calls, []);
  } finally {
    await f.close();
  }
});
test("check-only failure never dispatches model or public mutation", async () => {
  const f = await fixture();
  try {
    const r = await runRepositoryRepair({ ...f.input, checkOnly: true });
    assert.equal(r.code, "checks-failed");
    assert.deepEqual(f.calls, ["check"]);
  } finally {
    await f.close();
  }
});
test("interrupted baseline stays private and a completed retry can repair", async () => {
  const f = await fixture();
  try {
    const completedChecks = f.ports.checks;
    const statePath = join(
      f.input.privateStateRoot,
      "repository-repair",
      "state.json",
    );
    let scheduledState: string | undefined;
    for (const [stage, checkOnly] of [
      ["bootstrap", false],
      ["check", false],
      ["check", true],
    ] as const) {
      const interrupted = {
        action: stage,
        exitCode: null,
        outputSha256: "stable",
      };
      const baseline = {
        passed: false,
        ...(stage === "check" ? { diagnosticsComplete: !checkOnly } : {}),
        digest: "interrupted",
        actions:
          stage === "bootstrap"
            ? [interrupted]
            : [
                { action: "bootstrap", exitCode: 0, outputSha256: "built" },
                interrupted,
              ],
      };
      f.ports.checks = async () => baseline;
      const report = await runRepositoryRepair({ ...f.input, checkOnly });
      assert.equal(report.outcome, "blocked");
      assert.equal(report.code, "checks-interrupted");
      assert.match(report.fingerprint ?? "", /^[a-f0-9]{64}$/u);
      assert.deepEqual(f.calls, []);
      assert.ok(report.evidence);
      const receipt = JSON.parse(
        await readFile(join(report.evidence, "blocked.json"), "utf8"),
      );
      assert.equal(receipt.fingerprint, report.fingerprint);
      assert.deepEqual(receipt.baseline, baseline);
      const state = await readFile(statePath, "utf8");
      if (checkOnly) assert.equal(state, scheduledState);
      else scheduledState = state;
    }
    f.ports.checks = completedChecks;
    const retry = await runRepositoryRepair(f.input);
    assert.equal(retry.outcome, "merged");
    assert.deepEqual(f.calls.slice(0, 4), [
      "check",
      "issue",
      "implement",
      "check",
    ]);
  } finally {
    await f.close();
  }
});
test("an interrupted Full child blocks repair despite a complete failure report and outer exit 1", async () => {
  const f = await fixture();
  try {
    const codexPath = join(f.root, "sandbox.cjs");
    const adapter = createRepositoryRepairPorts({ ...f.input, codexPath });
    f.ports.checks = (candidate, evidence) =>
      adapter.checks(
        {
          ...candidate,
          root: f.input.repositoryRoot,
          fixtureRoot: f.fixtureRoot,
        },
        evidence,
      );
    for (const [outcome, exitCode] of [
      ["timed-out", null],
      ["timed-out", 1],
      ["unavailable", -2],
      ["failed", null],
    ] as const) {
      const privateDiagnostics = {
        stdout: "",
        stderr: "stopped",
        truncated: false,
      };
      const check = {
        action: "npm run lint",
        outcome,
        exitCode,
        privateDiagnosticsSha256: digestProcessDiagnostics(privateDiagnostics),
      };
      const status = {
        schemaVersion: 1,
        profile: "full",
        outcome: "failed",
        checks: [check],
      };
      const retained = {
        ...status,
        checks: [{ ...check, privateDiagnostics }],
      };
      const capsule = `${JSON.stringify(retained, null, 2)}\n`;
      await writeFile(
        codexPath,
        `#!${process.execPath}
if (process.argv.includes("--log")) {
  require("node:fs").writeFileSync(process.argv.at(-2),${JSON.stringify(capsule)}, {mode:0o600, flag:"wx"});
  console.log(${JSON.stringify(JSON.stringify(status))});
  process.exitCode=1;
}
`,
        { mode: 0o700 },
      );
      const report = await runRepositoryRepair(f.input);
      assert.deepEqual(f.calls, []);
      assert.equal(report.code, "checks-interrupted");
      assert.ok(report.evidence);
      const receipt = JSON.parse(
        await readFile(join(report.evidence, "blocked.json"), "utf8"),
      );
      assert.equal(receipt.baseline.actions[1].exitCode, 1);
      assert.equal(receipt.baseline.diagnosticsComplete, true);
      assert.equal(receipt.fingerprint, report.fingerprint);
      assert.deepEqual(
        JSON.parse(
          await readFile(
            join(report.evidence, "baseline/full-check-diagnostics.json"),
            "utf8",
          ),
        ),
        retained,
      );
    }
  } finally {
    await f.close();
  }
});

test("repair requires two independent head-bound reviews before protected merge", async () => {
  const f = await fixture();
  try {
    const r = await runRepositoryRepair(f.input);
    assert.equal(r.outcome, "merged");
    assert.equal(r.mergeCommit, "a".repeat(40));
    const status = await readRepositoryRepairStatus(f.input.privateStateRoot);
    assert.equal(status.report?.outcome, "merged");
    assert.equal(status.report?.rolloutVerification, "passed");
    assert.deepEqual(f.calls, [
      "check",
      "issue",
      "implement",
      "check",
      "review",
      "review",
      "publish",
      "merge",
      "conclude",
    ]);
  } finally {
    await f.close();
  }
});
test("merged fact survives postmerge rollout refusal", async () => {
  const f = await fixture();
  try {
    f.ports.rollout = async () => ({
      postmergeVerified: true,
      rolledOut: false,
    });
    const r = await runRepositoryRepair(f.input);
    assert.equal(r.outcome, "blocked");
    assert.equal(r.mergeCommit, "a".repeat(40));
    assert.equal(r.rolloutVerification, "blocked");
    assert.equal(r.postmergeVerification, "passed");
    const status = await readRepositoryRepairStatus(f.input.privateStateRoot);
    assert.equal(status.report?.outcome, "blocked");
    assert.equal(status.report?.mergeCommit, "a".repeat(40));
  } finally {
    await f.close();
  }
});
test("out-of-scope patch cannot be committed or published", async () => {
  const f = await fixture();
  try {
    f.ports.changes = async () => ({
      paths: ["package.json"],
      unsafeEntries: false,
      regression: true,
    });
    assert.equal(
      (await runRepositoryRepair(f.input)).code,
      "ineligible-repair-scope",
    );
    assert.equal(f.calls.includes("review"), false);
  } finally {
    await f.close();
  }
});
test("repeated failed fingerprint uses zero models until evidence changes", async () => {
  const f = await fixture();
  try {
    f.ports.changes = async () => ({
      paths: ["package.json"],
      unsafeEntries: false,
      regression: true,
    });
    f.ports.checks = async () => ({
      passed: false,
      digest: "bad",
      actions: [{ action: "check", exitCode: 1, outputSha256: "stable" }],
    });
    await runRepositoryRepair(f.input);
    f.calls.length = 0;
    assert.equal((await runRepositoryRepair(f.input)).outcome, "unchanged");
    assert.deepEqual(f.calls, []);
  } finally {
    await f.close();
  }
});
test("pending exact-head checks resume without another implementer", async () => {
  const f = await fixture();
  try {
    f.state.ready = false;
    assert.equal(
      (await runRepositoryRepair(f.input)).code,
      "protected-merge-not-ready",
    );
    f.calls.length = 0;
    f.state.ready = true;
    assert.equal((await runRepositoryRepair(f.input)).outcome, "merged");
    assert.deepEqual(f.calls, ["merge", "conclude"]);
  } finally {
    await f.close();
  }
});
test("scheduled repair requires current local proof even with no hosted contexts", async () => {
  for (const outcome of [
    "failed",
    "native-review-required",
    "passed",
  ] as const) {
    const f = await fixture();
    try {
      assert.ok(f.state.protection);
      f.state.protection.requiredChecks = [];
      f.state.checks = [];
      f.ports.landingProof = async (candidate, head) => {
        assert.equal(candidate.base, "base");
        assert.equal(head, "candidate");
        f.calls.push("landing-proof");
        return outcome;
      };
      const result = await runRepositoryRepair(f.input);
      assert.equal(result.outcome, outcome === "passed" ? "merged" : "blocked");
      assert.equal(f.calls.includes("merge"), outcome === "passed");
      assert.equal(
        f.calls.indexOf("landing-proof") > f.calls.indexOf("publish"),
        true,
      );
      if (outcome !== "passed")
        assert.equal(
          result.code,
          outcome === "failed" ? "protected-local-proof-failed" : outcome,
        );
    } finally {
      await f.close();
    }
  }
});

test("scheduled repair refuses a hosted rule change during the local proof", async () => {
  const f = await fixture();
  try {
    assert.ok(f.state.protection);
    const observed = f.state.protection;
    f.ports.landingProof = async () => {
      f.state.protection = { ...observed, rulesSha256: "changed" };
      return "passed";
    };
    const result = await runRepositoryRepair(f.input);
    assert.equal(result.code, "protected-merge-not-ready");
    assert.equal(f.calls.includes("merge"), false);
  } finally {
    await f.close();
  }
});

test("unavailable protection retains the exact published checkpoint for a read-only retry", async () => {
  const f = await fixture();
  try {
    const available = f.ports.pullRequest;
    f.ports.pullRequest = async () => undefined;
    const result = await runRepositoryRepair(f.input);
    assert.equal(result.code, "protected-merge-not-ready");
    assert.equal(f.calls.includes("merge"), false);
    const before = await readRepositoryRepairStatus(f.input.privateStateRoot);
    assert.equal(before.stage, "awaiting-checks");
    assert.equal(before.report?.head, "candidate");
    assert.equal(before.report?.pullRequest, 2);

    f.calls.length = 0;
    f.ports.pullRequest = available;
    assert.equal((await runRepositoryRepair(f.input)).outcome, "merged");
    assert.deepEqual(f.calls, ["merge", "conclude"]);
  } finally {
    await f.close();
  }
});
test("unknown publish outcome holds lock and next run cannot duplicate publication", async () => {
  const f = await fixture();
  try {
    f.ports.publish = async () => {
      f.calls.push("publish");
      throw Error("unknown");
    };
    assert.equal(
      (await runRepositoryRepair(f.input)).code,
      "repair-stage-failed-reconciliation-required",
    );
    assert.equal((await runRepositoryRepair(f.input)).outcome, "busy");
    assert.equal(f.calls.filter((x) => x === "publish").length, 1);
    const status = await readRepositoryRepairStatus(f.input.privateStateRoot);
    assert.equal((status as { outcome: string }).outcome, "observed");
    assert.match(
      await readFile(
        join(f.input.privateStateRoot, "repository-repair", "run.lock"),
        "utf8",
      ),
      /pid/,
    );
  } finally {
    await f.close();
  }
});
test("head/base/pending/unknown/thread failures refuse protected merge", () => {
  const good = conformanceReady("head", "base");
  const { protection } = good;
  assert.ok(protection);
  const added = {
    ...good,
    protection: {
      ...protection,
      requiredChecks: [
        ...protection.requiredChecks,
        { name: "second check", integrationId: null },
      ],
    },
  };
  const [first] = good.checks;
  assert.ok(first);
  const both = {
    ...added,
    checks: [first, { ...first, name: "second check" }],
  };
  assert.equal(repositoryMergeReady(good, "head", "base"), true);
  assert.equal(repositoryMergeReady(both, "head", "base"), true);
  assert.equal(
    repositoryMergeReady(
      { ...good, protection: { ...protection, requiredChecks: [] } },
      "head",
      "base",
    ),
    true,
  );
  for (const bad of [
    { ...good, head: "other" },
    { ...good, base: "moved" },
    { ...good, ready: false },
    { ...good, unresolvedThreads: 1 },
    { ...good, protection: null },
    { ...good, protection: { ...protection, base: "moved" } },
    { ...good, checks: [] },
    { ...good, checks: [{ ...first, head: "other" }] },
    { ...good, checks: [{ ...first, state: "INCOMPLETE" as const }] },
    {
      ...good,
      checks: [
        first,
        { ...first, kind: "status" as const, state: "INCOMPLETE" as const },
      ],
    },
    added,
  ])
    assert.equal(repositoryMergeReady(bad, "head", "base"), false);
});
test("scope restrictions and exact sandbox argv preserve critical boundaries", () => {
  assert.equal(
    eligibleRepositoryRepairPaths(["src/example.ts", "test/a.test.ts"]),
    true,
  );
  for (const path of [
    "src/security.ts",
    "src/google-user-requester.ts",
    "src/routine/repository-full-check-diagnostics.ts",
    "src/routine/repository-repair-permissions.ts",
    "docs/module-folder-contract.md",
    "skills/a.ts",
    "src/../package.json",
    ".github/workflows/a.ts",
  ])
    assert.equal(eligibleRepositoryRepairPaths([path]), false);
  const args = repositorySandboxArguments("/fixture", ["node", "fixture.js"]);
  const profileName = args[2];
  assert.ok(profileName);
  assert.match(profileName, /^academic-os-repository-write-[0-9a-f-]{36}$/u);
  assert.notEqual(
    repositorySandboxArguments("/fixture", ["node", "fixture.js"])[2],
    profileName,
  );
  assert.deepEqual(args.slice(0, 6), [
    "sandbox",
    "-P",
    profileName,
    "--include-managed-config",
    "-C",
    "/fixture",
  ]);
  assert.ok(
    args.includes(
      `permissions.${profileName}={ extends = ":workspace", filesystem = { ":tmpdir" = "read", ":slash_tmp" = "read" }, network = { enabled = false } }`,
    ),
  );
  assert.equal(
    args.some((argument) => argument.startsWith("sandbox_")),
    false,
  );
  assert.equal(args.includes("--allow-unix-socket"), false);
  const fixtureArgs = repositorySandboxArguments(
    "/fixture",
    ["node", "fixture.js"],
    "/owned-fixture-temp",
  );
  assert.equal(
    fixtureArgs[fixtureArgs.indexOf("--allow-unix-socket") + 1],
    "/owned-fixture-temp",
  );
  assert.ok(
    fixtureArgs.includes(
      `permissions.${fixtureArgs[2]}={ extends = ":workspace", filesystem = { ":tmpdir" = "read", ":slash_tmp" = "read", "/owned-fixture-temp" = "write" }, network = { enabled = false } }`,
    ),
  );
  assert.equal(
    args.includes("--dangerously-bypass-approvals-and-sandbox"),
    false,
  );
});

test("production process runner rebases all temp roots and removes inherited synthetic secret", async () => {
  const f = await fixture();
  const secret = "ACADEMIC_OS_SYNTHETIC_SECRET";
  const previousSecret = process.env[secret];
  const previousSqliteTemp = process.env.SQLITE_TMPDIR;
  process.env[secret] = "fixture-private";
  process.env.SQLITE_TMPDIR = f.root;
  try {
    for (const temporaryRoot of [undefined, f.fixtureRoot]) {
      const r = await runRepositoryProcess({
        executable: process.execPath,
        args: [
          "-e",
          "console.log(JSON.stringify({temp:[process.env.TMPDIR,process.env.TMP,process.env.TEMP,process.env.SQLITE_TMPDIR],secret:process.env.ACADEMIC_OS_SYNTHETIC_SECRET??null}))",
        ],
        cwd: f.input.repositoryRoot,
        ...(temporaryRoot === undefined ? {} : { temporaryRoot }),
      });
      const expected = temporaryRoot ?? f.input.repositoryRoot;
      const result = JSON.parse(r.output);
      assert.deepEqual(result.temp, [expected, expected, expected, expected]);
      assert.equal(result.secret, null);
      assert.equal(r.code, 0);
    }
    assert.equal(process.env.SQLITE_TMPDIR, f.root);
  } finally {
    if (previousSecret === undefined) delete process.env[secret];
    else process.env[secret] = previousSecret;
    if (previousSqliteTemp === undefined) delete process.env.SQLITE_TMPDIR;
    else process.env.SQLITE_TMPDIR = previousSqliteTemp;
    await f.close();
  }
});

test("private child/state symlinks refuse before any port", async () => {
  for (const target of ["directory", "state"]) {
    const f = await fixture();
    try {
      await mkdir(f.input.privateStateRoot, { mode: 0o700 });
      const dir = join(f.input.privateStateRoot, "repository-repair");
      if (target === "directory") await symlink(f.input.repositoryRoot, dir);
      else {
        await mkdir(dir, { mode: 0o700 });
        const file = join(f.root, "outside.json");
        await writeFile(file, "{}", { mode: 0o600 });
        await symlink(file, join(dir, "state.json"));
      }
      const r = await runRepositoryRepair(f.input);
      assert.equal(
        r.code,
        target === "directory"
          ? "unsafe-private-directory"
          : "unsafe-private-state",
      );
      assert.deepEqual(f.calls, []);
    } finally {
      await f.close();
    }
  }
});
test("shared private directory permissions refuse; known preflight refusal releases lock", async () => {
  const f = await fixture();
  try {
    const dir = join(f.input.privateStateRoot, "repository-repair");
    await mkdir(dir, { recursive: true, mode: 0o755 });
    await chmod(dir, 0o755);
    assert.equal(
      (await runRepositoryRepair(f.input)).code,
      "unsafe-private-directory",
    );
    await chmod(dir, 0o700);
    f.ports.snapshot = async () => ({
      base: "base",
      clean: false,
      baselineOnly: false,
      toolsDigest: "tools",
    });
    for (let n = 0; n < 2; n++)
      assert.equal(
        (await runRepositoryRepair(f.input)).code,
        "primary-checkout-not-clean",
      );
  } finally {
    await f.close();
  }
});
test("missing terminal receipt never establishes health", async () => {
  const f = await fixture();
  try {
    const dir = join(f.input.privateStateRoot, "repository-repair");
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(
      join(dir, "state.json"),
      JSON.stringify({
        id: "fake",
        stage: "healthy",
        evidence: join(dir, "missing"),
      }),
      { mode: 0o600 },
    );
    const status = await readRepositoryRepairStatus(f.input.privateStateRoot);
    assert.notEqual(status.report?.outcome, "healthy");
  } finally {
    await f.close();
  }
});

test("generated public issue/PR carry truthful acceptance and conformance linkage", () => {
  const body = renderRepositoryRepairIssue("a".repeat(64));
  assert.match(body, /## Acceptance criteria/);
  assert.equal((body.match(/- \[ \]/g) ?? []).length, 2);
  const delivered = renderRepositoryRepairIssue("a".repeat(64), true);
  assert.equal((delivered.match(/- \[x\]/g) ?? []).length, 2);
  const pr = renderRepositoryRepairPullRequest(123);
  assert.match(pr, /Closes #123/);
  assert.match(
    pr,
    /\*\*#123 — Scheduled repository verification repair: 2 of 2 criteria delivered, nothing beyond the brief\.\*\*/,
  );
  assert.match(
    pr,
    /Assisted-by: GPT-6\.1 Sol \(medium\)\nCo-authored-by: OpenAI Codex <noreply@openai\.com>\n$/,
  );
  assert.doesNotMatch(pr, /private-path|token|credential/i);
});
test("actual diagnostic normalization retains distinct evidence while discarding timing/run noise", () => {
  assert.equal(
    repositoryDiagnosticSignature(
      "failure abc durationMs:10, /tmp/candidate",
      "/tmp/candidate",
    ),
    repositoryDiagnosticSignature(
      "failure abc durationMs:30, /other/candidate",
      "/other/candidate",
    ),
  );
  assert.notEqual(
    repositoryDiagnosticSignature(`failure ${"a".repeat(64)}`, "/fixture"),
    repositoryDiagnosticSignature(`failure ${"b".repeat(64)}`, "/fixture"),
  );
});
test("critical normative/safety/check implementation and mirrored tests remain outside autonomous repair", () => {
  for (const path of [
    "src/privacy/check.ts",
    "src/contract/load.ts",
    "src/mounted/write.ts",
    "src/config/types.ts",
    "src/capabilities/checks.ts",
    "src/routine/repository-repair-protected-merge.ts",
    "test/routine/repository-repair-protected-merge.test.ts",
    "test/support/repository-repair-hosted-state.ts",
    "scripts/check-contract-rule-coverage.mjs",
    "test/contract/a.test.ts",
    "src/routine/codex-module-session.ts",
    "test/routine/write-journal.test.ts",
  ])
    assert.equal(eligibleRepositoryRepairPaths([path]), false, path);
});

test("model external tools disabled per-call before dispatch with fail-closed metadata verification", async () => {
  const features = async () =>
    Object.fromEntries(
      [
        "plugins",
        "apps",
        "remote_plugin",
        "hooks",
        "browser_use",
        "browser_use_external",
        "computer_use",
      ].map((x) => [x, false]),
    );
  let lists = 0;
  const args = await repositoryModelIsolationArguments(async (overrides) => {
    lists++;
    return [
      {
        name: "synthetic",
        enabled: !overrides.includes("mcp_servers.synthetic.enabled=false"),
      },
    ];
  }, features);
  assert.equal(lists, 2);
  assert.ok(args.includes("features.apps=false"));
  assert.ok(args.includes("features.hooks=false"));
  assert.ok(args.includes("mcp_servers.synthetic.enabled=false"));
  await assert.rejects(
    repositoryModelIsolationArguments(
      async () => [{ name: "unsupported:name", enabled: true }],
      features,
    ),
    /Unsupported MCP/,
  );
  await assert.rejects(
    repositoryModelIsolationArguments(
      async () => [{ name: "synthetic", enabled: true }],
      features,
    ),
    /MCP isolation/,
  );
  await assert.rejects(
    repositoryModelIsolationArguments(
      async () => [],
      async () => ({ apps: true }),
    ),
    /External capability/,
  );
});
test("truncated diagnostics refuse useful repair and retain bounded process evidence", async () => {
  const f = await fixture();
  try {
    f.ports.checks = async () => ({
      passed: false,
      diagnosticsComplete: false,
      digest: "truncated",
      actions: [
        {
          action: "check",
          exitCode: 1,
          outputSha256: "abc",
          outputTruncated: true,
        },
      ],
    });
    assert.equal(
      (await runRepositoryRepair(f.input)).code,
      "diagnostics-truncated",
    );
    assert.equal(f.calls.includes("implement"), false);
    const r = await runRepositoryProcess({
      executable: process.execPath,
      args: ["-e", "process.stdout.write('x'.repeat(2*1024*1024))"],
      cwd: f.input.repositoryRoot,
    });
    assert.equal(r.outputTruncated, true);
    assert.equal(r.outputBytes, 2 * 1024 * 1024);
    assert.ok(r.output.length <= 1024 * 1024);
  } finally {
    await f.close();
  }
});

test("production session verifies tool isolation before model and rejects truncated model evidence", async () => {
  const f = await fixture();
  try {
    const codex = join(f.root, "synthetic-codex.mjs"),
      evidence = join(f.root, "session");
    await writeFile(
      codex,
      `#!/usr/bin/env node\nimport fs from 'node:fs';const a=process.argv.slice(2);if(a.includes('features')){for(const n of ['plugins','apps','remote_plugin','hooks','browser_use','browser_use_external','computer_use'])console.log(n+' stable false');}else if(a.includes('mcp'))console.log('[]');else{fs.writeFileSync(a[a.indexOf('--output-last-message')+1],JSON.stringify({summary:'fixture'}));process.stdout.write('x'.repeat(2*1024*1024));}\n`,
      { mode: 0o700 },
    );
    await assert.rejects(
      runRepositoryRepairSession({
        codexPath: codex,
        candidate: {
          root: f.input.repositoryRoot,
          fixtureRoot: f.fixtureRoot,
          branch: "fixture",
          base: "base",
        },
        evidence,
        git: async () => "",
      }),
      /truncated/,
    );
  } finally {
    await f.close();
  }
});

test("failed check-only observation cannot suppress the first authorized repair", async () => {
  const f = await fixture();
  try {
    let observations = 0;
    f.ports.checks = async () => {
      observations++;
      return {
        passed: observations >= 3,
        digest: "failure",
        actions: [
          {
            action: "check",
            exitCode: observations >= 3 ? 0 : 1,
            outputSha256: "stable",
          },
        ],
      };
    };
    const observation = await runRepositoryRepair({
      ...f.input,
      checkOnly: true,
    });
    assert.equal(observation.code, "checks-failed");
    assert.ok(observation.evidence);
    await readFile(join(observation.evidence, "blocked.json"));
    await assert.rejects(
      readFile(
        join(f.input.privateStateRoot, "repository-repair", "state.json"),
      ),
      { code: "ENOENT" },
    );
    assert.equal(
      (await readRepositoryRepairStatus(f.input.privateStateRoot)).outcome,
      "unobserved",
    );
    assert.equal((await runRepositoryRepair(f.input)).outcome, "merged");
    assert.equal(f.calls.filter((c) => c === "implement").length, 1);
  } finally {
    await f.close();
  }
});
test("healthy check-only preserves pending PR checkpoint bytes and next normal run resumes without worker", async () => {
  const f = await fixture();
  try {
    f.state.ready = false;
    assert.equal(
      (await runRepositoryRepair(f.input)).code,
      "protected-merge-not-ready",
    );
    const checkpoint = join(
        f.input.privateStateRoot,
        "repository-repair",
        "state.json",
      ),
      before = await readFile(checkpoint);
    const released: RepositoryCandidate[] = [];
    f.ports.releaseCandidate = async (candidate) => {
      released.push(candidate);
      return true;
    };
    const observation = await runRepositoryRepair({
      ...f.input,
      checkOnly: true,
    });
    assert.equal(observation.outcome, "healthy");
    assert.ok(observation.evidence);
    assert.equal(released.length, 1);
    const previous = JSON.parse(before.toString()) as {
      candidate: RepositoryCandidate;
    };
    assert.notEqual(released[0]?.root, previous.candidate.root);
    assert.equal(released[0]?.root, join(observation.evidence, "checkout"));
    assert.ok(observation.evidence);
    await readFile(join(observation.evidence, "healthy.json"));
    assert.deepEqual(await readFile(checkpoint), before);
    const status = await readRepositoryRepairStatus(f.input.privateStateRoot);
    assert.equal(status.stage, "awaiting-checks");
    assert.equal(status.report?.outcome, "blocked");
    f.calls.length = 0;
    f.state.ready = true;
    assert.equal((await runRepositoryRepair(f.input)).outcome, "merged");
    assert.deepEqual(f.calls, ["merge", "conclude"]);
  } finally {
    await f.close();
  }
});

test("healthy diagnostic release is exact, nonfatal on refusal, and never used after model or failure", async () => {
  for (const released of [true, false, "throw"] as const) {
    const f = await fixture();
    try {
      f.ports.checks = async () => ({
        passed: true,
        digest: "green",
        actions: [{ action: "check", exitCode: 0, outputSha256: "green" }],
      });
      const candidates: RepositoryCandidate[] = [];
      f.ports.releaseCandidate = async (candidate) => {
        candidates.push(candidate);
        if (released === "throw") throw new Error("fixture");
        return released;
      };
      const report = await runRepositoryRepair(f.input);
      assert.equal(report.outcome, "healthy");
      assert.equal(
        report.candidateCleanup,
        released === true ? "released" : "retained",
      );
      assert.ok(report.evidence);
      assert.equal(candidates.length, 1);
      assert.equal(candidates[0]?.root, join(report.evidence, "checkout"));
      const receipt = JSON.parse(
        await readFile(join(report.evidence, "healthy.json"), "utf8"),
      );
      assert.equal(receipt.candidateCleanup, report.candidateCleanup);
      assert.equal(
        (await readRepositoryRepairStatus(f.input.privateStateRoot)).report
          ?.candidateCleanup,
        report.candidateCleanup,
      );
      assert.deepEqual(f.calls, []);
    } finally {
      await f.close();
    }
  }
  for (const checkOnly of [true, false]) {
    const f = await fixture();
    try {
      f.ports.releaseCandidate = async () => {
        throw new Error("Must never release failed or model-used checkout");
      };
      const report = await runRepositoryRepair({ ...f.input, checkOnly });
      assert.equal(report.outcome, checkOnly ? "blocked" : "merged");
      assert.equal(report.candidateCleanup, undefined);
    } finally {
      await f.close();
    }
  }
});

test("production release removes only owned unchanged diagnostics and refuses unexpected ignored content", async () => {
  const f = await fixture();
  try {
    const git = async (args: string[], cwd = f.input.repositoryRoot) => {
      const r = await runRepositoryProcess({
        executable: "/usr/bin/git",
        args,
        cwd,
      });
      assert.equal(r.code, 0);
      return r.output.trim();
    };
    await git(["init"]);
    await writeFile(
      join(f.input.repositoryRoot, ".gitignore"),
      "node_modules/\ndist/\n*.local\n",
    );
    await writeFile(
      join(f.input.repositoryRoot, "package.json"),
      JSON.stringify({ name: "synthetic-retirement", version: "1.0.0" }),
    );
    await writeFile(
      join(f.input.repositoryRoot, "package-lock.json"),
      JSON.stringify({
        name: "synthetic-retirement",
        version: "1.0.0",
        lockfileVersion: 3,
        packages: { "": { name: "synthetic-retirement", version: "1.0.0" } },
      }),
    );
    await git(["add", "."]);
    await git([
      "-c",
      "user.name=Synthetic",
      "-c",
      "user.email=synthetic@example.invalid",
      "commit",
      "-m",
      "Synthetic fixture",
    ]);
    const base = await git(["rev-parse", "HEAD"]);
    const ports = createRepositoryRepairPorts(f.input);
    for (const unexpected of [false, true]) {
      const candidate = await ports.createCandidate({
        base,
        directory: join(f.root, `checkout-${unexpected}`),
        branch: `codex/fixture-${unexpected}`,
      });
      assert.ok(candidate.fixtureRoot);
      await writeFile(
        join(candidate.fixtureRoot, "synthetic-preview.png"),
        "retained synthetic render",
      );
      await mkdir(join(candidate.root, "dist"));
      await writeFile(
        join(candidate.root, "dist", "synthetic.js"),
        "// generated fixture",
      );
      if (unexpected)
        await writeFile(
          join(candidate.root, "private.local"),
          "synthetic ignored data",
        );
      assert.equal(
        await ports.releaseCandidate?.({ ...candidate, branch: "unowned" }),
        false,
      );
      assert.equal(await ports.releaseCandidate?.(candidate), !unexpected);
      assert.equal(
        await readFile(
          join(candidate.fixtureRoot, "synthetic-preview.png"),
          "utf8",
        ),
        "retained synthetic render",
      );
      if (unexpected)
        assert.equal(
          await readFile(join(candidate.root, "private.local"), "utf8"),
          "synthetic ignored data",
        );
      else
        await assert.rejects(readFile(join(candidate.root, "package.json")), {
          code: "ENOENT",
        });
    }
  } finally {
    await f.close();
  }
});

test("production worker explicitly supplies packaged helpers, Node/npm search and workspace temps without credentials", async () => {
  const f = await fixture();
  try {
    const bundle = join(f.root, "bundle"),
      bin = join(bundle, "bin"),
      helpers = join(bundle, "helpers");
    await mkdir(bin, { recursive: true });
    await mkdir(helpers);
    const codex = join(bin, "codex"),
      capture = join(f.root, "capture.json");
    await writeFile(join(helpers, "rg"), "#!/bin/sh\nexit 0\n", {
      mode: 0o700,
    });
    await writeFile(
      join(bundle, "codex-package.json"),
      JSON.stringify({
        layoutVersion: 1,
        variant: "codex",
        entrypoint: "bin/codex",
        pathDir: "helpers",
      }),
    );
    await writeFile(
      codex,
      `#!/usr/bin/env node\nimport fs from 'node:fs';const a=process.argv.slice(2);if(a.includes('features')){for(const n of ['plugins','apps','remote_plugin','hooks','browser_use','browser_use_external','computer_use'])console.log(n+' stable false');}else if(a.includes('mcp'))console.log('[]');else{fs.writeFileSync(${JSON.stringify(capture)},JSON.stringify({args:a,temp:process.env.TMPDIR,credentialKeys:Object.keys(process.env).filter(k=>/TOKEN|SECRET|PASSWORD/.test(k))}));fs.writeFileSync(a[a.indexOf('--output-last-message')+1],JSON.stringify(a.some(v=>v.startsWith('default_permissions="academic-os-repository-read-'))?{approved:true,findings:[]}:{summary:'fixture'}));}\n`,
      { mode: 0o700 },
    );
    await runRepositoryRepairSession({
      codexPath: codex,
      candidate: {
        root: f.input.repositoryRoot,
        fixtureRoot: f.fixtureRoot,
        branch: "fixture",
        base: "base",
      },
      evidence: join(f.root, "session"),
      git: async () => "",
    });
    const captured = JSON.parse(await readFile(capture, "utf8")) as {
      args: string[];
      temp: string;
      credentialKeys: string[];
    };
    const configured = (name: string) => {
      const setting = captured.args.find((a) =>
        a.startsWith(`shell_environment_policy.set.${name}=`),
      );
      assert.ok(setting);
      return JSON.parse(setting.split("=").slice(1).join("=")) as string;
    };
    assert.ok(
      captured.args.includes('shell_environment_policy.inherit="none"'),
    );
    assert.equal(captured.args.includes("--allow-unix-socket"), false);
    const repairSelection = captured.args.find((value) =>
      /^default_permissions="academic-os-repository-write-[0-9a-f-]{36}"$/u.test(
        value,
      ),
    );
    assert.ok(repairSelection);
    const repairName = repairSelection.slice(
      'default_permissions="'.length,
      -1,
    );
    assert.ok(
      captured.args.includes(
        `permissions.${repairName}={ extends = ":workspace", filesystem = { ":tmpdir" = "read", ":slash_tmp" = "read", ${JSON.stringify(f.fixtureRoot)} = "write" }, network = { enabled = false } }`,
      ),
    );
    assert.ok(configured("PATH").split(":").includes(helpers));
    assert.ok(configured("PATH").split(":").includes(bin));
    assert.ok(
      configured("PATH")
        .split(":")
        .includes(process.execPath.slice(0, process.execPath.lastIndexOf("/"))),
    );
    for (const name of ["TMPDIR", "TMP", "TEMP"])
      assert.equal(configured(name), f.fixtureRoot);
    assert.equal(configured("NODE_DISABLE_COMPILE_CACHE"), "1");
    assert.equal(captured.temp, f.fixtureRoot);
    assert.deepEqual(captured.credentialKeys, []);
    await runRepositoryRepairSession({
      codexPath: codex,
      candidate: {
        root: f.input.repositoryRoot,
        fixtureRoot: f.fixtureRoot,
        branch: "fixture",
        base: "base",
      },
      evidence: join(f.root, "review"),
      reviewHead: "a".repeat(40),
      git: async (args) => (args.includes("HEAD") ? "a".repeat(40) : ""),
    });
    const reviewed = JSON.parse(await readFile(capture, "utf8")) as {
      args: string[];
    };
    const reviewSelection = reviewed.args.find((value) =>
      /^default_permissions="academic-os-repository-read-[0-9a-f-]{36}"$/u.test(
        value,
      ),
    );
    assert.ok(reviewSelection);
    const reviewName = reviewSelection.slice(
      'default_permissions="'.length,
      -1,
    );
    assert.notEqual(reviewName, repairName);
    assert.ok(
      reviewed.args.includes(
        `permissions.${reviewName}={ extends = ":read-only", filesystem = { ":tmpdir" = "read", ":slash_tmp" = "read" }, network = { enabled = false } }`,
      ),
    );
    for (const args of [captured.args, reviewed.args]) {
      assert.equal(args.includes("--sandbox"), false);
      assert.equal(
        args.some((value) => value.startsWith("sandbox_")),
        false,
      );
    }
  } finally {
    await f.close();
  }
});

test("fixture temporary roots refuse missing, checkout-contained, permissive and symlink roots", async () => {
  const f = await fixture();
  try {
    assert.equal(
      await repositoryFixtureRoot(f.input.repositoryRoot, f.fixtureRoot),
      f.fixtureRoot,
    );
    await assert.rejects(
      repositoryFixtureRoot(f.input.repositoryRoot, undefined),
      /unavailable/,
    );
    await assert.rejects(
      repositoryFixtureRoot(f.input.repositoryRoot, f.input.repositoryRoot),
      /Unsafe/,
    );
    const nested = join(f.input.repositoryRoot, "nested-temp");
    await mkdir(nested, { mode: 0o700 });
    await assert.rejects(
      repositoryFixtureRoot(f.input.repositoryRoot, nested),
      /Unsafe/,
    );
    await chmod(f.fixtureRoot, 0o755);
    await assert.rejects(
      repositoryFixtureRoot(f.input.repositoryRoot, f.fixtureRoot),
      /Unsafe/,
    );
    await chmod(f.fixtureRoot, 0o700);
    const link = join(f.root, "alias-temp");
    await symlink(f.fixtureRoot, link);
    await assert.rejects(
      repositoryFixtureRoot(f.input.repositoryRoot, link),
      /Unsafe/,
    );
  } finally {
    await f.close();
  }
});

test("failure signatures normalize owned fixture roots and first mkdtemp component without collapsing evidence", () => {
  const first = "/private/run-1/fixture-temp-a1B2c3",
    second = "/private/run-2/fixture-temp-Z9y8x7";
  const signature = (
    root: string,
    suffix: string,
    message = "unsafe-state-root",
  ) =>
    repositoryDiagnosticSignature(
      `OperationalError: ${message} at '${root}/academic-os-calendar-launchd-${suffix}/state/receipt.json'`,
      "/repository/checkout",
      root,
    );
  assert.equal(signature(first, "ABC123"), signature(second, "xyz789"));
  assert.notEqual(
    signature(first, "ABC123"),
    signature(second, "xyz789", "source-missing"),
  );
  assert.notEqual(
    repositoryDiagnosticSignature(
      `${first}/fixture-a1B2c3/nested/file-ABC123`,
      "/repository/checkout",
      first,
    ),
    repositoryDiagnosticSignature(
      `${second}/fixture-x9Y8z7/nested/file-XYZ789`,
      "/repository/checkout",
      second,
    ),
  );
  assert.notEqual(
    repositoryDiagnosticSignature(
      `${first}-external/fixture-ABC123`,
      "/repository/checkout",
      first,
    ),
    repositoryDiagnosticSignature(
      `${second}-external/fixture-xyz789`,
      "/repository/checkout",
      second,
    ),
  );
  assert.notEqual(
    repositoryDiagnosticSignature(
      "/external/fixture-ABC123",
      "/repository/checkout",
      first,
    ),
    repositoryDiagnosticSignature(
      "/external/fixture-xyz789",
      "/repository/checkout",
      second,
    ),
  );
});

test("controller-only Unix fixture flag is explicit and absent from ordinary worker subprocesses", async () => {
  const f = await fixture();
  try {
    for (const enabled of [false, true]) {
      const result = await runRepositoryProcess({
        executable: process.execPath,
        args: [
          "-e",
          "console.log(process.env.ACADEMIC_OS_REPOSITORY_FIXTURE_TRANSPORT ?? 'absent')",
        ],
        cwd: f.input.repositoryRoot,
        temporaryRoot: f.fixtureRoot,
        fixtureUnixTransport: enabled,
      });
      assert.equal(result.output.trim(), enabled ? "unix" : "absent");
    }
  } finally {
    await f.close();
  }
});

for (const kind of ["ordinary", "two-dot", "alias", "outside"] as const) {
  test(`repository repair checks canonical private containment for ${kind}`, async () => {
    const f = await fixture();
    try {
      const inside = join(
        f.input.repositoryRoot,
        kind === "ordinary" ? "private" : "..private",
      );
      const outside = join(f.root, "outside");
      await mkdir(inside);
      await mkdir(outside);
      const alias = join(f.root, "alias");
      await symlink(inside, alias);
      const privateStateRoot =
        kind === "outside" ? outside : kind === "alias" ? alias : inside;
      let checks = 0;
      f.ports.checks = async () => {
        checks++;
        return { passed: true, digest: "ok", actions: [] };
      };
      const report = await runRepositoryRepair({
        ...f.input,
        privateStateRoot,
      });
      if (kind === "outside") {
        assert.equal(report.outcome, "healthy");
        assert.equal(checks, 1);
      } else {
        assert.equal(report.outcome, "blocked");
        assert.equal(report.code, "private-state-in-repository");
        assert.equal(checks, 0);
        assert.deepEqual(await readdir(inside), []);
      }
      assert.deepEqual(f.calls, []);
    } finally {
      await f.close();
    }
  });
}
