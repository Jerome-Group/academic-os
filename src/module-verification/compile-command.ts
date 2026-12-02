import { isRecord } from "../conformance/value-shape.js";
import { compileModuleVerification } from "../controls/module-verification.js";
import { compileVerificationSnapshot } from "./compile.js";
import { malformed, readJson, verificationProblem } from "./packets.js";
import { readVerificationInput } from "./read-input.js";
import { verificationFailed } from "./verification-report.js";
import type { AcquireVerificationAdmission } from "./run-admission.js";
import { executeVerificationRun } from "./execute-run.js";

export const verificationCliUsage = {
  compile:
    "Usage: academic-os module verification compile --input <snapshot-file|->",
  run: "Usage: academic-os module verification run --input <run-packet-file|->",
};

export async function runVerificationCompile(
  args: string[],
  acquire?: AcquireVerificationAdmission,
): Promise<void> {
  try {
    const [action, flag, path] = args;
    if (action !== "compile" && action !== "run")
      malformed(Object.values(verificationCliUsage).join("\n"));
    if (args.length !== 3 || flag !== "--input" || !path)
      malformed(verificationCliUsage[action]);
    const packet = readJson(await readVerificationInput(path));
    const acquisition =
      isRecord(packet) &&
      isRecord(packet.admission) &&
      packet.admission.kind === "acquisition-handle/1";
    const report =
      action === "run"
        ? await executeVerificationRun(packet, acquire)
        : acquisition && acquire
          ? compileModuleVerification(await acquire(packet))
          : compileVerificationSnapshot(packet);
    process.stdout.write(JSON.stringify(report) + "\n");
    if (verificationFailed(report)) process.exitCode = 2;
  } catch (error) {
    process.stdout.write(JSON.stringify(verificationProblem(error)) + "\n");
    process.exitCode = 2;
  }
}
