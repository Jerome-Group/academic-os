import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { OperationalError } from "../operational-error.js";
import { existingDirectory } from "./existing-directory.js";
import { isContainedBy } from "./is-contained-by.js";

export async function resolvePrivateRoots(config: {
  driveMount: string;
  stateRoot: string;
}): Promise<{ driveMount: string; stateRoot: string }> {
  const driveMount = await existingDirectory(config.driveMount, "drive-mount");
  const stateRoot = await existingDirectory(config.stateRoot, "state-root");
  const repositoryRoot = await realpath(
    fileURLToPath(new URL("../../../", import.meta.url)),
  );
  if (
    isContainedBy(driveMount, stateRoot) ||
    isContainedBy(repositoryRoot, stateRoot)
  ) {
    throw new OperationalError(
      "unsafe-state-root",
      "Private state must be outside the Drive mount and tracked repository.",
    );
  }
  return { driveMount, stateRoot };
}
