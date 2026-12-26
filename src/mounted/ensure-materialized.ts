import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { OperationalError } from "../operational-error.js";

const executeFile = promisify(execFile);

export async function ensureMaterialized(
  root: string | readonly [string, ...string[]],
  scope: "tree" | "entry" = "tree",
): Promise<void> {
  if (process.platform !== "darwin") {
    return;
  }

  const roots = typeof root === "string" ? [root] : root;
  let placeholder = "";
  try {
    const result = await executeFile("/usr/bin/find", [
      "-x",
      ...roots,
      ...(scope === "entry" ? ["-prune"] : []),
      "-flags",
      "+dataless",
      "-print",
      "-quit",
    ]);
    placeholder = result.stdout.trim();
  } catch {
    throw new OperationalError(
      "unsafe-inventory",
      `Dataless-placeholder checks failed for ${roots.join(", ")}.`,
    );
  }

  if (placeholder !== "") {
    throw new OperationalError(
      "unresolved-placeholder",
      `Unresolved cloud placeholder blocks inventory: ${placeholder}.`,
    );
  }
}
