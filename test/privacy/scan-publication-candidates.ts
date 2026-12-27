import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readlink, realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  findPublicationBoundaryViolations,
  type PublicationBoundaryViolation,
} from "../../src/privacy/index.js";

const maxCandidateBytes = 8 * 1024 * 1024;

type SnapshotViolation = PublicationBoundaryViolation & {
  snapshot: "worktree" | "index";
};

export async function scanPublicationCandidates(
  cwd: string,
  env = process.env,
): Promise<SnapshotViolation[]> {
  const violations: SnapshotViolation[] = [];
  const format = gitText(
    cwd,
    ["rev-parse", "--show-object-format"],
    env,
  ).trim();
  const index = gitPaths(cwd, ["ls-files", "--stage", "-z"], env);
  const paths = new Set(
    gitPaths(
      cwd,
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      env,
    ),
  );
  const root = await realpath(cwd);
  const worktreeObjects = new Map<string, string>();
  for (const path of paths) {
    const bytes = await readWorktreeCandidate(join(root, path));
    if (bytes === undefined) continue;
    worktreeObjects.set(
      path,
      createHash(format)
        .update(`blob ${bytes.length}\0`)
        .update(bytes)
        .digest("hex"),
    );
    violations.push(
      ...scan(path, bytes).map((violation) => ({
        ...violation,
        snapshot: "worktree" as const,
      })),
    );
  }

  for (const entry of index) {
    const separator = entry.indexOf("\t");
    const path = entry.slice(separator + 1);
    const [mode, object] = entry.slice(0, separator).split(" ");
    if (separator < 0 || object === undefined || mode === "160000")
      throw new Error(`Unsupported publication index entry: ${path}`);
    if (worktreeObjects.get(path) === object) continue;

    let bytes: Buffer;
    try {
      bytes = execFileSync(
        "git",
        ["--no-replace-objects", "cat-file", "blob", object],
        {
          cwd,
          env,
          maxBuffer: maxCandidateBytes,
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
    } catch {
      throw new Error(
        `Cannot read bounded staged publication candidate: ${path}`,
      );
    }
    violations.push(
      ...scan(path, bytes).map((violation) => ({
        ...violation,
        snapshot: "index" as const,
      })),
    );
  }
  return violations;
}

function scan(path: string, bytes: Buffer): PublicationBoundaryViolation[] {
  return findPublicationBoundaryViolations([
    { path, contents: bytes.toString("utf8") },
  ]);
}

function gitPaths(
  cwd: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): string[] {
  return gitText(cwd, args, env).split("\0").filter(Boolean);
}

function gitText(cwd: string, args: string[], env: NodeJS.ProcessEnv): string {
  return execFileSync("git", args, { cwd, env, encoding: "utf8" });
}

async function readWorktreeCandidate(
  path: string,
): Promise<Buffer | undefined> {
  try {
    const parent = dirname(path);
    if ((await realpath(parent)) !== parent) return undefined;
    const stat = await lstat(path);
    if (stat.isSymbolicLink())
      return await readlink(path, { encoding: "buffer" });
    if (!stat.isFile() || stat.size > maxCandidateBytes)
      throw new Error(
        `Cannot read bounded worktree publication candidate: ${path}`,
      );

    const file = await open(
      path,
      constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
    );
    try {
      if (!(await file.stat()).isFile())
        throw new Error(`Publication candidate changed file type: ${path}`);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of file.createReadStream({ autoClose: false })) {
        size += chunk.length;
        if (size > maxCandidateBytes)
          throw new Error(
            `Worktree publication candidate exceeds size limit: ${path}`,
          );
        chunks.push(chunk);
      }
      return Buffer.concat(chunks, size);
    } finally {
      await file.close();
    }
  } catch (error) {
    if (
      ["ENOENT", "ENOTDIR"].includes(
        (error as NodeJS.ErrnoException).code ?? "",
      )
    )
      return undefined;
    throw error;
  }
}
