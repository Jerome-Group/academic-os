import { academicRoot, parseJson, readDefinition } from "./workspace.mjs";

async function inspectRequest([selected, cursor, taskId, ...extra]) {
  if (!selected || !cursor || extra.length > 0)
    throw new Error(
      "Usage: node inspect.mjs <absolute academic root> <record cursor JSON> [exact task ID]",
    );
  const root = await academicRoot(selected);
  const recordCursor = parseJson(cursor);
  if (
    !recordCursor ||
    typeof recordCursor !== "object" ||
    Array.isArray(recordCursor)
  )
    throw new Error("Supply one exact record cursor.");
  return {
    action: "inspect",
    target: await readDefinition(root, "meeting" in recordCursor),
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
