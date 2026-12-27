import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { finishRequestJsonSchema } from "../finish/request-schema.js";
import {
  finishFailed,
  MAX_FINISH_REQUEST_BYTES,
  parseFinishDocument,
  submitFinish,
} from "../finish/surface.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";
import { finishUsage } from "./usage.js";

export async function runFinishCommand(
  arguments_: string[],
  json: boolean,
): Promise<void> {
  const usage = finishUsage.join("\n");
  const { values, flags } = readFinishArguments(arguments_, usage);
  const action = values.get("--action");
  const inline = flags.has("--inline");
  if (flags.has("--help")) {
    if (
      values.size > 0 ||
      flags.has("--schema") ||
      inline ||
      flags.has("--start")
    )
      throw new OperationalError("invalid-arguments", usage);
    process.stdout.write(`${usage}\n`);
    return;
  }
  if (flags.has("--schema")) {
    if (
      flags.has("--start") ||
      values.size !== (action === undefined ? 0 : 1) ||
      (inline && action !== undefined)
    )
      throw new OperationalError("invalid-arguments", usage);
    const schema = finishRequestJsonSchema(action, { inline });
    if (!schema) throw new OperationalError("invalid-arguments", usage);
    process.stdout.write(`${JSON.stringify(schema, null, inline ? 2 : 0)}\n`);
    return;
  }
  if (action !== undefined || inline)
    throw new OperationalError("invalid-arguments", usage);
  const configPath = values.get("--config");
  const requestPath = values.get("--request");
  if (!configPath || !requestPath)
    throw new OperationalError("invalid-arguments", usage);

  const start = flags.has("--start");
  const report = await submitFinish(
    configPath,
    parseFinishDocument(await readFinishFile(requestPath)),
    start,
  );
  process.stdout.write(
    json || start
      ? `${JSON.stringify(report, null, 2)}\n`
      : `Finish: ${report.outcome}${report.issue ? ` [${report.issue.code}] ${report.issue.next}` : ""}\n`,
  );
  if (finishFailed(report)) process.exitCode = 2;
}

function readFinishArguments(args: string[], usage: string) {
  try {
    return parseArgumentTokens({
      arguments: args,
      command: "finish",
      valueFlags: ["--action", "--config", "--request"],
      booleanFlags: ["--json", "--schema", "--inline", "--start", "--help"],
      usage,
    });
  } catch {
    throw new OperationalError("invalid-arguments", usage);
  }
}

async function readFinishFile(path: string): Promise<Uint8Array> {
  try {
    const file = await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const before = await file.stat();
      if (!before.isFile() || before.size > MAX_FINISH_REQUEST_BYTES)
        throw new Error("Unsupported Finish request file.");
      const bytes = Buffer.alloc(before.size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await file.read(
          bytes,
          offset,
          bytes.length - offset,
          offset,
        );
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      const after = await file.stat();
      if (
        offset !== before.size ||
        before.size !== after.size ||
        before.mtimeMs !== after.mtimeMs ||
        before.ctimeMs !== after.ctimeMs
      )
        throw new Error("Finish request file changed.");
      return bytes.subarray(0, offset);
    } finally {
      await file.close();
    }
  } catch {
    throw new OperationalError(
      "invalid-arguments",
      "Use a readable, unchanged regular request file of at most 1 MiB.",
    );
  }
}
