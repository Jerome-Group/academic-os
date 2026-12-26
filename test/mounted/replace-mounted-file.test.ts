import assert from "node:assert/strict";
import {
  type FileHandle,
  lstat,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, describe, it } from "node:test";

import { sha256 } from "../../src/checksum.js";
import {
  assertNoMountedPublication,
  mountedPublicationPaths,
  publishMountedFile,
} from "../../src/mounted/replace-mounted-file.js";
import { compileNativeRename, identity } from "../../src/native-rename.js";

const temporaryRoots: string[] = [];
const openedDirectories: FileHandle[] = [];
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
    openedDirectories.splice(0).map((directory) => directory.close()),
  );
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

async function publication(original: string | null) {
  const root = await mkdtemp(join(tmpdir(), "academic-os-mounted-write-"));
  temporaryRoots.push(root);
  const path = join(root, "AGENTS.md");
  if (original !== null) await writeFile(path, original);
  const recoveryPath = await realpath(
    await mkdtemp(join(tmpdir(), "academic-os-mounted-recovery-")),
  );
  temporaryRoots.push(recoveryPath);
  const directory = await open(recoveryPath, "r");
  openedDirectories.push(directory);
  const recovery = {
    path: recoveryPath,
    directory,
    root: identity(await directory.stat({ bigint: true })),
  };
  const paths = mountedPublicationPaths(path, recoveryPath);
  assert.ok(paths.retained);
  return {
    root,
    binary,
    path,
    paths: { ...paths, retained: paths.retained },
    recovery,
    contents: "after\n",
    expectedSha256: original === null ? null : sha256(original),
    readContents: () => readFile(path, "utf8").catch(() => undefined),
  };
}

describe("publishMountedFile", () => {
  it("retains edits through the displaced inode after publication and cleanup", async () => {
    const input = await publication("before\n");
    const editor = await open(input.path, "r+");
    try {
      const original = identity(await editor.stat({ bigint: true }));
      assert.deepEqual(await publishMountedFile(input), { kind: "published" });
      assert.equal(await readFile(input.paths.retained, "utf8"), "before\n");
      assert.deepEqual(
        identity(await lstat(input.paths.retained, { bigint: true })),
        original,
      );
      await editor.write("late edit\n", 0);
      await editor.sync();
    } finally {
      await editor.close();
    }
    assert.equal(await readFile(input.paths.retained, "utf8"), "late edit\n");
    assert.equal(await readFile(input.path, "utf8"), "after\n");
    assert.deepEqual(await readdir(input.root), ["AGENTS.md"]);
  });

  it("holds the displaced inode when the private retention name is taken", async () => {
    const input = await publication("before\n");
    await writeFile(input.paths.retained, "private preexisting bytes");
    const result = await publishMountedFile(input);
    assert.equal(result.kind, "unconfirmed");
    assert.match(result.evidence, /retention refused during syscall/u);
    assert.equal(
      await readFile(input.paths.retained, "utf8"),
      "private preexisting bytes",
    );
    assert.equal(await readFile(input.paths.capture, "utf8"), "before\n");
    assert.equal(await readFile(input.path, "utf8"), "after\n");
    await assert.rejects(
      assertNoMountedPublication(input.path),
      /active or interrupted/u,
    );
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
