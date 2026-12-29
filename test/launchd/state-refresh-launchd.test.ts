import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { planLaunchdJob } from "../../src/launchd/index.js";
import { runStateRefreshLaunchdJob } from "../../src/routine/run-state-refresh.js";
import { describeStateRefreshLaunchdJob } from "../../src/routine/state-refresh-launchd.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "academic-os-state-refresh-"));
  roots.push(root);
  const stateRoot = join(root, "state");
  const driveMount = join(root, "drive");
  await mkdir(stateRoot);
  await mkdir(driveMount);
  const cliPath = join(root, "cli.mjs");
  const notificationPath = join(root, "notify.mjs");
  const configPath = join(root, "config.json");
  const calls = join(root, "calls.jsonl");
  const notices = join(root, "notices.jsonl");
  const outcomes = join(root, "outcomes.json");
  await writeFile(configPath, JSON.stringify({ stateRoot, driveMount }));
  await writeFile(outcomes, JSON.stringify({ calendar: 0, tasks: 0 }));
  await writeFile(
    cliPath,
    `import { appendFileSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(calls)}, JSON.stringify(args) + '\\n');
process.exitCode = JSON.parse(readFileSync(${JSON.stringify(outcomes)}, 'utf8'))[args[0]];
`,
  );
  await writeFile(
    notificationPath,
    `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(notices)}, JSON.stringify(process.argv.slice(2)) + '\\n');
`,
  );
  await chmod(notificationPath, 0o755);
  return {
    root,
    stateRoot,
    cliPath,
    notificationPath,
    configPath,
    calls,
    notices,
    outcomes,
    nodePath: process.execPath,
  };
}

async function lines(path: string): Promise<string[]> {
  try {
    return (await readFile(path, "utf8")).trim().split("\n");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

describe("periodic private state refresh", () => {
  it("drains local registration after both refreshes without masking failures or repeating alerts", async () => {
    const f = { ...(await fixture()), registerLectures: true };
    const run = async (imports: number, tasks = 0) => {
      await writeFile(
        f.outcomes,
        JSON.stringify({ calendar: 0, tasks, imports }),
      );
      assert.equal(await runStateRefreshLaunchdJob(f), tasks ? 2 : 0);
      return JSON.parse(
        await readFile(join(f.stateRoot, "state-refresh/status.json"), "utf8"),
      );
    };
    const first = await run(0);
    assert.equal(first.registration.exitCode, 0);
    for (const code of [2, 2]) {
      const result = await run(code);
      assert.equal(
        result.registration.lastSuccess,
        first.registration.lastSuccess,
      );
      assert.equal(result.services.tasks.exitCode, 0);
    }
    assert.equal((await lines(f.notices)).length, 1);
    assert.equal((await run(0, 1)).registration.exitCode, 0);
    const notices = await lines(f.notices);
    assert.equal(notices.length, 2);
    assert.match(notices[1] ?? "", /registration recovered/u);
    const calls = (await lines(f.calls)).map((s) => JSON.parse(s).slice(0, 2));
    assert.deepEqual(
      calls,
      Array.from({ length: 4 }, () => [
        ["calendar", "refresh"],
        ["tasks", "refresh"],
        ["imports", "register"],
      ]).flat(),
    );
  });
  it("runs both pull commands, saves freshness, and stays quiet on healthy repeated runs", async () => {
    const input = await fixture();
    assert.equal(await runStateRefreshLaunchdJob(input), 0);
    assert.equal(await runStateRefreshLaunchdJob(input), 0);
    const calls = (await lines(input.calls)).map((s) => JSON.parse(s));
    assert.deepEqual(
      calls,
      ["calendar", "tasks", "calendar", "tasks"].map((service) => [
        service,
        "refresh",
        "--config",
        input.configPath,
        "--json",
      ]),
    );
    assert.deepEqual(await lines(input.notices), []);
    const status = JSON.parse(
      await readFile(
        join(input.stateRoot, "state-refresh/status.json"),
        "utf8",
      ),
    );
    for (const service of ["calendar", "tasks"]) {
      assert.equal(status.services[service].exitCode, 0);
      assert.ok(
        Number.isFinite(Date.parse(status.services[service].lastAttempt)),
      );
      assert.equal(
        status.services[service].lastSuccess,
        status.services[service].lastAttempt,
      );
    }
  });

  it("distinguishes a verified live lock from a recycled PID or unverifiable lock", async () => {
    const input = await fixture();
    const directory = join(input.stateRoot, "state-refresh");
    await mkdir(directory);
    const lockPath = join(directory, "run.lock");
    const owner = spawnSync(
      "/bin/ps",
      ["-p", String(process.pid), "-o", "lstart="],
      {
        encoding: "utf8",
        env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
      },
    );
    assert.equal(owner.status, 0, owner.stderr);
    const lock = { pid: process.pid, processStartedAt: owner.stdout.trim() };
    const live = JSON.stringify(lock);
    await writeFile(lockPath, live);

    assert.equal(await runStateRefreshLaunchdJob(input), 75);
    assert.equal(await readFile(lockPath, "utf8"), live);

    for (const [contents, reason] of [
      [
        JSON.stringify({ ...lock, processStartedAt: "older process" }),
        /different process/u,
      ],
      [String(process.pid), /process identity is missing/u],
      ["", /owner could not be read/u],
    ] as const) {
      await writeFile(lockPath, contents);
      await assert.rejects(runStateRefreshLaunchdJob(input), reason);
      assert.equal(await readFile(lockPath, "utf8"), contents);
    }

    assert.deepEqual(await lines(input.calls), []);
    assert.deepEqual(await lines(input.notices), []);
  });

  it("isolates failures and notifies only failure/recovery transitions", async () => {
    const input = await fixture();
    await writeFile(input.outcomes, JSON.stringify({ calendar: 2, tasks: 0 }));
    assert.equal(await runStateRefreshLaunchdJob(input), 2);
    assert.equal(await runStateRefreshLaunchdJob(input), 2);
    assert.equal((await lines(input.notices)).length, 1);
    assert.equal((await lines(input.calls)).length, 4);
    let status = JSON.parse(
      await readFile(
        join(input.stateRoot, "state-refresh/status.json"),
        "utf8",
      ),
    );
    assert.equal(status.services.calendar.lastSuccess, null);
    const lastSuccess = status.services.tasks.lastSuccess;
    await writeFile(input.outcomes, JSON.stringify({ calendar: 0, tasks: 2 }));
    assert.equal(await runStateRefreshLaunchdJob(input), 2);
    const notices = await lines(input.notices);
    assert.equal(notices.length, 2);
    const transition = notices[1];
    assert.ok(transition);
    assert.match(transition, /calendar refresh recovered/u);
    assert.match(transition, /tasks refresh failed/u);
    status = JSON.parse(
      await readFile(
        join(input.stateRoot, "state-refresh/status.json"),
        "utf8",
      ),
    );
    assert.equal(status.services.tasks.lastSuccess, lastSuccess);
  });

  it("uses the actual runner entry point with private config", async () => {
    const input = await fixture();
    const runner = fileURLToPath(
      new URL(
        "../../src/routine/state-refresh-launchd-runner.js",
        import.meta.url,
      ),
    );
    const result = spawnSync(
      process.execPath,
      [runner, input.cliPath, input.configPath, input.notificationPath],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal((await lines(input.calls)).length, 2);
  });

  it("reports interrupted lock evidence through the actual runner without executing pulls", async () => {
    const input = await fixture();
    const directory = join(input.stateRoot, "state-refresh");
    await mkdir(directory);
    const lockPath = join(directory, "run.lock");
    await writeFile(lockPath, String(process.pid));
    const runner = fileURLToPath(
      new URL(
        "../../src/routine/state-refresh-launchd-runner.js",
        import.meta.url,
      ),
    );
    const result = spawnSync(
      process.execPath,
      [runner, input.cliPath, input.configPath, input.notificationPath],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 1);
    assert.match(
      result.stderr,
      /lock is interrupted: process identity is missing/u,
    );
    assert.equal(await readFile(lockPath, "utf8"), String(process.pid));
    assert.deepEqual(await lines(input.calls), []);
    const notices = await lines(input.notices);
    assert.equal(notices.length, 1);
    assert.match(
      notices[0] ?? "",
      /lock is interrupted: process identity is missing/u,
    );
    assert.ok(!notices[0]?.includes(input.root));
  });

  it("renders a 30-minute interval and rejects invalid interval values", () => {
    const description = describeStateRefreshLaunchdJob({
      nodePath: "/bin/node",
      runnerModulePath: "/app/runner.js",
      cliPath: "/app/cli.js",
      configPath: "/private/config.json",
      notificationPath: "/usr/bin/osascript",
    });
    const input = {
      description,
      homeDirectory: "/home/test",
      hostTimeZone: "UTC",
      uid: 501,
    };
    const plan = planLaunchdJob(input);
    assert.match(
      plan.plist,
      /<key>StartInterval<\/key>\n<integer>1800<\/integer>/u,
    );
    assert.equal(plan.runAtLoad, false);
    for (const seconds of [0, -1, 1.5, Number.NaN])
      assert.throws(
        () =>
          planLaunchdJob({
            ...input,
            description: {
              ...description,
              schedule: { kind: "interval", seconds },
            },
          }),
        /positive integer interval/u,
      );
  });

  it("previews installer wiring without changing the scheduler", {
    skip: process.platform !== "darwin",
  }, async () => {
    const input = await fixture();
    const installer = fileURLToPath(
      new URL(
        "../../../scripts/install-state-refresh-launchd.mjs",
        import.meta.url,
      ),
    );
    const result = spawnSync(
      process.execPath,
      [installer, "--config", input.configPath, "--dry-run"],
      { encoding: "utf8", env: { ...process.env, HOME: input.root } },
    );
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.startInterval, 1800);
    assert.match(
      report.programArguments[1],
      /routine\/state-refresh-launchd-runner.js$/u,
    );
    assert.equal(report.programArguments[3], input.configPath);
  });
});
