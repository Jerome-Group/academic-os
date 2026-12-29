import { readStrictJson } from "../controls/strict-json.js";
import { assessment } from "../finish/assessment.js";

export const assessmentUsage = [
  "assessment inspect ROOT [CASE]",
  "assessment plan ROOT CASE < request.json",
  "assessment finish ROOT CASE REVIEWED_SHA256 < request.json",
];

async function input() {
  const chunks: Buffer[] = [];
  let size = 0;
  if (process.stdin.isTTY)
    throw new Error("Pipe the assessment request on stdin.");
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 128 * 1024) throw new Error("Shorten the assessment request.");
    chunks.push(chunk);
  }
  const parsed = readStrictJson(Buffer.concat(chunks), "request");
  if (parsed.kind !== "read")
    throw new Error("Use a UTF-8 JSON request with unique keys.");
  return parsed.value;
}

export async function runAssessmentCommand(argv: string[]) {
  const args = argv.at(-1) === "--json" ? argv.slice(0, -1) : argv;
  const [action, root, id, reviewed] = args;
  if (args.length === 1 && action === "--help") {
    process.stdout.write(`${assessmentUsage.join("\n")}\n`);
    return;
  }
  try {
    if (
      !root ||
      !(
        (action === "inspect" && [2, 3].includes(args.length)) ||
        (action === "plan" && args.length === 3) ||
        (action === "finish" && args.length === 4)
      )
    )
      throw new Error(assessmentUsage.join("\n"));
    const result = await assessment(
      root,
      id,
      action === "inspect" ? undefined : await input(),
      reviewed,
    );
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stderr.write(
      `${JSON.stringify({
        error:
          error instanceof Error ? error.message : "Check assessment input.",
      })}\n`,
    );
    process.exitCode = 2;
  }
}
