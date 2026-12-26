import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, describe, it } from "node:test";

import { sha256 } from "../../src/checksum.js";
import {
  assertNoMountedPublication,
  mountedPublicationPaths,
  publishMountedFile,
} from "../../src/mounted/replace-mounted-file.js";
import { compileNativeRename } from "../../src/native-rename.js";

const temporaryRoots: string[] = [];
let runtime: string;
let binary: string;

before(async () => {
  runtime = await mkdtemp(join(tmpdir(), "academic-os-mounted-runtime-"));
  binary = await compileNativeRename(runtime);
});

after(async () => {
  await rm(runtime, { recursive: true, force: true });
});

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

async function publication(original: string | null) {
  const root = await mkdtemp(join(tmpdir(), "academic-os-mounted-write-"));
  temporaryRoots.push(root);
  const path = join(root, "AGENTS.md");
  if (original !== null) await writeFile(path, original);
  const paths = mountedPublicationPaths(path);
  return {
    root,
    binary,
    path,
    paths,
    contents: "after\n",
    expectedSha256: original === null ? null : sha256(original),
    readContents: () => readFile(path, "utf8").catch(() => undefined),
  };
}

describe("publishMountedFile", () => {
  it("replaces the expected bytes and clears recovery files", async () => {
    const input = await publication("before\n");
    assert.deepEqual(await publishMountedFile(input), { kind: "published" });
    assert.equal(await readFile(input.path, "utf8"), "after\n");
    assert.deepEqual(await readdir(input.root), ["AGENTS.md"]);
  });

  it("refuses a copy changed before staging", async () => {
    const input = await publication("before\n");
    await writeFile(input.path, "changed before staging\n");
    const result = await publishMountedFile(input);
    assert.equal(result.kind, "refused");
    assert.match(result.evidence, /changed after it was read/u);
    assert.equal(
      await readFile(input.path, "utf8"),
      "changed before staging\n",
    );
    assert.deepEqual(await readdir(input.root), ["AGENTS.md"]);
  });

  it("refuses a copy changed while staging", async () => {
    const input = await publication("before\n");
    let reads = 0;
    const result = await publishMountedFile({
      ...input,
      readContents: async () => {
        if (++reads === 2)
          await writeFile(input.path, "changed while staging\n");
        return await input.readContents();
      },
    });
    assert.equal(result.kind, "refused");
    assert.match(result.evidence, /changed while its replacement was staged/u);
    assert.equal(await readFile(input.path, "utf8"), "changed while staging\n");
    assert.deepEqual(await readdir(input.root), ["AGENTS.md"]);
  });

  it("retains an in-place edit made after the final source observation", async () => {
    const input = await publication("before\n");
    const competing = Buffer.from([
      0xef,
      0xbb,
      0xbf,
      ...Buffer.from("late copy\r\n"),
    ]);
    let reads = 0;
    const result = await publishMountedFile({
      ...input,
      readContents: async () => {
        const observed = await input.readContents();
        if (++reads === 2) await writeFile(input.path, competing);
        return observed;
      },
    });
    assert.equal(result.kind, "unconfirmed");
    assert.match(
      result.evidence,
      /the displaced copy changed during publication/u,
    );
    assert.equal(await readFile(input.path, "utf8"), "after\n");
    assert.deepEqual(await readFile(input.paths.capture), competing);
    await assert.rejects(
      assertNoMountedPublication(input.path),
      /active or interrupted/u,
    );
    const retry = await publishMountedFile(input);
    assert.equal(retry.kind, "refused");
    assert.deepEqual(await readFile(input.paths.capture), competing);
  });

  it("publishes all staged bytes exclusively at a free name", async () => {
    const input = await publication(null);
    assert.deepEqual(await publishMountedFile(input), { kind: "published" });
    assert.equal(await readFile(input.path, "utf8"), "after\n");
    assert.deepEqual(await readdir(input.root), ["AGENTS.md"]);
  });

  it("retains a name taken after the final source observation", async () => {
    const input = await publication(null);
    let reads = 0;
    const result = await publishMountedFile({
      ...input,
      readContents: async () => {
        const observed = await input.readContents();
        if (++reads === 2) await writeFile(input.path, "arrived first\n");
        return observed;
      },
    });
    assert.equal(result.kind, "refused");
    assert.match(result.evidence, /the name was taken/u);
    assert.equal(await readFile(input.path, "utf8"), "arrived first\n");
    assert.deepEqual(await readdir(input.root), ["AGENTS.md"]);
  });

  it("preserves incomplete staging without creating the destination on retry", async () => {
    const input = await publication(null);
    await writeFile(input.paths.marker, "");
    await writeFile(input.paths.capture, "part");
    const result = await publishMountedFile(input);
    assert.equal(result.kind, "refused");
    assert.match(result.evidence, /active or interrupted/u);
    assert.equal(await input.readContents(), undefined);
    assert.equal(await readFile(input.paths.capture, "utf8"), "part");
  });
});
