import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { OperationalError } from "../operational-error.js";

type Artifact = { path: string; bytes: Buffer };

export async function verifyStageFiles(artifacts: readonly Artifact[]) {
  let completed = 0;
  for (const [index, artifact] of artifacts.entries()) {
    if (await matches(artifact)) {
      if (index !== completed)
        throw failure(
          "Textbook stage has an artifact without its preceding records.",
        );
      completed += 1;
    }
  }
  return completed;
}

export async function writeStageFile(
  artifact: Artifact,
  confirmDirectory: () => Promise<void>,
) {
  await confirmDirectory();
  const path = join(dirname(artifact.path), `.stage-write-${randomUUID()}`);
  const temporary = await open(path, "wx", 0o600);
  let published = false;
  try {
    try {
      await temporary.writeFile(artifact.bytes);
      await temporary.sync();
    } finally {
      await temporary.close();
    }
    await confirmDirectory();
    if (await matches(artifact))
      throw failure("Textbook stage file appeared during an owned write.");
    await rename(path, artifact.path);
    published = true;
  } finally {
    if (!published) {
      await confirmDirectory();
      await unlink(path);
    }
  }
}

async function matches(artifact: Artifact) {
  try {
    const file = await open(
      artifact.path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const info = await file.stat();
      if (
        !info.isFile() ||
        info.uid !== process.getuid?.() ||
        info.nlink !== 1 ||
        (info.mode & 0o7777) !== 0o600 ||
        info.size !== artifact.bytes.byteLength ||
        !(await file.readFile()).equals(artifact.bytes)
      )
        throw failure(
          "Textbook stage file conflicts with the verified bytes or ownership.",
        );
      return true;
    } finally {
      await file.close();
    }
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return false;
    throw error;
  }
}

function failure(message: string): OperationalError {
  return new OperationalError("operational-failure", message);
}
