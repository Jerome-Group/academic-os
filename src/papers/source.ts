import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { PapersConfig } from "../config/generated/configuration-1.js";
import { decode, digest, pathKey } from "../imports/records.js";

export const sourceRow = z.strictObject({
  path: z
    .string()
    .min(1)
    .max(1024)
    .refine(
      (s) =>
        /\.pdf$/iu.test(s) &&
        !/[\\\p{C}]/u.test(s) &&
        s.split("/").every((p) => !!p && !p.startsWith(".")),
    ),
  bytes: z
    .int()
    .positive()
    .max(512 * 1024 * 1024),
  sha256: digest,
});
export type SourceRow = z.infer<typeof sourceRow>;
const reader = fileURLToPath(
  new URL("../../../scripts/read-paper-source.py", import.meta.url),
);

async function source<T>(
  config: PapersConfig,
  files: SourceRow[] | undefined,
  consume: (out: Readable) => Promise<T>,
) {
  const { sourceRoot: root, ssh } = config;
  const script = await readFile(reader, "utf8");
  const remote = `cd "$HOME" && exec /usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write-data (literal "/dev/null"))' /usr/bin/env HISTFILE=/dev/null TMPDIR=/dev/null TMP=/dev/null TEMP=/dev/null SQLITE_TMPDIR=/dev/null XDG_CACHE_HOME=/dev/null /usr/bin/python3 -I -B -c '${script.replaceAll("'", "'\\''")}'`;
  const child = ssh
    ? spawn("/usr/bin/ssh", [
        "-T",
        "-o",
        "BatchMode=yes",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "ConnectTimeout=10",
        "-o",
        "ServerAliveInterval=20",
        "-o",
        "ServerAliveCountMax=3",
        "--",
        ssh.host,
        remote,
      ])
    : spawn("/usr/bin/python3", ["-I", "-B", reader]);
  const closed = once(child, "close").then(
    ([code]) => code === 0,
    () => false,
  );
  const stop = setTimeout(
    () => child.kill("SIGKILL"),
    files ? 3600000 : 600000,
  );
  child.stderr.resume();
  child.stdin.on("error", () => child.kill());
  child.stdin.end(JSON.stringify({ root, ssh, files }));
  try {
    const result = await consume(child.stdout);
    if (!(await closed))
      throw new Error(
        "Paper source unavailable or changed. Check the host, volume and files.",
      );
    return result;
  } finally {
    clearTimeout(stop);
    if (child.exitCode === null) child.kill("SIGKILL");
    await closed;
  }
}

export function inventory(config: PapersConfig) {
  return source(config, undefined, async (out) => {
    const rows: SourceRow[] = [];
    const names = new Set<string>();
    let pending = "";
    out.setEncoding("utf8");
    for await (const chunk of out) {
      pending += chunk;
      let end = pending.indexOf("\n");
      while (end !== -1) {
        const row = decode(pending.slice(0, end), sourceRow, "paper source");
        const key = pathKey(row.path);
        if (names.has(key) || rows.length >= 20000)
          throw new Error("Duplicate name or oversized paper inventory.");
        names.add(key);
        rows.push(row);
        pending = pending.slice(end + 1);
        end = pending.indexOf("\n");
      }
      if (pending.length > 8192) throw new Error("Oversized inventory row.");
    }
    if (pending || !rows.length)
      throw new Error(
        "Empty or interrupted paper inventory. Check source access.",
      );
    return rows.sort((a, b) => (a.path < b.path ? -1 : 1));
  });
}

export async function receive(
  config: PapersConfig,
  files: SourceRow[],
  store: (row: SourceRow, chunks: AsyncIterable<Buffer>) => Promise<void>,
) {
  if (!files.length) return;
  await source(config, files, async (out) => {
    const stream = out[Symbol.asyncIterator]();
    let pending: Buffer = Buffer.alloc(0);
    async function* read(bytes: number) {
      while (bytes > 0) {
        if (!pending.length) {
          const next = await stream.next();
          if (next.done || !Buffer.isBuffer(next.value))
            throw new Error("Incomplete paper transfer.");
          pending = next.value;
        }
        const count = Math.min(bytes, pending.length);
        yield pending.subarray(0, count);
        bytes -= count;
        pending = pending.subarray(count);
      }
    }
    for (const row of files) await store(row, read(row.bytes));
    if (pending.length || !(await stream.next()).done)
      throw new Error("Unexpected bytes after the last paper.");
  });
}
