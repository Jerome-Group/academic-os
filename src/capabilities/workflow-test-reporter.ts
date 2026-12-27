import { stat } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { spec, type TestEvent } from "node:test/reporters";
import {
  cheatsheetExecutables,
  requireCheatsheetExecutable,
} from "../cheatsheet/toolchain.js";
import {
  journeyFailureLabel,
  journeyReceiptLabel,
  journeyReceiptName,
  verifyJourneyReceipt,
} from "./teaching-journey-evidence.js";

const artifactSuite = "dist/test/skills/teaching-artifacts.test.js";
const journeySuite = "dist/test/seed-templates/compilation-startup.test.js";
const journeyTest =
  "runs the synthetic cheatsheet journey without executing host startup files";

const requiredTexTests = [
  [
    artifactSuite,
    [
      "copied teaching verifier publishes only reviewed bytes at an unused name",
    ],
  ],
  [
    "dist/test/cheatsheet/authoring-package.test.js",
    [
      "validates coupled evidence and packages exact independently compiled bytes",
    ],
  ],
  [
    "dist/test/cheatsheet/portable-release.test.js",
    [
      "checks rendered color on each page of a color release",
      "refuses an absolute host input even while that dependency remains available",
      "verifies a self-contained release without executing the user's latexmk configuration",
      "refuses a release that relies on the caller's TEXINPUTS search path",
      "rebuilds a self-contained release and matches its extracted text and renders",
      "checks a rotated A4 second page in the actual PDF",
      "checks a portrait A4 second page in the actual PDF",
      "preserves the released PDF reference when the release is named released.tex",
      "rejects a body-size marker that overstates the rendered body font",
      "ignores invisible text when enforcing the rendered body font floor",
      "rejects vertical overflow from an isolated build",
      "refuses labels hidden in an inactive TeX conditional",
    ],
  ],
  [
    journeySuite,
    [
      "compiles seed templates without executing host startup files",
      "reports latexmk stderr when a seed template fails compilation",
      journeyTest,
    ],
  ],
] as const;

export default async function* reportWorkflowTests(
  events: AsyncIterable<TestEvent>,
) {
  const required = process.env.ACADEMIC_OS_REQUIRE_TEST_TEX === "1";
  const recorderOnly = process.env.ACADEMIC_OS_TEST_RECORDER_ONLY === "1";
  const pending = new Map<string, Set<string>>(
    requiredTexTests
      .filter(
        ([file]) =>
          !recorderOnly || (file !== journeySuite && file !== artifactSuite),
      )
      .map(([file, tests]) => [file, new Set(tests)]),
  );
  let passedTest = false;
  let journeyLine: number | undefined;
  const receipts = new Map<number, string[]>();
  let failureLog: string | undefined;
  yield* Readable.from(events)
    .map((event: TestEvent) => {
      if (
        event.type !== "test:pass" &&
        event.type !== "test:fail" &&
        event.type !== "test:diagnostic"
      )
        return event;
      const file =
        event.data.file === undefined
          ? ""
          : relative(process.cwd(), event.data.file).split(sep).join("/");
      if (event.type === "test:pass" || event.type === "test:fail") {
        const { skip, todo, name, line } = event.data;
        if (skip !== undefined || todo !== undefined) {
          if (required && pending.has(file)) {
            process.stderr.write(
              `Required TeX assertion did not run: ${name}\n`,
            );
            process.exitCode = 1;
          }
        } else if (event.type === "test:fail") {
          process.exitCode = 1;
        } else if (event.data.details.type === "test") {
          // Node reports test files with no tests as successful tests named after their paths.
          if (
            event.data.file !== undefined &&
            resolve(name) !== event.data.file
          )
            passedTest = true;
          pending.get(file)?.delete(name);
          if (file === journeySuite && name === journeyTest) journeyLine = line;
        }
      } else if (file === journeySuite) {
        const { line, message } = event.data;
        if (line !== undefined && message.startsWith(journeyReceiptLabel)) {
          const paths = receipts.get(line) ?? [];
          paths.push(message.slice(journeyReceiptLabel.length));
          receipts.set(line, paths);
        }
        if (message.startsWith(journeyFailureLabel)) failureLog = message;
      }
      return event;
    })
    .compose(spec());
  if (!passedTest) {
    process.stderr.write("No verification tests completed successfully.\n");
    process.exitCode = 1;
  }
  if (failureLog !== undefined) yield `${failureLog}\n`;
  const paths =
    journeyLine === undefined ? [] : (receipts.get(journeyLine) ?? []);
  const receiptPath = paths.length === 1 ? paths[0] : undefined;
  if (!required) {
    if (receiptPath !== undefined)
      yield `${journeyReceiptLabel}${receiptPath}\n`;
    return;
  }
  for (const [file, tests] of pending) {
    for (const name of tests) {
      process.stderr.write(`Missing passing TeX assertion: ${file}: ${name}\n`);
      process.exitCode = 1;
    }
  }
  if (recorderOnly) return;
  const root = process.env.ACADEMIC_OS_TEST_JOURNEY_ROOT;
  try {
    for (const name of cheatsheetExecutables) {
      const path = requireCheatsheetExecutable(name);
      if (!(await stat(path)).isFile())
        throw new Error(
          `Selected cheatsheet executable is not a file: ${name}.`,
        );
    }
    if (root === undefined || receiptPath !== join(root, journeyReceiptName))
      throw new Error("Missing receipt from the current Teaching run.");
    await verifyJourneyReceipt(root);
    yield `${journeyReceiptLabel}${receiptPath}\n`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(
      `Required synthetic cheatsheet journey evidence is missing or invalid: ${message}\n`,
    );
    process.exitCode = 1;
  }
}
