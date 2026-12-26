import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

import { ensureMaterialized } from "../../src/mounted/ensure-materialized.js";

it("fails closed when a later entry in the same Darwin probe disappears", {
  skip: process.platform !== "darwin",
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "seed-materialization-"));
  const child = join(root, "nested (project) !\nfolder");
  try {
    await mkdir(child);
    await ensureMaterialized([root, child], "entry");
    await rm(child, { recursive: true });
    await assert.rejects(ensureMaterialized([root, child], "entry"), {
      code: "unsafe-inventory",
    });
  } finally {
    await rm(root, { recursive: true });
  }
});
