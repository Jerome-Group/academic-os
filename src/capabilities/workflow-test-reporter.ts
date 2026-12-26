import { lstat, readFile } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import { Readable } from "node:stream";
import { spec, type TestEvent } from "node:test/reporters";

const journeySuite = "dist/test/seed-templates/compilation-startup.test.js";
const journeyTest =
  "runs the synthetic cheatsheet journey without executing host startup files";
const receiptLabel = "Synthetic cheatsheet journey evidence: ";
const failureLabel = "Synthetic cheatsheet journey failed: ";

const requiredTexTests = [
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
      .filter(([file]) => !recorderOnly || file !== journeySuite)
      .map(([file, tests]) => [file, new Set(tests)]),
  );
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
        if (skip || todo) {
          if (required && pending.has(file)) {
            process.stderr.write(
              `Required TeX assertion did not run: ${name}\n`,
            );
            process.exitCode = 1;
          }
        } else if (event.type === "test:fail") {
          process.exitCode = 1;
        } else if (event.data.details.type === "test") {
          pending.get(file)?.delete(name);
          if (file === journeySuite && name === journeyTest) journeyLine = line;
        }
      } else if (file === journeySuite) {
        const { line, message } = event.data;
        if (line !== undefined && message.startsWith(receiptLabel)) {
          const paths = receipts.get(line) ?? [];
          paths.push(message.slice(receiptLabel.length));
          receipts.set(line, paths);
        }
        if (message.startsWith(failureLabel)) failureLog = message;
      }
      return event;
    })
    .compose(spec());
  if (failureLog !== undefined) yield `${failureLog}\n`;
  const paths =
    journeyLine === undefined ? [] : (receipts.get(journeyLine) ?? []);
  const receiptPath = paths.length === 1 ? paths[0] : undefined;
  if (receiptPath !== undefined) yield `${receiptLabel}${receiptPath}\n`;
  if (!required) return;
  for (const [file, tests] of pending) {
    for (const name of tests) {
      process.stderr.write(`Missing passing TeX assertion: ${file}: ${name}\n`);
      process.exitCode = 1;
    }
  }
  if (!recorderOnly && !(await readableJourneyReceipt(receiptPath))) {
    process.stderr.write(
      "Required synthetic cheatsheet journey receipt is missing or invalid.\n",
    );
    process.exitCode = 1;
  }
}

async function readableJourneyReceipt(path: string | undefined) {
  if (path === undefined || !isAbsolute(path)) return false;
  try {
    const file = await lstat(path);
    if (!file.isFile() || file.size > 256 * 1024) return false;
    const receipt = JSON.parse(await readFile(path, "utf8"));
    const digest = /^[a-f0-9]{64}$/u;
    return (
      receipt.status === "passed" &&
      [receipt.layoutProfiles.openBook, receipt.layoutProfiles.dense].every(
        ({ pdfSha256 }) =>
          typeof pdfSha256 === "string" && digest.test(pdfSha256),
      )
    );
  } catch {
    return false;
  }
}
