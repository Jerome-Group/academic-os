import { Readable } from "node:stream";
import { spec, type TestEvent } from "node:test/reporters";

const requiredTexSuite =
  /(?:cheatsheet[\\/](?:authoring-package|portable-release)|seed-templates[\\/]compilation-startup)\.test\.js$/u;

export default async function* reportWorkflowTests(
  events: AsyncIterable<TestEvent>,
) {
  yield* Readable.from(events)
    .map((event: TestEvent) => {
      if (event.type === "test:fail" && !event.data.skip && !event.data.todo)
        process.exitCode = 1;
      if (
        (event.type === "test:pass" || event.type === "test:fail") &&
        (event.data.skip || event.data.todo) &&
        process.env.ACADEMIC_OS_REQUIRE_TEST_TEX === "1" &&
        requiredTexSuite.test(event.data.file ?? "")
      ) {
        process.stderr.write(
          `Required TeX assertion did not run: ${event.data.name}\n`,
        );
        process.exitCode = 1;
      }
      return event;
    })
    .compose(spec());
}
