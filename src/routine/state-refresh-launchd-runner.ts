import { spawnSync } from "node:child_process";
import { mkdir, open, unlink } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "../checksum.js";
import { loadLocalConfig, resolveStateRoot } from "../config/index.js";
import {
  InterruptedRefreshLock,
  runStateRefreshLaunchdJob,
} from "./run-state-refresh.js";

async function runFromCommandLine(): Promise<void> {
  const [cliPath, configPath, notificationPath = "/usr/bin/osascript"] =
    process.argv.slice(2);
  if (cliPath === undefined || configPath === undefined) {
    process.stderr.write(
      "Usage: state-refresh-launchd-runner <cli-path> <config-path> [notification-path]\n",
    );
    process.exitCode = 64;
    return;
  }
  let stateRoot: string | undefined;
  try {
    const config = await loadLocalConfig(configPath);
    stateRoot = await resolveStateRoot(config);
    process.exitCode = await runStateRefreshLaunchdJob({
      registerLectures:
        "activeSemester" in config && !!config.ntulearn?.lectureSourcesPath,
      nodePath: process.execPath,
      cliPath,
      configPath,
      notificationPath,
      stateRoot,
    });
    if (process.exitCode !== 75)
      await notifyRunnerTransition(stateRoot, configPath, notificationPath);
  } catch (error) {
    const failure =
      error instanceof InterruptedRefreshLock
        ? error.message
        : "State refresh could not read or save private state. Inspect the configuration and status.";
    process.stderr.write(`${failure}\n`);
    if (stateRoot !== undefined)
      await notifyRunnerTransition(
        stateRoot,
        configPath,
        notificationPath,
        failure,
      );
    process.exitCode = 1;
  }
}

async function notifyRunnerTransition(
  stateRoot: string,
  configPath: string,
  notificationPath: string,
  failure?: string,
): Promise<void> {
  const directory = join(stateRoot, "state-refresh-launcher");
  const marker = join(directory, `${sha256(configPath)}.failed`);
  try {
    if (failure) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const file = await open(marker, "wx", 0o600);
      await file.close();
    } else await unlink(marker);
  } catch {
    return;
  }
  const message = failure ?? "State refresh runner recovered.";
  spawnSync(
    notificationPath,
    [
      "-e",
      `display notification ${JSON.stringify(message)} with title "academic-os"`,
    ],
    { stdio: "ignore", timeout: 10_000, killSignal: "SIGKILL" },
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await runFromCommandLine();
