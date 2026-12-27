import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";

const maxDefinitionBytes = 8 * 1024 * 1024;

async function readDefinition(path) {
  if ((await realpath(path)) !== path)
    throw new Error("Use a contained ordinary Definition.");
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const before = await file.stat({ bigint: true });
    if (!before.isFile() || before.size > maxDefinitionBytes)
      throw new Error("Use a regular Definition of at most 8 MiB.");
    const bytes = Buffer.alloc(Number(before.size) + 1);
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
    const after = await lstat(path, { bigint: true });
    if (
      offset !== Number(before.size) ||
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.size !== after.size ||
      before.mtimeNs !== after.mtimeNs ||
      before.ctimeNs !== after.ctimeNs ||
      (await realpath(path)) !== path
    )
      throw new Error("The selected Definition changed while reading it.");
    return bytes.subarray(0, offset);
  } finally {
    await file.close();
  }
}

async function inspectRequest([selected, cursor, taskId, ...extra]) {
  if (!selected || !isAbsolute(selected) || !cursor || extra.length > 0)
    throw new Error(
      "Usage: node inspect.mjs <absolute academic root> <record cursor JSON> [exact task ID]",
    );
  if (!(await lstat(selected)).isDirectory())
    throw new Error("Select one ordinary academic root.");
  const root = await realpath(selected);
  const recordCursor = JSON.parse(cursor);
  if (
    !recordCursor ||
    typeof recordCursor !== "object" ||
    Array.isArray(recordCursor)
  )
    throw new Error("Supply one exact record cursor.");
  const research = "meeting" in recordCursor;
  const definition = await readDefinition(
    join(
      root,
      research
        ? "00 Project Admin/10 Project Definition.json"
        : "00 Module Admin/10 Module Definition.json",
    ),
  );
  const value = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(definition),
  );
  const folder = research ? value?.project?.folder : value?.module?.code;
  const researchProject = value?.project?.key;
  if (
    folder !== basename(root) ||
    (research &&
      (typeof researchProject !== "string" || researchProject.length === 0))
  )
    throw new Error("The Definition does not identify the selected folder.");
  return {
    action: "inspect",
    target: {
      ...(research ? { researchProject } : { module: folder }),
      definitionSha256: createHash("sha256").update(definition).digest("hex"),
    },
    recordCursor,
    ...(taskId !== undefined && { taskId }),
  };
}

try {
  process.stdout.write(
    `${JSON.stringify(await inspectRequest(process.argv.slice(2)))}\n`,
  );
} catch (error) {
  const reason =
    error instanceof SyntaxError
      ? "Check the record cursor and Definition for invalid JSON."
      : (error.code ?? error.message);
  process.stderr.write(`Finish inspect request unavailable: ${reason}\n`);
  process.exitCode = 2;
}
