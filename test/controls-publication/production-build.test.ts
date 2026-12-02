import assert from "node:assert/strict";
import { it } from "node:test";
import { publicationRelease } from "../../src/controls-publication/release.js";

it("binds the complete ordinary production build", {
  skip: process.platform !== "darwin",
}, async () => {
  assert.match(await publicationRelease(), /^[a-f0-9]{64}$/u);
});
