import { lstat, realpath } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { OperationalError } from "../operational-error.js";

export async function resolveRecordModule(input: string) {
  const requested = resolve(input);
  const metadata = await lstat(requested);
  const root = await realpath(requested);
  const module = basename(root);
  if (!metadata.isDirectory() || !/^[A-Z]{2,4}\d{4}[A-Z]?$/u.test(module))
    throw new OperationalError(
      "invalid-target",
      "Use an ordinary Module directory with its module code as the basename.",
    );
  return { root, module };
}
