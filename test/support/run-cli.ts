import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const timeoutMs = 60_000;
const outputLimitBytes = 8 * 1024 * 1024;
const cliPath = fileURLToPath(new URL("../../src/cli.js", import.meta.url));

export interface CliRun {
  exitCode: number;
  signal?: NodeJS.Signals;
  stdout: string;
  stderr: string;
}

export async function runCli(...arguments_: string[]): Promise<CliRun> {
  return runCliWithEnvironment({}, ...arguments_);
}

export async function runCliWithEnvironment(
  environment: NodeJS.ProcessEnv,
  ...arguments_: string[]
): Promise<CliRun> {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...arguments_], {
      env: { ...process.env, ...environment },
    });
    let stdout = "";
    let stderr = "";
    let bytes = 0;
    let failure: Error | undefined;
    const stop = (error: Error) => {
      failure ??= error;
      child.kill("SIGKILL");
    };
    const deadline = setTimeout(
      () => stop(new Error(`CLI fixture exceeded ${timeoutMs} ms`)),
      timeoutMs,
    );
    const collect = (stream: "stdout" | "stderr", chunk: string) => {
      if (failure) return;
      bytes += Buffer.byteLength(chunk);
      if (bytes > outputLimitBytes) {
        stop(
          new Error(`CLI fixture exceeded ${outputLimitBytes} output bytes`),
        );
        return;
      }
      if (stream === "stdout") stdout += chunk;
      else stderr += chunk;
    };
    child.stdout
      .setEncoding("utf8")
      .on("data", (chunk: string) => collect("stdout", chunk));
    child.stderr
      .setEncoding("utf8")
      .on("data", (chunk: string) => collect("stderr", chunk));
    child.on("error", (error) => {
      failure ??= error;
    });
    child.on("close", (exitCode, signal) => {
      clearTimeout(deadline);
      if (failure) {
        reject(
          new Error(
            `${failure.message} (signal ${signal ?? "none"})\n${stderr.slice(-2048)}`,
            { cause: failure },
          ),
        );
        return;
      }
      resolve({
        exitCode: exitCode ?? -1,
        ...(signal && { signal }),
        stdout,
        stderr,
      });
    });
  });
}
