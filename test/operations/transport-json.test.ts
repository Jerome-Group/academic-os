import assert from "node:assert/strict";
import { it } from "node:test";
import { parseTransportJson } from "../../src/operations/parse-transport-json.js";
import { moduleVerificationCompileToolName } from "../../src/module-verification/tool-name.js";

const parsed = (source: string) => parseTransportJson(Buffer.from(source));
const request = (number: string, name = moduleVerificationCompileToolName) =>
  `{"params":{"name":"${name}","arguments":{"snapshot":{"byteLength":${number}}}},"method":"tools/call","jsonrpc":"2.0","id":1.5}`;

it("keeps the JSON-RPC ID while enforcing raw integer literals for verification", () => {
  assert.deepEqual(parsed(request("42")), JSON.parse(request("42")));
  for (const invalid of ["42.0", "42e0", "-0", "9007199254740992"])
    assert.throws(
      () => parsed(request(invalid)),
      /strict verification parameters/u,
    );
  assert.deepEqual(
    parsed(request("42.0", "other_operation")),
    JSON.parse(request("42.0", "other_operation")),
  );
});

it("refuses repeated decoded object keys", () => {
  assert.throws(
    () => parsed('{"params":{"input":1,"inp\\u0075t":2}}'),
    /Duplicate JSON object key/u,
  );
});
