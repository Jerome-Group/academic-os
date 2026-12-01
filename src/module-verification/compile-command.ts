import { compileVerificationSnapshot } from "./compile.js";
import { malformed, readJson, verificationProblem } from "./packets.js";
import { readVerificationInput } from "./read-input.js";
import { verificationFailed } from "./verification-report.js";
import { executeVerificationRun } from "./execute-run.js";

export const verificationCliUsage = {
  compile:
    "Usage: academic-os module verification compile --input <snapshot-file|->",
  run: "Usage: academic-os module verification run --input <run-packet-file|->",
};

export async function runVerificationCompile(args: string[]): Promise<void> {
  try {
    const [action, flag, path] = args;
    if (action !== "compile" && action !== "run")
      malformed(Object.values(verificationCliUsage).join("\n"));
    if (args.length !== 3 || flag !== "--input" || !path)
      malformed(verificationCliUsage[action]);
    const packet = readJson(await readVerificationInput(path));
    const report =
      action === "compile"
        ? compileVerificationSnapshot(packet)
        : await executeVerificationRun(packet);
    process.stdout.write(JSON.stringify(report) + "\n");
    if (verificationFailed(report)) process.exitCode = 2;
  } catch (error) {
    process.stdout.write(JSON.stringify(verificationProblem(error)) + "\n");
    process.exitCode = 2;
  }
}
