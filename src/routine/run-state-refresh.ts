import { spawnSync } from "node:child_process";
import { mkdir, open, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";

import { writeFileAtomically } from "../write-file-atomically.js";

const REFRESH_TIMEOUT_MS = 2 * 60 * 1000;
const services = ["calendar", "tasks"] as const;
type Service = (typeof services)[number];

interface RefreshState {
  lastAttempt: string;
  lastSuccess: string | null;
  exitCode: number;
}

interface RefreshLock {
  pid: number;
  processStartedAt: string;
}

interface RefreshStatus {
  schemaVersion: 1;
  services: Record<Service, RefreshState>;
  registration?: RefreshState;
}

export async function runStateRefreshLaunchdJob(input: {
  nodePath: string;
  cliPath: string;
  configPath: string;
  notificationPath: string;
  stateRoot: string;
  registerLectures?: boolean;
}): Promise<number> {
  const directory = join(input.stateRoot, "state-refresh");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const current: RefreshLock = {
    pid: process.pid,
    processStartedAt: processStart(process.pid),
  };
  const lockPath = join(directory, "run.lock");
  const lock = await open(lockPath, "wx", 0o600).catch((error: unknown) => {
    if (
      error instanceof Error &&
      (error as NodeJS.ErrnoException).code === "EEXIST"
    )
      return undefined;
    throw error;
  });
  if (lock === undefined) {
    let holder: Partial<RefreshLock> | null;
    try {
      holder = JSON.parse(await readFile(lockPath, "utf8"));
    } catch (error) {
      throw interruptedLock("owner could not be read", error);
    }
    if (
      typeof holder?.pid !== "number" ||
      !Number.isSafeInteger(holder.pid) ||
      holder.pid <= 0 ||
      typeof holder.processStartedAt !== "string" ||
      holder.processStartedAt.length === 0
    )
      throw interruptedLock("process identity is missing");
    let observedStart: string;
    try {
      observedStart = processStart(holder.pid);
    } catch (error) {
      throw interruptedLock("owner identity could not be confirmed", error);
    }
    if (observedStart !== holder.processStartedAt)
      throw interruptedLock("PID belongs to a different process");
    return 75;
  }
  try {
    await lock.writeFile(`${JSON.stringify(current)}\n`);
    const statusPath = join(directory, "status.json");
    const previous = await readStatus(statusPath);
    const states = {} as Record<Service, RefreshState>;
    const transitions: string[] = [];
    const attempt = (
      command: string,
      action: string,
      before?: RefreshState,
    ): RefreshState => {
      const result = spawnSync(
        input.nodePath,
        [
          input.cliPath,
          command,
          action,
          "--config",
          input.configPath,
          "--json",
        ],
        {
          stdio: "ignore",
          timeout: REFRESH_TIMEOUT_MS,
          killSignal: "SIGKILL",
        },
      );
      const exitCode =
        result.error === undefined && result.status !== null
          ? result.status
          : 1;
      const now = new Date().toISOString();
      return {
        lastAttempt: now,
        lastSuccess: exitCode === 0 ? now : (before?.lastSuccess ?? null),
        exitCode,
      };
    };
    for (const service of services) {
      const before = previous?.services[service];
      const state = attempt(service, "refresh", before);
      states[service] = state;
      const { exitCode } = state;
      if (exitCode !== 0 && (before === undefined || before.exitCode === 0))
        transitions.push(
          `${service} refresh failed; inspect private state-refresh status`,
        );
      if (exitCode === 0 && before !== undefined && before.exitCode !== 0)
        transitions.push(`${service} refresh recovered`);
    }
    const status: RefreshStatus = { schemaVersion: 1, services: states };
    if (input.registerLectures) {
      const before = previous?.registration;
      status.registration = attempt("imports", "register", before);
      const { exitCode } = status.registration;
      if (exitCode && !before?.exitCode)
        transitions.push(
          "Lecture registration needs attention. Check the local dashboard.",
        );
      if (!exitCode && before?.exitCode)
        transitions.push("Lecture registration recovered.");
    }
    await writeFileAtomically(
      statusPath,
      `${JSON.stringify(status, null, 2)}\n`,
    );
    if (transitions.length > 0) {
      spawnSync(
        input.notificationPath,
        [
          "-e",
          `display notification ${JSON.stringify(transitions.join("; "))} with title "academic-os"`,
        ],
        { stdio: "ignore", timeout: 10_000, killSignal: "SIGKILL" },
      );
    }
    return services.some((service) => states[service].exitCode !== 0) ? 2 : 0;
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

function processStart(pid: number): string {
  const result = spawnSync("/bin/ps", ["-p", String(pid), "-o", "lstart="], {
    encoding: "utf8",
    env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
    timeout: 2_000,
    killSignal: "SIGKILL",
  });
  if (result.error !== undefined) throw result.error;
  const start = result.stdout?.trim();
  if (result.status !== 0 || !start)
    throw new Error("Could not observe the process start time.");
  return start;
}

export class InterruptedRefreshLock extends Error {}

function interruptedLock(reason: string, cause?: unknown): Error {
  return new InterruptedRefreshLock(
    `State-refresh lock is interrupted: ${reason}. Inspect it before exact-lock removal.`,
    { cause },
  );
}

async function readStatus(path: string): Promise<RefreshStatus | undefined> {
  try {
    const value = JSON.parse(await readFile(path, "utf8")) as RefreshStatus;
    if (
      value.schemaVersion !== 1 ||
      services.some(
        (service) => !Number.isInteger(value.services?.[service]?.exitCode),
      )
    )
      throw new Error(
        "Invalid state-refresh status; inspect the private file before retrying.",
      );
    return value;
  } catch (error) {
    if (
      error instanceof Error &&
      (error as NodeJS.ErrnoException).code === "ENOENT"
    )
      return undefined;
    throw error;
  }
}
