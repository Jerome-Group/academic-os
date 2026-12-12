import assert from "node:assert/strict";
import { it } from "node:test";
import { parseTransportJson } from "../../src/operations/parse-transport-json.js";

const parsed = (source: string) => parseTransportJson(Buffer.from(source));
it("refuses repeated decoded object keys", () => {
  assert.throws(
    () => parsed('{"params":{"input":1,"inp\\u0075t":2}}'),
    /Duplicate JSON object key/u,
  );
});
