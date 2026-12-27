import { execFile, spawn } from "node:child_process";
import { type BigIntStats, constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { nativeRenameSource } from "./native-rename-source.js";
export interface FileIdentity {
  dev: string;
  ino: string;
}

export function directFilename(name: string): string {
  if (
    name === "" ||
    name === "." ||
    name === ".." ||
    basename(name) !== name ||
    name.includes("\0") ||
    name.includes("\\") ||
    Buffer.byteLength(name) > 255
  )
    throw new Error(`Not a direct filename: ${name}.`);
  return name;
}

export function identity(stat: Pick<BigIntStats, "dev" | "ino">): FileIdentity {
  return { dev: String(stat.dev), ino: String(stat.ino) };
}

const executeFile = promisify(execFile);

export type NativeRenameOperation = "exclusive" | "exchange";
export type NativeRenameResult =
  | { kind: "moved" | "refused" | "partial"; phase: string; errno: number }
  | { kind: "unknown"; evidence: string };

export async function compileNativeRename(
  directory: string,
  recordArtifact?: (path: string, stat: BigIntStats) => void,
): Promise<string> {
  if (process.platform !== "darwin" && process.platform !== "linux")
    throw new Error(
      "Atomic publication requires verified Darwin/Linux native rename operations.",
    );
  const source = join(directory, "native-rename.c");
  const binary = join(directory, "native-rename");
  const sourceFile = await open(source, "wx", 0o600);
  try {
    await sourceFile.writeFile(nativeRenameSource);
    recordArtifact?.(source, await sourceFile.stat({ bigint: true }));
  } finally {
    await sourceFile.close();
  }
  const occupied = await lstat(binary).catch((error: unknown) => {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
      throw error;
    return null;
  });
  if (occupied !== null)
    throw new Error("Native rename executable path is already occupied.");
  try {
    await executeFile(
      "cc",
      ["-std=c11", "-Wall", "-Wextra", "-Werror", "-O2", source, "-o", binary],
      {
        timeout: 30_000,
        maxBuffer: 64 * 1024,
      },
    );
  } catch (error) {
    throw new Error(
      `Atomic publication needs a working C compiler: ${error instanceof Error ? error.message : "compilation failed"}`,
    );
  }
  const executable = await open(
    binary,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await executable.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.())
      throw new Error(
        "Native rename executable is not an owned ordinary file.",
      );
    await executable.chmod(0o700);
    recordArtifact?.(binary, await executable.stat({ bigint: true }));
  } finally {
    await executable.close();
  }
  return binary;
}

export async function runNativeRename(input: {
  binary: string;
  rootFd: number;
  root: FileIdentity;
  destination?: { fd: number; root: FileIdentity };
  operation: NativeRenameOperation;
  source: string;
  target: string;
  sourceIdentity: FileIdentity;
  targetIdentity: FileIdentity | null;
}): Promise<NativeRenameResult> {
  const { destination } = input;
  if (destination !== undefined && input.operation !== "exclusive")
    throw new Error(
      "Cross-directory rename requires an exclusive destination.",
    );
  const args = [
    input.operation,
    directFilename(input.source),
    directFilename(input.target),
    input.root.dev,
    input.root.ino,
    input.sourceIdentity.dev,
    input.sourceIdentity.ino,
    input.targetIdentity?.dev ?? "0",
    input.targetIdentity?.ino ?? "0",
    ...(destination === undefined
      ? []
      : [destination.root.dev, destination.root.ino]),
  ];
  if (input.source === input.target)
    throw new Error("Native file names must differ.");
  return await new Promise((resolve) => {
    const child = spawn(input.binary, args, {
      stdio: [
        "ignore",
        "pipe",
        "pipe",
        input.rootFd,
        ...(destination === undefined ? [] : [destination.fd]),
      ],
    });
    const stdout: Buffer[] = [];
    let outputBytes = 0;
    let stderr = "";
    let overflow = false;
    const timer = setTimeout(() => child.kill("SIGKILL"), 10_000);
    child.stdout?.on("data", (data: Buffer) => {
      outputBytes += data.byteLength;
      if (outputBytes > 4096) {
        overflow = true;
        child.kill("SIGKILL");
      } else stdout.push(data);
    });
    child.stderr?.on("data", (data: Buffer) => {
      stderr += data.toString("utf8");
      if (Buffer.byteLength(stderr) > 4096) {
        overflow = true;
        child.kill("SIGKILL");
      }
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({
        kind: "unknown",
        evidence: `Native dispatch error: ${error.message}`,
      });
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (overflow || signal !== null || stderr !== "") {
        resolve({
          kind: "unknown",
          evidence: `Native receipt unavailable (${signal ?? code}, ${stderr.slice(0, 256)}).`,
        });
        return;
      }
      try {
        const receipt: unknown = JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(
            Buffer.concat(stdout),
          ),
        );
        if (
          !isReceipt(receipt, input.operation) ||
          code !==
            (receipt.kind === "moved"
              ? 0
              : receipt.kind === "refused"
                ? 10
                : 20)
        )
          throw new Error("Unsupported receipt or status.");
        resolve({
          kind: receipt.kind,
          phase: receipt.phase,
          errno: receipt.errno,
        });
      } catch {
        resolve({
          kind: "unknown",
          evidence:
            "Native receipt malformed, missing, duplicated or inconsistent.",
        });
      }
    });
  });
}

function isReceipt(
  value: unknown,
  operation: NativeRenameOperation,
): value is {
  version: 1;
  operation: NativeRenameOperation;
  kind: "moved" | "refused" | "partial";
  phase: string;
  errno: number;
} {
  if (
    !(
      typeof value === "object" &&
      value !== null &&
      Object.keys(value).sort().join(",") ===
        "errno,kind,operation,phase,version" &&
      "version" in value &&
      value.version === 1 &&
      "operation" in value &&
      value.operation === operation &&
      "kind" in value &&
      typeof value.kind === "string" &&
      ["moved", "refused", "partial"].includes(String(value.kind)) &&
      "phase" in value &&
      typeof value.phase === "string" &&
      value.phase.length <= 64 &&
      "errno" in value &&
      typeof value.errno === "number" &&
      Number.isSafeInteger(value.errno) &&
      value.errno >= 0
    )
  )
    return false;
  return value.kind === "moved"
    ? value.phase === "synced" && value.errno === 0
    : value.kind === "partial"
      ? value.phase === "directory-sync" && value.errno > 0
      : ["arguments", "root", "source", "target", "syscall"].includes(
          value.phase,
        );
}
