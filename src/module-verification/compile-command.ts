import { compileVerificationSnapshot } from "./compile.js";
import { malformed, readJson, verificationProblem } from "./packets.js";
import { readVerificationInput } from "./read-input.js";

export async function runVerificationCompile(args: string[]): Promise<void> {
  try {
    if (
      args.length !== 3 ||
      args[0] !== "compile" ||
      args[1] !== "--input" ||
      !args[2]
    )
      malformed(
        "Usage: academic-os module verification compile --input <packet-file|->",
      );
    const report = compileVerificationSnapshot(
      readJson(await readVerificationInput(args[2])),
    );
    process.stdout.write(JSON.stringify(report) + "\n");
    if (report.kind !== "compiled") process.exitCode = 2;
  } catch (error) {
    process.stdout.write(JSON.stringify(verificationProblem(error)) + "\n");
    process.exitCode = 2;
  }
}
