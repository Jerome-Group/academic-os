import { isAbsolute } from "node:path";

import { resolvePrivateRoots } from "../mounted/resolve-private-roots.js";
import { OperationalError } from "../operational-error.js";
import type { ServiceConfig } from "./types.js";

export async function resolveStateRoot(
  config: Pick<ServiceConfig, "driveMount" | "stateRoot">,
): Promise<string> {
  if (!isAbsolute(config.driveMount) || !isAbsolute(config.stateRoot)) {
    throw new OperationalError(
      "invalid-config",
      "driveMount and stateRoot must be absolute paths.",
    );
  }
  try {
    const { stateRoot } = await resolvePrivateRoots(config);
    return stateRoot;
  } catch (error) {
    if (
      error instanceof OperationalError &&
      error.code === "unsafe-state-root"
    ) {
      throw error;
    }
    throw new OperationalError(
      "invalid-config",
      "Configured Drive mount and private state root cannot be resolved.",
    );
  }
}
