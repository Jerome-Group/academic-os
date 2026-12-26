import { spawnSync } from "node:child_process";
import { createJourneyEvidenceRoot } from "../dist/src/capabilities/teaching-journey-evidence.js";

export async function runPassingTests(files, { recorderOnly = false } = {}) {
  const requireJourney =
    !recorderOnly && process.env.ACADEMIC_OS_REQUIRE_TEST_TEX === "1";
  const env = {
    ...process.env,
    ACADEMIC_OS_TEST_JOURNEY_ROOT: requireJourney
      ? await createJourneyEvidenceRoot()
      : "",
    ACADEMIC_OS_TEST_RECORDER_ONLY: recorderOnly ? "1" : "",
  };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(
    process.execPath,
    [
      "--test",
      "--test-concurrency=2",
      "--test-reporter",
      new URL(
        "../dist/src/capabilities/workflow-test-reporter.js",
        import.meta.url,
      ).href,
      ...files,
    ],
    { env, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  if (result.status !== 0) {
    await Promise.all([
      writeOutput(process.stdout, result.stdout ?? ""),
      writeOutput(process.stderr, result.stderr ?? ""),
    ]);
    process.exit(result.status ?? 1);
  }
  return result.stdout;
}

function writeOutput(stream, text) {
  return new Promise((resolve, reject) => {
    stream.write(text, (error) => (error ? reject(error) : resolve()));
  });
}
