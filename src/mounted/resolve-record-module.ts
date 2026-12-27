import { lstat, realpath } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { OperationalError } from "../operational-error.js";

export async function resolveRecordModule(input: string, personal: boolean) {
  const requested = resolve(input);
  const metadata = await lstat(requested);
  const root = await realpath(requested);
  const module = basename(root);
  if (
    !metadata.isDirectory() ||
    (!personal && !/^[A-Z]{2,4}\d{4}[A-Z]?$/u.test(module))
  )
    throw new OperationalError(
      "invalid-target",
      personal
        ? "Use an ordinary Module directory."
        : "Use an ordinary Module directory with its module code as the basename.",
    );
  return personal ? { root, personal: true as const } : { root, module };
}
