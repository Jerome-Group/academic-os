import { Readable } from "node:stream";
import { spec, type TestEvent } from "node:test/reporters";

export default async function* reportWorkflowTests(
  events: AsyncIterable<TestEvent>,
) {
  yield* Readable.from(events)
    .map((event: TestEvent) => {
      if (event.type === "test:fail" && !event.data.skip && !event.data.todo)
        process.exitCode = 1;
      return event;
    })
    .compose(spec());
}
