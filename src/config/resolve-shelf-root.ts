import { isAbsolute, join } from "node:path";
import { existingDirectory } from "../mounted/existing-directory.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { OperationalError } from "../operational-error.js";
import type { ServiceConfig } from "./types.js";
export async function resolveShelfRoot(
  config: Pick<ServiceConfig, "driveMount" | "textbooks">,
): Promise<string> {
  const shelfRoot = config.textbooks?.shelfRoot;
  if (
    shelfRoot === undefined ||
    shelfRoot.length === 0 ||
    isAbsolute(shelfRoot)
  ) {
    throw new OperationalError(
      "invalid-config",
      "textbooks.shelfRoot must name the Textbook shelf relative to the Drive mount.",
    );
  }
  const driveMount = await existingDirectory(config.driveMount, "drive-mount");
  const candidate = join(driveMount, shelfRoot);
  if (!isContainedBy(driveMount, candidate)) {
    throw new OperationalError(
      "out-of-root",
      `The configured Textbook shelf escapes the Drive mount: ${shelfRoot}.`,
    );
  }
  const resolved = await existingDirectory(candidate, "textbook-shelf");
  if (!isContainedBy(driveMount, resolved)) {
    throw new OperationalError(
      "out-of-root",
      "The resolved Textbook shelf escapes the Drive mount.",
    );
  }
  return resolved;
}
