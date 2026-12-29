import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { constants } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { replacePrivateCalendarJson } from "../calendar/private-calendar-json.js";
import { sha256 } from "../checksum.js";

const MORNING_TIMEOUT_MS = 60 * 60 * 1000;
const TERMINATION_WAIT_MS = 5_000;

type MorningResult = {
  exitCode: number;
  status: "completed" | "waiting" | "attention" | "failed" | "timed-out";
  failure?: string;
};

async function runMorningChild(
  nodePath: string,
  arguments_: string[],
  environment: NodeJS.ProcessEnv,
  timeoutMs: number,
): Promise<MorningResult> {
  return await new Promise((resolve) => {
    const child = spawn(nodePath, arguments_, {
      detached: true,
      env: environment,
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    let reported: "waiting" | "attention" | undefined;
    child.once("message", (message) => {
      if (message === "morning-waiting") reported = "waiting";
      if (message === "morning-attention") reported = "attention";
    });
    const signals = ["SIGTERM", "SIGINT", "SIGHUP"] as const;
    let interruption: MorningResult | undefined;
    let terminationTimer: NodeJS.Timeout | undefined;
    const finish = (result: MorningResult) => {
      clearTimeout(timer);
      clearTimeout(terminationTimer);
      for (const signal of signals) process.off(signal, onTerminate);
      resolve(result);
    };
    child.once("error", (error: NodeJS.ErrnoException) =>
      finish({
        exitCode: 1,
        status: "failed",
        failure: error.code ?? "spawn-error",
      }),
    );
    child.once("exit", (status, signal) =>
      finish(
        interruption ?? {
          exitCode: status ?? 1,
          status:
            status === 0
              ? "completed"
              : status === 2 && reported
                ? reported
                : "failed",
          ...(signal === null ? {} : { failure: signal }),
        },
      ),
    );
    const stop = (result: MorningResult) => {
      if (interruption !== undefined) return;
      interruption = result;
      try {
        // The group is created by detached spawn and contains only this run and its descendants.
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") {
          child.unref();
          finish({ ...result, failure: "group-termination-failed" });
          return;
        }
      }
      terminationTimer = setTimeout(() => {
        child.unref();
        finish({ ...result, failure: "leader-exit-unconfirmed" });
      }, TERMINATION_WAIT_MS);
    };
    const onTerminate = (signal: (typeof signals)[number]) =>
      stop({
        exitCode: 128 + constants.signals[signal],
        status: "failed",
        failure: signal,
      });
    const timer = setTimeout(
      () => stop({ exitCode: 124, status: "timed-out" }),
      timeoutMs,
    );
    for (const signal of signals) process.on(signal, onTerminate);
  });
}

// Launcher receipts cover failures before the routine can save its own detailed private report.
export async function runMorningRoutineLaunchdJob(input: {
  nodePath: string;
  cliPath: string;
  configPath: string;
  evidenceRoot: string;
  notificationPath?: string;
  timeoutMs?: number;
}): Promise<number> {
  const morningEnvironment: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: [dirname(input.nodePath), process.env.PATH]
      .filter(Boolean)
      .join(delimiter),
  };
  const morning = await runMorningChild(
    input.nodePath,
    [input.cliPath, "routine", "morning", "--config", input.configPath],
    morningEnvironment,
    input.timeoutMs ?? MORNING_TIMEOUT_MS,
  );
  const { exitCode } = morning;
  const directory = input.evidenceRoot;
  const statusPath = join(directory, `${sha256(input.configPath)}.json`);
  const notify = (message: string) =>
    spawnSync(
      input.notificationPath ?? "/usr/bin/osascript",
      [
        "-e",
        `display notification ${JSON.stringify(message)} with title "academic-os"`,
      ],
      { stdio: "ignore", timeout: 10_000, killSignal: "SIGKILL" },
    );
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    let before:
      | { exitCode: number; status?: string; lastCompletedAt: string | null }
      | undefined;
    try {
      const value = JSON.parse(await readFile(statusPath, "utf8"));
      before = value;
      if (
        value?.schemaVersion !== 1 ||
        !Number.isInteger(before?.exitCode) ||
        !(
          before?.lastCompletedAt === null ||
          (typeof before?.lastCompletedAt === "string" &&
            Number.isFinite(Date.parse(before.lastCompletedAt)))
        )
      )
        throw new Error("Invalid launcher receipt.");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const now = new Date().toISOString();
    await replacePrivateCalendarJson(statusPath, "morning-launcher", {
      schemaVersion: 1,
      lastAttempt: now,
      lastCompletedAt: exitCode === 0 ? now : (before?.lastCompletedAt ?? null),
      ...morning,
    });
    if (before?.status !== morning.status) {
      if (morning.status === "attention")
        notify("Morning checks found gaps. Review the private report.");
      if (morning.status === "timed-out")
        notify("Morning checks timed out. Review the private report.");
      if (morning.status === "failed")
        notify(
          "Morning checks failed. Check the launcher receipt and configuration.",
        );
      if (before && before.exitCode !== 0 && before.status !== "waiting") {
        if (morning.status === "completed") notify("Morning checks recovered.");
        if (morning.status === "waiting")
          notify(
            "Morning checks ran. Some course sites are still locked or empty.",
          );
      }
    }
  } catch {
    notify(
      "Morning routine launcher could not save private status; inspect local state permissions.",
    );
    return exitCode === 0 ? 1 : exitCode;
  }
  return exitCode;
}

async function runFromCommandLine(): Promise<void> {
  const [cliPath, configPath, notificationPath] = process.argv.slice(2);
  if (cliPath === undefined || configPath === undefined) {
    process.stderr.write(
      "Usage: morning-routine-launchd-runner <cli-path> <config-path> [notification-path]\n",
    );
    process.exitCode = 64;
    return;
  }
  let stateRoot: unknown;
  try {
    stateRoot = JSON.parse(await readFile(configPath, "utf8")).stateRoot;
  } catch {
    process.stderr.write(
      "Morning routine cannot read configured private state root.\n",
    );
    process.exitCode = 1;
    return;
  }
  if (typeof stateRoot !== "string" || !isAbsolute(stateRoot)) {
    process.stderr.write(
      "Morning routine requires an absolute private state root.\n",
    );
    process.exitCode = 1;
    return;
  }
  process.exitCode = await runMorningRoutineLaunchdJob({
    nodePath: process.execPath,
    cliPath,
    configPath,
    evidenceRoot: join(stateRoot, "morning-launcher"),
    ...(notificationPath === undefined ? {} : { notificationPath }),
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await runFromCommandLine();
