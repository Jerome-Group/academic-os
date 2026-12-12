import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { it } from "node:test";
import { z } from "zod";

import {
  type Capability,
  capabilityIndex,
} from "../../src/capabilities/catalog.js";
import {
  FULL_CHECK_PROFILE_TIMEOUT_MS,
  verificationWorkflows,
  workflowTestFiles,
} from "../../src/capabilities/checks.js";

it("assigns every compiled suite once and includes every catalogued test", async () => {
  const selections = await Promise.all(
    verificationWorkflows.map((workflow) =>
      workflowTestFiles(process.cwd(), workflow),
    ),
  );
  const selected = selections.flat();
  const suites = (await readdir("dist/test", { recursive: true }))
    .filter((file) => file.endsWith(".test.js"))
    .map((file) => resolve("dist/test", file));
  assert.deepEqual(
    selected.sort(),
    suites.sort(),
    "Assign each suite to exactly one capability workflow",
  );
  const index = capabilityIndex() as { actions: Capability[] };
  for (const action of index.actions)
    for (const file of action.tests)
      assert.ok(
        selected.includes(resolve("dist", file.replace(/\.ts$/u, ".js"))),
        `${action.id}: ${file}`,
      );
});

it("maps every executable workflow to a feature journey", async () => {
  const map = z
    .object({
      features: z.record(
        z.string(),
        z.object({ workflows: z.array(z.string()), entryPoint: z.string() }),
      ),
    })
    .parse(
      JSON.parse(
        await readFile(".agents/skills/verify/feature-map.json", "utf8"),
      ),
    );
  const mapped = new Set(
    Object.values(map.features).flatMap(({ workflows }) => workflows),
  );
  assert.deepEqual(mapped, new Set(verificationWorkflows));
  const ids = new Set(
    capabilityIndex()
      .actions.filter(({ surface }) => surface === "cli")
      .map(({ id }) => id),
  );
  for (const { entryPoint, workflows } of Object.values(map.features)) {
    const action = entryPoint
      .split(" --")[0]
      ?.replace(/^bin\/academic-os /u, "");
    assert.ok(
      action && ids.has(action),
      `Use a registered CLI action in the feature map: ${entryPoint}`,
    );
    const workflow = / --workflow (\S+)/u.exec(entryPoint)?.[1];
    if (workflow)
      assert.ok(
        workflows.includes(workflow),
        `Map the workflow used by ${entryPoint}`,
      );
  }
});

it("exercises the printed cheatsheet interface in the teaching workflow", async () => {
  const selected = await workflowTestFiles(process.cwd(), "teaching");
  for (const file of [
    "cheatsheet/semantic-emphasis",
    "seed-templates/cheatsheet-navigation",
    "seed-templates/cheatsheet-semantic-rendering",
  ]) {
    assert.ok(selected.includes(resolve(`dist/test/${file}.test.js`)), file);
  }
});

it("reports every Discovery stage within the shared budget", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "academic-discovery-proof-"));
  const installation = join(fixture, "installation");
  const visits = join(fixture, "visits.jsonl");
  const timers = join(fixture, "timers.jsonl");
  const suites = [
    { directory: "migration", file: "record.test.js", stage: "core" },
    { directory: "cli", file: "argument-safety.test.js", stage: "core" },
    {
      directory: "controls-publication/fixtures",
      file: "publication.test.js",
      stage: "controls-publication",
    },
  ];
  try {
    await cp("dist/src", join(installation, "dist/src"), { recursive: true });
    await writeFile(join(installation, "package.json"), '{"type":"module"}\n');
    await symlink(
      join(process.cwd(), "node_modules"),
      join(installation, "node_modules"),
      "junction",
    );
    for (const directory of [
      "capabilities",
      "controls",
      "commands",
      "privacy",
      "support",
      "config",
      "naming",
    ])
      await mkdir(join(installation, "dist/test", directory), {
        recursive: true,
      });
    for (const { directory, file, stage } of suites) {
      const folder = join(installation, "dist/test", directory);
      await mkdir(folder, { recursive: true });
      const selectedTest = `test(${JSON.stringify(file)}, () => {
  appendFileSync(${JSON.stringify(visits)}, JSON.stringify({pid: process.pid, file: ${JSON.stringify(file)}}) + "\\n");
  assert.notEqual(process.env.AOS_TEST_DISCOVERY_FAILURE, ${JSON.stringify(stage)}, "private-discovery-stage-marker");
});`;
      const publicationSuite = `describe("publication fixture", () => {
  ${selectedTest}
  test("expected TODO failure", { todo: true }, () => {
    throw new Error("expected TODO control");
  });
  after(() => {
    assert.notEqual(process.env.AOS_TEST_DISCOVERY_FAILURE, "publication-hook", "private-discovery-hook-marker");
  });
});`;
      await writeFile(
        join(folder, file),
        `import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { after, describe, test } from "node:test";
${stage === "controls-publication" ? publicationSuite : selectedTest}
`,
      );
    }
    await writeFile(
      join(installation, "dist/test/cli/unselected.test.js"),
      'throw new Error("unselected Discovery CLI test");\n',
    );
    const probe = join(fixture, "budget-clock.mjs");
    await writeFile(
      probe,
      `import { appendFileSync } from "node:fs";
const schedule = globalThis.setTimeout;
const cancel = globalThis.clearTimeout;
let clock = 0;
let samples = 0;
let firstStageTimer;
Object.defineProperty(performance, "now", { value: () =>
  process.env.AOS_TEST_DISCOVERY_FAILURE === "before-core" && samples++ > 0 ? 1_500_000 : clock
});
globalThis.setTimeout = (callback, delay, ...args) => {
  const timer = schedule(callback, delay, ...args);
  if (delay >= 100_000) {
    appendFileSync(${JSON.stringify(timers)}, JSON.stringify(delay) + "\\n");
    firstStageTimer ??= timer;
  }
  return timer;
};
globalThis.clearTimeout = (timer) => {
  if (firstStageTimer && timer === firstStageTimer)
    clock = Number(process.env.AOS_TEST_DISCOVERY_CORE_DURATION);
  cancel(timer);
};
`,
    );
    const marker = "private-discovery-stage-marker";
    const budgetMarker =
      "Stage not started because the Discovery budget expired.";
    const actions = [
      "synthetic workflow discovery core",
      "synthetic workflow discovery controls-publication",
    ];
    const resultSchema = z.object({
      outcome: z.string(),
      checks: z.array(
        z.object({
          action: z.string(),
          outcome: z.string(),
          exitCode: z.number().nullable(),
          durationMs: z.number(),
          outputBytes: z.number(),
          outputSha256: z.string(),
        }),
      ),
    });
    const visitSchema = z.object({ file: z.string(), pid: z.number() });
    const attempts = [
      { name: "expired-on-entry", failingStage: "before-core" },
      { name: "core-failure", failingStage: "core" },
      { name: "publication-failure", failingStage: "controls-publication" },
      { name: "publication-hook-failure", failingStage: "publication-hook" },
      { name: "restored" },
      { name: "remaining", elapsed: 1_380_000 },
      { name: "exhausted", elapsed: 1_500_000 },
    ];
    for (const { name, failingStage = "", elapsed = 0 } of attempts) {
      const expired = failingStage === "before-core";
      const exhausted = expired || elapsed === 1_500_000;
      const coreFails = failingStage === "core";
      const hookFails = failingStage === "publication-hook";
      const publicationFails =
        failingStage === "controls-publication" || hookFails;
      const failed = coreFails || publicationFails || exhausted;
      await writeFile(visits, "");
      await writeFile(timers, "");
      const environment: NodeJS.ProcessEnv = {
        ...process.env,
        AOS_TEST_DISCOVERY_FAILURE: failingStage,
        AOS_TEST_DISCOVERY_CORE_DURATION: String(elapsed),
      };
      delete environment.NODE_TEST_CONTEXT;
      const log = join(fixture, `${name}.json`);
      const result = spawnSync(
        process.execPath,
        [
          "--import",
          probe,
          join(installation, "dist/src/cli.js"),
          "capabilities",
          "verify",
          "--workflow",
          "discovery",
          "--json",
          "--log",
          log,
        ],
        { cwd: installation, env: environment, encoding: "utf8" },
      );
      assert.equal(result.status, failed ? 1 : 0, result.stderr);
      const report = resultSchema.parse(JSON.parse(result.stdout));
      assert.equal(report.outcome, failed ? "failed" : "passed");
      assert.deepEqual(
        report.checks.map(({ action, outcome }) => ({ action, outcome })),
        [
          {
            action: actions[0],
            outcome: expired ? "timed-out" : coreFails ? "failed" : "passed",
          },
          {
            action: actions[1],
            outcome: exhausted
              ? "timed-out"
              : publicationFails
                ? "failed"
                : "passed",
          },
        ],
      );
      assert.deepEqual(
        (await readFile(timers, "utf8"))
          .trim()
          .split("\n")
          .filter(Boolean)
          .map(Number),
        expired
          ? []
          : exhausted
            ? [1_500_000]
            : [1_500_000, 1_500_000 - elapsed],
      );
      if (exhausted)
        assert.deepEqual(report.checks[1], {
          action: actions[1],
          outcome: "timed-out",
          exitCode: null,
          durationMs: 0,
          outputBytes: 0,
          outputSha256: createHash("sha256").digest("hex"),
        });
      assert.ok(!result.stdout.includes(marker));
      assert.ok(!result.stdout.includes(budgetMarker));
      const diagnostics = await readFile(log, "utf8");
      assert.equal(
        diagnostics.includes(marker),
        failingStage === "core" || failingStage === "controls-publication",
      );
      const hookMarker = "private-discovery-hook-marker";
      assert.ok(!result.stdout.includes(hookMarker));
      assert.equal(diagnostics.includes(hookMarker), hookFails);
      if (hookFails) assert.equal(report.checks[1]?.exitCode, 1);
      assert.equal(diagnostics.includes(budgetMarker), exhausted);
      const run = (await readFile(visits, "utf8"))
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => visitSchema.parse(JSON.parse(line)));
      assert.deepEqual(
        run.map(({ file }) => file).sort(),
        suites
          .filter(({ stage }) => !expired && (!exhausted || stage === "core"))
          .map(({ file }) => file)
          .sort(),
      );
      for (const { pid } of run)
        assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

it("reports a failing selected CLI journey and a clean retry through the public command", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "academic-workflow-proof-"));
  const installation = join(fixture, "installation");
  try {
    await cp("dist/src", join(installation, "dist/src"), { recursive: true });
    await cp("dist/test/support", join(installation, "dist/test/support"), {
      recursive: true,
    });
    await writeFile(join(installation, "package.json"), '{"type":"module"}\n');
    await symlink(
      join(process.cwd(), "node_modules"),
      join(installation, "node_modules"),
      "junction",
    );
    for (const area of ["calendar", "tasks", "operations", "launchd", "cli"])
      await mkdir(join(installation, "dist/test", area), { recursive: true });
    await writeFile(
      join(installation, "dist/test/calendar/domain.test.js"),
      'import { test } from "node:test"; test("domain", () => {});\n',
    );
    const journey = join(
      installation,
      "dist/test/cli/calendar-refresh-cli.test.js",
    );
    const original = await readFile(
      "dist/test/cli/calendar-refresh-cli.test.js",
      "utf8",
    );
    const assertion = 'assert.equal(report.outcome, "refreshed");';
    assert.ok(original.includes(assertion));
    await writeFile(
      journey,
      original.replace(
        assertion,
        'assert.equal(report.outcome, "private-workflow-sentinel");',
      ),
    );
    const environment = { ...process.env };
    delete environment.NODE_TEST_CONTEXT;
    const run = (log: string) =>
      spawnSync(
        process.execPath,
        [
          join(installation, "dist/src/cli.js"),
          "capabilities",
          "verify",
          "--workflow",
          "services",
          "--json",
          "--log",
          join(fixture, log),
        ],
        {
          cwd: installation,
          env: environment,
          encoding: "utf8",
        },
      );
    const failed = run("failed.json");
    assert.equal(failed.status, 1, failed.stdout + failed.stderr);
    assert.equal(JSON.parse(failed.stdout).outcome, "failed");
    assert.ok(!failed.stdout.includes("private-workflow-sentinel"));
    assert.match(
      await readFile(join(fixture, "failed.json"), "utf8"),
      /private-workflow-sentinel/u,
    );
    await writeFile(journey, original);
    const retry = run("retry.json");
    assert.equal(retry.status, 0, retry.stdout + retry.stderr);
    assert.equal(JSON.parse(retry.stdout).outcome, "passed");
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

it("keeps the full compiled rule check out of standalone Coverage", async () => {
  const index = spawnSync(
    process.execPath,
    ["dist/src/cli.js", "capabilities", "index", "--json"],
    { encoding: "utf8" },
  );
  assert.equal(index.status, 0, index.stderr);
  const { profiles } = z
    .object({
      profiles: z.object({
        coverage: z.array(z.string()),
        full: z.array(z.string()),
      }),
    })
    .parse(JSON.parse(index.stdout));
  assert.deepEqual(profiles.coverage, ["rule-evidence:check"]);
  assert.ok(profiles.full.includes("rule-coverage:check"));
  assert.ok(
    !profiles.full.includes("build"),
    "Full already builds for rule coverage",
  );
  const manifest = z
    .object({ scripts: z.object({ "rule-coverage:check": z.string() }) })
    .parse(JSON.parse(await readFile("package.json", "utf8")));
  assert.match(manifest.scripts["rule-coverage:check"], /^npm run build && /u);
});

it("gives every Full stage its own deadline after a rule coverage timeout", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "academic-full-profile-"));
  const installation = join(fixture, "installation");
  const scripts = [
    "controls:check",
    "config:check",
    "format:check",
    "lint",
    "cheatsheet-runtime:check",
    "learn-runtime:check",
    "rule-coverage:check",
    "templates:check",
    "seed-ownership:check",
  ];
  const timers = join(fixture, "timers.jsonl");
  const ruleIndex = scripts.indexOf("rule-coverage:check");
  const expectedTimeouts = [...scripts, "synthetic"].map((script) =>
    script === "rule-coverage:check" || script === "seed-ownership:check"
      ? 2_700_000
      : 480_000,
  );
  try {
    await cp("dist/src", join(installation, "dist/src"), { recursive: true });
    await symlink(
      join(process.cwd(), "node_modules"),
      join(installation, "node_modules"),
      "junction",
    );
    await writeFile(
      join(installation, "package.json"),
      JSON.stringify({
        type: "module",
        scripts: Object.fromEntries(
          scripts.map((script) => [script, "node stage.mjs"]),
        ),
      }),
    );
    const commands = join(installation, "fixture-bin");
    await mkdir(commands);
    await writeFile(
      join(commands, "npm"),
      '#!/bin/sh\ntest "$1" = run || exit 2\nexport npm_lifecycle_event="$2"\nexec node stage.mjs\n',
      { mode: 0o700 },
    );
    await writeFile(
      join(installation, "stage.mjs"),
      `if (process.env.AOS_TEST_FULL_RULE_TIMEOUT && process.env.npm_lifecycle_event === "rule-coverage:check")
  setTimeout(() => {}, 60_000);
`,
    );
    await mkdir(join(installation, "scripts"));
    await writeFile(
      join(installation, "scripts/synthetic-cheatsheet-journey.mjs"),
      "process.exit(0);\n",
    );
    const timerProbe = join(installation, "timer-probe.mjs");
    await writeFile(
      timerProbe,
      `import { appendFileSync } from "node:fs";
const schedule = globalThis.setTimeout;
const cancel = globalThis.clearTimeout;
let stage = 0, elapsed = 0, ruleTimer;
Object.defineProperty(performance, "now", { value: () => elapsed });
globalThis.setTimeout = (callback, delay, ...args) => {
  if (delay < 100_000) return schedule(callback, delay, ...args);
  appendFileSync(${JSON.stringify(timers)}, String(delay) + "\\n");
  if (stage++ !== ${ruleIndex}) return schedule(callback, delay, ...args);
  ruleTimer = schedule(callback, process.env.AOS_TEST_FULL_RULE_TIMEOUT ? 1_200 : delay, ...args);
  return ruleTimer;
};
globalThis.clearTimeout = (timer) => {
  if (timer === ruleTimer) elapsed = 2_700_000;
  cancel(timer);
};
`,
    );
    assert.equal(
      FULL_CHECK_PROFILE_TIMEOUT_MS,
      expectedTimeouts.reduce((total, delay) => total + delay, 0),
    );
    for (const ruleTimesOut of [true, false]) {
      await writeFile(timers, "");
      const log = join(fixture, ruleTimesOut ? "timeout.json" : "retry.json");
      const environment: NodeJS.ProcessEnv = {
        ...process.env,
        PATH: [commands, dirname(process.execPath), process.env.PATH].join(
          delimiter,
        ),
        AOS_TEST_FULL_RULE_TIMEOUT: ruleTimesOut ? "1" : "",
      };
      delete environment.NODE_TEST_CONTEXT;
      const result = spawnSync(
        process.execPath,
        [
          "--import",
          timerProbe,
          join(installation, "dist/src/cli.js"),
          "capabilities",
          "check",
          "--profile",
          "full",
          "--json",
          "--log",
          log,
        ],
        {
          cwd: installation,
          env: environment,
          encoding: "utf8",
          timeout: 60_000,
        },
      );
      assert.equal(
        result.status,
        ruleTimesOut ? 1 : 0,
        result.stdout + result.stderr,
      );
      const report = JSON.parse(result.stdout);
      assert.equal(report.outcome, ruleTimesOut ? "failed" : "passed");
      const retained = JSON.parse(await readFile(log, "utf8"), (key, value) =>
        key === "privateDiagnostics" ? undefined : value,
      );
      assert.deepEqual(retained, report);
      assert.deepEqual(
        report.checks.map(
          ({ action, outcome }: { action: string; outcome: string }) => [
            action,
            outcome,
          ],
        ),
        [
          ...scripts.map((script) => [
            `npm run ${script}`,
            ruleTimesOut && script === "rule-coverage:check"
              ? "timed-out"
              : "passed",
          ]),
          ["synthetic cheatsheet journey", "passed"],
        ],
      );
      assert.deepEqual(
        (await readFile(timers, "utf8")).trim().split("\n").map(Number),
        expectedTimeouts,
      );
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

for (const { profile, script, timeoutMs } of [
  { profile: "coverage", script: "rule-evidence:check", timeoutMs: 900_000 },
  { profile: "formal", script: "seed-ownership:check", timeoutMs: 2_700_000 },
  {
    profile: "publication-formal",
    script: "control-publication:check",
    timeoutMs: 3_600_000,
  },
])
  it(`propagates ${profile} profile failure and a restored retry through the public command`, async () => {
    const fixture = await mkdtemp(join(tmpdir(), "academic-formal-profile-"));
    const installation = join(fixture, "installation");
    try {
      await cp("dist/src", join(installation, "dist/src"), { recursive: true });
      await symlink(
        join(process.cwd(), "node_modules"),
        join(installation, "node_modules"),
        "junction",
      );
      await writeFile(
        join(installation, "package.json"),
        JSON.stringify({
          type: "module",
          scripts: { [script]: "node formal-sentinel.mjs" },
        }),
      );
      const sentinel = join(installation, "formal-sentinel.mjs");
      const timerProbe = join(installation, "timer-probe.mjs");
      await writeFile(
        timerProbe,
        `import { writeFileSync } from "node:fs";
const schedule = globalThis.setTimeout;
globalThis.setTimeout = (callback, delay, ...args) => {
  if (delay >= 800_000) writeFileSync("profile-timeout", String(delay));
  return schedule(callback, delay, ...args);
};
`,
      );
      const environment = { ...process.env };
      delete environment.NODE_TEST_CONTEXT;
      const run = (log: string) =>
        spawnSync(
          process.execPath,
          [
            "--import",
            timerProbe,
            join(installation, "dist/src/cli.js"),
            "capabilities",
            "check",
            "--profile",
            profile,
            "--json",
            "--log",
            join(fixture, log),
          ],
          { cwd: installation, env: environment, encoding: "utf8" },
        );
      await writeFile(
        sentinel,
        'console.error("private-formal-marker"); process.exit(7);\n',
      );
      const failed = run("failed.json");
      assert.equal(failed.status, 1, failed.stdout + failed.stderr);
      const report = JSON.parse(failed.stdout);
      assert.equal(report.outcome, "failed");
      assert.equal(report.profile, profile);
      assert.equal(report.checks.length, 1);
      assert.equal(report.checks[0].action, `npm run ${script}`);
      assert.equal(report.checks[0].exitCode, 7);
      assert.ok(!failed.stdout.includes("private-formal-marker"));
      assert.match(
        await readFile(join(fixture, "failed.json"), "utf8"),
        /private-formal-marker/u,
      );
      await writeFile(sentinel, "process.exit(0);\n");
      const retry = run("retry.json");
      assert.equal(retry.status, 0, retry.stdout + retry.stderr);
      assert.equal(JSON.parse(retry.stdout).outcome, "passed");
      const observedTimeout = Number(
        await readFile(join(installation, "profile-timeout"), "utf8"),
      );
      assert.ok(
        observedTimeout > timeoutMs - 5_000 && observedTimeout <= timeoutMs,
        `${profile} scheduled ${observedTimeout} ms, expected up to ${timeoutMs} ms`,
      );
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  });
