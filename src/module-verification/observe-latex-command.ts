import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { runBoundedProcess } from "../bounded-process.js";
import type { PortableLatexCommand } from "../compilation/portable-latex.js";
import { freezeBytes } from "../controls/canonical-json.js";
import { malformed, requireBinding, type Binding } from "./packets.js";

export interface ObservedLatexExecutable {
  invocationPath: string;
  resolvedPath: string;
  binary: Binding;
}

const transcriptLimit = 1024 * 1024;

export async function observeBoundLatexCommand(
  request: PortableLatexCommand,
  executable: ObservedLatexExecutable,
  deadline: number,
) {
  await verifyExecutable(executable);
  const remainingMs = Math.floor(deadline - performance.now());
  if (remainingMs <= 0) malformed("The verification build deadline expired.");
  const started = performance.now();
  const parts = { stdout: [] as Buffer[], stderr: [] as Buffer[] };
  let outputBytes = 0;
  let overflow = false;
  let pid: number | null = null;
  const result = await runBoundedProcess({
    executable: executable.invocationPath,
    args: request.args,
    cwd: request.cwd,
    env: request.env,
    timeoutMs: remainingMs,
    onSpawn(value) {
      pid = value;
    },
    onOutput(chunk, channel) {
      outputBytes += chunk.byteLength;
      if (outputBytes > transcriptLimit) {
        overflow = true;
        return false;
      }
      parts[channel].push(chunk);
    },
  });
  let recheck: string | undefined;
  try {
    await verifyExecutable(executable);
  } catch (error) {
    recheck = error instanceof Error ? error.message : String(error);
  }
  return {
    pid,
    ...(recheck === undefined ? {} : { executableChanged: recheck }),
    tool: request.tool,
    executable,
    args: [...request.args],
    durationMs: Math.round(performance.now() - started),
    exitCode: result.code,
    signal: result.signal,
    stdout: freezeBytes(Buffer.concat(parts.stdout)),
    stderr: freezeBytes(Buffer.concat(parts.stderr)),
    overflow,
  };
}

export async function verifyExecutable(executable: ObservedLatexExecutable) {
  const path = await realpath(executable.invocationPath);
  const before = await stat(path, { bigint: true });
  if (
    path !== executable.resolvedPath ||
    !before.isFile() ||
    before.size !== BigInt(executable.binary.byteLength)
  )
    malformed("The fixed TeX executable path or file size changed.");
  const hash = createHash("sha256");
  let byteLength = 0;
  for await (const part of createReadStream(path)) {
    byteLength += part.byteLength;
    if (byteLength > executable.binary.byteLength)
      malformed("The fixed TeX executable grew during observation.");
    hash.update(part);
  }
  const after = await stat(path, { bigint: true });
  if (
    (await realpath(executable.invocationPath)) !== path ||
    before.dev !== after.dev ||
    before.ino !== after.ino ||
    before.ctimeNs !== after.ctimeNs ||
    before.mtimeNs !== after.mtimeNs
  )
    malformed("The fixed TeX executable changed during observation.");
  requireBinding(
    "fixed TeX executable",
    executable.binary,
    {
      byteLength,
      byteSha256: hash.digest("hex"),
    },
    "stale-input",
  );
}
