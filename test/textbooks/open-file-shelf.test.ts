import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  createFileShelfIndexReader,
  openFileShelf,
} from "../../src/textbooks/index.js";

import {
  appendShelfRun,
  readShelfRuns,
} from "../../src/textbooks/shelf-run-journal.js";

const roots: string[] = [];
const final = "Linear Algebra 4e Axler.pdf";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("the sole file Shelf mutation owner", () => {
  it("previews without private or mounted writes", async () => {
    const fixture = await shelfFixture();
    const shelf = await openFileShelf(fixture);
    const report = await shelf.catchUp({ mode: "preview" });
    assert.equal(report.outcome, "previewed");
    assert.deepEqual(await readdir(fixture.stateRoot), []);
    assert.deepEqual(await readdir(fixture.shelfRoot), [final]);
  });

  it("requires actual native exclusive/exchange/directory sync before publishing the index", async () => {
    assert.ok(
      ["darwin", "linux"].includes(process.platform),
      "Native Shelf verification must execute on Darwin or Linux.",
    );
    const fixture = await shelfFixture();
    const shelf = await openFileShelf(fixture);
    const report = await shelf.catchUp({ mode: "apply" });
    assert.equal(report.outcome, "caught-up", JSON.stringify(report));
    assert.equal(report.index, "written");
    assert.deepEqual(report.mutation?.captures, []);
    assert.deepEqual(await readdir(join(fixture.stateRoot, "shelf-runs")), []);
    assert.equal(
      await readFile(join(fixture.shelfRoot, final), "utf8"),
      "book",
    );
    assert.equal(
      (await createFileShelfIndexReader(fixture.shelfRoot).read()).books.Axler
        ?.sha256,
      hash("book"),
    );
    assert.equal(
      (await readdir(fixture.shelfRoot)).some((name) => name.includes("probe")),
      false,
    );
    const mutation = report.mutation;
    assert.ok(mutation?.runId);
    assert.equal(
      (await shelf.reconcile({ runId: mutation.runId })).state,
      "applied",
    );
    const completed = (await readShelfRuns(mutation.journal)).get(
      mutation.runId,
    );
    assert.ok(completed);
    const legacyId = randomUUID();
    const oldName = "Original filename.pdf";
    await appendShelfRun(mutation.journal, {
      ...completed,
      runId: legacyId,
      operation: "migrate",
      listing: [oldName],
      probe: `.legacy-probe-${legacyId}`,
      books: completed.books.map((book) => ({
        ...book,
        row: { ...book.row, source: oldName },
      })),
    });
    assert.equal((await shelf.reconcile({ runId: legacyId })).state, "applied");
    assert.equal((await readdir(fixture.shelfRoot)).includes(oldName), false);
    await writeFile(
      join(fixture.shelfRoot, "00 Index.yaml"),
      `${await readFile(join(fixture.shelfRoot, "00 Index.yaml"), "utf8")}owner: retained\n`,
    );
    const retry = await shelf.catchUp({ mode: "apply" });
    assert.equal(retry.outcome, "caught-up", JSON.stringify(retry));
    assert.equal(retry.index, "not-written");
    assert.match(
      await readFile(join(fixture.shelfRoot, "00 Index.yaml"), "utf8"),
      /owner: retained/u,
    );
  });

  it("preserves one original generation and later writes through its old descriptor", async () => {
    const fixture = await shelfFixture();
    const original = "# Owner comment\nowner: extra\nbooks: {}\n";
    const path = join(fixture.shelfRoot, "00 Index.yaml");
    await writeFile(path, original);
    const old = await open(path, "a");
    try {
      const report = await (await openFileShelf(fixture)).catchUp({
        mode: "apply",
      });
      assert.equal(report.outcome, "caught-up", JSON.stringify(report));
      const capture = report.mutation?.captures[0];
      assert.ok(capture);
      assert.equal(await readFile(capture, "utf8"), original);
      await old.writeFile("late: old-descriptor\n");
      await old.sync();
      assert.equal(
        await readFile(capture, "utf8"),
        `${original}late: old-descriptor\n`,
      );
      assert.match(await readFile(path, "utf8"), /owner: extra/u);
      assert.doesNotMatch(await readFile(path, "utf8"), /late:/u);
    } finally {
      await old.close();
    }
  });

  for (const kind of ["directory", "symlink", "invalid-utf8", "invalid-yaml"]) {
    it(`rejects a ${kind} canonical index before publication`, async () => {
      const fixture = await shelfFixture();
      const index = join(fixture.shelfRoot, "00 Index.yaml");
      const target = join(fixture.shelfRoot, final);
      const bytes =
        kind === "invalid-utf8" ? Buffer.from([0xff]) : Buffer.from("books: [");
      if (kind === "directory") await mkdir(index);
      else if (kind === "symlink") await symlink(target, index);
      else await writeFile(index, bytes);
      const original = await lstat(index, { bigint: true });
      const expected =
        kind === "invalid-utf8"
          ? { name: "TypeError", code: "ERR_ENCODING_INVALID_ENCODED_DATA" }
          : kind === "invalid-yaml"
            ? {
                name: "OperationalError",
                code: "operational-failure",
                message:
                  "The shelf's 00 Index.yaml is not a readable Shelf index.",
              }
            : { message: `Shelf file is not ordinary: ${index}.` };
      await assert.rejects(
        (await openFileShelf(fixture)).catchUp({ mode: "apply" }),
        expected,
      );
      const retained = await lstat(index, { bigint: true });
      assert.equal(retained.ino, original.ino);
      assert.equal(retained.dev, original.dev);
      if (kind === "directory") assert.ok(retained.isDirectory());
      else if (kind === "symlink") assert.equal(await readlink(index), target);
      else assert.deepEqual(await readFile(index), bytes);
      assert.equal(
        await readFile(join(fixture.shelfRoot, final), "utf8"),
        "book",
      );
    });
  }

  it("exposes readers and requests, with no unowned writer or executable plan API", async () => {
    const api = await import("../../src/textbooks/index.js");
    for (const name of [
      "createFileShelfRenamer",
      "createFileShelfIndexStore",
      "createFileShelfMigrationJournal",
      "executeShelfMigration",
      "planShelfMigration",
      "planShelfSweep",
      "readShelfReviewSheet",
      "executeShelfCatchUp",
    ])
      assert.equal(name in api, false, name);
  });
});

async function shelfFixture() {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "academic-os-shelf-owner-")),
  );
  roots.push(root);
  const shelfRoot = join(root, "shelf");
  const stateRoot = join(root, "state");
  await mkdir(shelfRoot);
  await mkdir(stateRoot);
  await writeFile(join(shelfRoot, final), "book");
  return { shelfRoot, stateRoot };
}
