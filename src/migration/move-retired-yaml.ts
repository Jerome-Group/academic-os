import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import { mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { refusal } from "./record-activation-snapshot.js";

const source = `
#define _GNU_SOURCE
#include <sys/types.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef __linux__
#include <sys/syscall.h>
#include <linux/fs.h>
#endif
int main(int argc, char **argv) {
  struct stat from, to, file;
  if (argc != 9 || strchr(argv[1], '/') || strchr(argv[2], '/') ||
      !argv[1][0] || !argv[2][0] || !strcmp(argv[1],".") || !strcmp(argv[1],"..") ||
      !strcmp(argv[2],".") || !strcmp(argv[2],"..")) return 10;
  if (fstat(3,&from) || fstat(4,&to) || !S_ISDIR(from.st_mode) || !S_ISDIR(to.st_mode) ||
      (unsigned long long)from.st_dev != strtoull(argv[3],0,10) || (unsigned long long)from.st_ino != strtoull(argv[4],0,10) ||
      (unsigned long long)to.st_dev != strtoull(argv[5],0,10) || (unsigned long long)to.st_ino != strtoull(argv[6],0,10) ||
      fstatat(3,argv[1],&file,AT_SYMLINK_NOFOLLOW) || !S_ISREG(file.st_mode) || file.st_nlink != 1 ||
      (unsigned long long)file.st_dev != strtoull(argv[7],0,10) || (unsigned long long)file.st_ino != strtoull(argv[8],0,10)) return 11;
#ifdef __APPLE__
  int result=renameatx_np(3,argv[1],4,argv[2],RENAME_EXCL|RENAME_NOFOLLOW_ANY|RENAME_RESOLVE_BENEATH);
#elif defined(__linux__) && defined(SYS_renameat2)
  int result=(int)syscall(SYS_renameat2,3,argv[1],4,argv[2],RENAME_NOREPLACE);
#else
  int result=-1;
#endif
  if(result) return 12;
  if(fsync(3) || fsync(4)) return 13;
  puts("moved-and-synced"); return 0;
}
`;

export async function withYamlRetirementMover<T>(
  directory: string,
  run: (
    move: (input: {
      sourceDirectory: string;
      targetDirectory: string;
      sourceName: string;
      sourceIdentity: { dev: number; ino: number };
    }) => Promise<void>,
  ) => Promise<T>,
) {
  if (process.platform !== "darwin" && process.platform !== "linux")
    throw refusal(
      "YAML retirement requires Darwin/Linux exclusive native move support.",
    );
  const temporary = await mkdtemp(join(directory, ".yaml-native-"));
  try {
    const file = join(temporary, "yaml-move.c"),
      binary = join(temporary, "yaml-move");
    await writeFile(file, source, { flag: "wx", mode: 0o600 });
    await promisify(execFile)(
      "cc",
      ["-std=c11", "-Wall", "-Wextra", "-Werror", "-O2", file, "-o", binary],
      { timeout: 30_000, maxBuffer: 64 * 1024 },
    );
    return await run(async (input) => {
      const flags =
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
      const from = await open(input.sourceDirectory, flags);
      try {
        const to = await open(input.targetDirectory, flags);
        try {
          const a = await from.stat(),
            b = await to.stat();
          await new Promise<void>((resolve, reject) => {
            const child = spawn(
              binary,
              [
                input.sourceName,
                "original.bytes",
                String(a.dev),
                String(a.ino),
                String(b.dev),
                String(b.ino),
                String(input.sourceIdentity.dev),
                String(input.sourceIdentity.ino),
              ],
              { stdio: ["ignore", "pipe", "pipe", from.fd, to.fd] },
            );
            let output = "",
              error = "";
            const timer = setTimeout(() => child.kill("SIGKILL"), 10_000);
            child.stdout?.on("data", (bytes) => {
              output += bytes;
              if (output.length > 1024) child.kill("SIGKILL");
            });
            child.stderr?.on("data", (bytes) => {
              error += bytes;
              if (error.length > 1024) child.kill("SIGKILL");
            });
            child.once("error", (e) => {
              clearTimeout(timer);
              reject(e);
            });
            child.once("close", (code, signal) => {
              clearTimeout(timer);
              if (
                code === 0 &&
                signal === null &&
                output === "moved-and-synced\n" &&
                error === ""
              )
                resolve();
              else
                reject(
                  refusal(
                    `Exclusive YAML move unavailable or uncertain (${code}, ${signal}); preserve backups and mounted recovery.`,
                  ),
                );
            });
          });
        } finally {
          await to.close();
        }
      } finally {
        await from.close();
      }
    });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
