import { lstat, realpath } from "node:fs/promises";
import { OperationalError } from "../operational-error.js";

export async function existingDirectory(
  path: string,
  role: string,
): Promise<string> {
  try {
    const resolved = await realpath(path);
    const metadata = await lstat(resolved);
    if (!metadata.isDirectory()) {
      throw new OperationalError(
        "invalid-config",
        `Configured ${role} is not a directory: ${path}.`,
      );
    }
    return resolved;
  } catch (error) {
    if (error instanceof OperationalError) throw error;
    throw new OperationalError(
      "invalid-config",
      `Configured ${role} cannot be resolved: ${path}.`,
    );
  }
}
