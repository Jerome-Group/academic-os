import { type ChildProcess, spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { finished } from "node:stream/promises";

export async function runBoundedProcess(input: {
  executable: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs?: number;
  log?: string;
  onSpawn?: (pid: number) => void;
  onOutput?: (
    chunk: Buffer,
    channel: "stdout" | "stderr",
  ) => boolean | undefined;
}): Promise<{
  code: number | null;
  signal: NodeJS.Signals | null;
  timedOut?: true;
}> {
  const deadline =
    input.timeoutMs === undefined
      ? undefined
      : performance.now() + input.timeoutMs;
  let child: ChildProcess | undefined;
  let failure: Error | undefined;
  const stop = () => {
    if (child?.pid === undefined) return;
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  };
  const fail = (error: Error) => {
    failure ??= error;
    stop();
  };
  let logStall: NodeJS.Timeout | undefined;
  const clearLogStall = () => {
    if (logStall !== undefined) clearTimeout(logStall);
    logStall = undefined;
  };
  const guardLog = () => {
    clearLogStall();
    logStall = setTimeout(() => {
      fail(new Error("Maintenance log stopped making progress."));
      log?.destroy();
    }, 30_000);
  };
  const resumeOutput = () => {
    clearLogStall();
    child?.stdout?.resume();
    child?.stderr?.resume();
  };
  const log =
    input.log === undefined
      ? undefined
      : createWriteStream(input.log, {
          flags: "wx",
          mode: 0o600,
        });
  log?.on("error", fail);
  log?.on("drain", resumeOutput);
  log?.on("close", resumeOutput);
  let timedOut = false;
  const logClosed =
    log === undefined
      ? Promise.resolve()
      : finished(log, { cleanup: true }).catch((error: Error) => {
          if (!timedOut) fail(error);
        });
  const timeout =
    deadline === undefined
      ? undefined
      : setTimeout(
          () => {
            timedOut = true;
            stop();
            log?.destroy();
          },
          Math.max(1, deadline - performance.now()),
        );
  let result: { code: number | null; signal: NodeJS.Signals | null } = {
    code: null,
    signal: "SIGKILL",
  };
  try {
    if (log !== undefined)
      await new Promise<void>((resolve, reject) => {
        guardLog();
        log.once("open", () => {
          clearLogStall();
          resolve();
        });
        log.once("close", () => resolve());
        log.once("error", reject);
      });
    if (
      !timedOut &&
      !log?.destroyed &&
      (deadline === undefined || performance.now() < deadline)
    ) {
      const running = spawn(input.executable, input.args, {
        cwd: input.cwd,
        env: input.env,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      });
      child = running;
      const cancel = (signal: NodeJS.Signals) => {
        stop();
        process.removeListener("SIGINT", onInterrupt);
        process.removeListener("SIGTERM", onTerminate);
        process.kill(process.pid, signal);
      };
      const onInterrupt = () => cancel("SIGINT");
      const onTerminate = () => cancel("SIGTERM");
      process.once("SIGINT", onInterrupt);
      process.once("SIGTERM", onTerminate);
      running.once("close", () => {
        process.removeListener("SIGINT", onInterrupt);
        process.removeListener("SIGTERM", onTerminate);
      });
      for (const [channel, stream] of [
        ["stdout", running.stdout],
        ["stderr", running.stderr],
      ] as const) {
        stream.on("error", fail);
        stream.on("data", (chunk: Buffer) => {
          try {
            if (input.onOutput?.(chunk, channel) === false) {
              stop();
              return;
            }
            if (log !== undefined && !log.destroyed && !log.write(chunk)) {
              guardLog();
              running.stdout.pause();
              running.stderr.pause();
            }
          } catch (error) {
            fail(error instanceof Error ? error : new Error(String(error)));
          }
        });
      }
      running.on("error", fail);
      running.on("exit", stop);
      if (running.pid !== undefined) {
        try {
          input.onSpawn?.(running.pid);
        } catch (error) {
          fail(error instanceof Error ? error : new Error(String(error)));
        }
      }

      result = await new Promise((resolve) => {
        running.on("close", (code, signal) => resolve({ code, signal }));
      });
    }
  } catch (error) {
    fail(error instanceof Error ? error : new Error(String(error)));
  } finally {
    stop();
    if (log !== undefined && !log.destroyed) {
      guardLog();
      log.end();
    }
    await logClosed;
    clearLogStall();
    if (timeout !== undefined) clearTimeout(timeout);
  }
  if (failure !== undefined) throw failure;
  return timedOut ? { code: null, signal: "SIGKILL", timedOut: true } : result;
}
