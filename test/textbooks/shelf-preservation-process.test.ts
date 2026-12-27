import assert from "node:assert/strict";
import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  createFileShelfIndexReader,
  openFileShelf,
} from "../../src/textbooks/index.js";
import {
  compileShelfInterposer,
  latestShelfRun,
  releaseShelfBarrier,
  type ShelfProcessFixture,
  shelfBook,
  shelfProcessFixture,
  startShelfProcess,
  waitShelfBarrier,
} from "../support/shelf-process-fixture.js";

const fixtures: ShelfProcessFixture[] = [];
afterEach(async () => {
  await Promise.all(
    fixtures
      .splice(0)
      .map((fixture) => rm(fixture.root, { recursive: true, force: true })),
  );
});
async function fixture(input: Parameters<typeof shelfProcessFixture>[0] = {}) {
  const result = await shelfProcessFixture(input);
  fixtures.push(result);
  return result;
}

describe("real Shelf processes and native boundaries", () => {
  it("contends across cold canonical aliases and retry preserves both entries and Owner nodes", async () => {
    const f = await fixture({ existingIndex: true });
    const first = startShelfProcess(f, { phase: "started" });
    await waitShelfBarrier(f);
    await symlink(f.shelfRoot, join(f.root, "shelf-alias"));
    await symlink(f.stateRoot, join(f.root, "state-alias"));
    const request = JSON.parse(await readFile(f.request, "utf8"));
    await writeFile(
      f.request,
      JSON.stringify({
        ...request,
        shelfRoot: join(f.root, "shelf-alias"),
        stateRoot: join(f.root, "state-alias"),
      }),
    );
    const contender = await startShelfProcess(f).finished;
    assert.equal(contender.code, 0, contender.stderr);
    assert.equal(JSON.parse(contender.stdout).outcome, "refused");
    assert.match(
      JSON.parse(contender.stdout).mutation.reasons.join(" "),
      /Another invocation owns/u,
    );
    assert.equal(
      await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
      "# Owner\nowner: retained\nbooks: {}\n",
    );
    await releaseShelfBarrier(f);
    const completed = await first.finished;
    assert.equal(completed.code, 0, completed.stderr);
    assert.equal(
      JSON.parse(completed.stdout).outcome,
      "caught-up",
      completed.stdout,
    );
    await writeFile(
      join(f.shelfRoot, "Analysis I Tao.pdf"),
      "second approved book",
    );
    const retry = await startShelfProcess(f).finished;
    assert.equal(retry.code, 0, retry.stderr);
    assert.equal(JSON.parse(retry.stdout).outcome, "caught-up", retry.stdout);
    assert.deepEqual(
      Object.keys(
        (await createFileShelfIndexReader(f.shelfRoot).read()).books,
      ).sort(),
      ["Axler", "Tao"],
    );
    assert.match(
      await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
      /# Owner\nowner: retained/u,
    );
  });

  it("negative control proves ordinary index replacement destroys a late edit and leaves no captured original", async () => {
    const f = await fixture({ existingIndex: true });
    const library = await compileShelfInterposer(f.root);
    const process = startShelfProcess(f, {
      interposer: library,
      target: "00 Index.yaml",
      unsafe: true,
    });
    await waitShelfBarrier(f);
    await writeFile(
      join(f.shelfRoot, "00 Index.yaml"),
      "late: destroyed-by-control\nbooks: {}\n",
    );
    await releaseShelfBarrier(f);
    const result = await process.finished;
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partial", result.stderr);
    assert.doesNotMatch(
      await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
      /destroyed-by-control/u,
    );
    const run = await latestShelfRun(f);
    const capture = join(f.shelfRoot, run.proposal);
    assert.deepEqual(report.mutation.captures, [capture]);
    await assert.rejects(readFile(capture), { code: "ENOENT" });
  });

  it("rechecks catch-up bytes after planning and withholds stale hashes", async () => {
    const f = await fixture();
    const process = startShelfProcess(f, { phase: "started" });
    await waitShelfBarrier(f);
    await writeFile(join(f.shelfRoot, shelfBook), "changed catch-up bytes");
    await releaseShelfBarrier(f);
    const result = await process.finished;
    assert.equal(JSON.parse(result.stdout).outcome, "partial", result.stderr);
    assert.equal((await readdir(f.shelfRoot)).includes("00 Index.yaml"), false);
    assert.equal(
      await readFile(join(f.shelfRoot, shelfBook), "utf8"),
      "changed catch-up bytes",
    );
  });

  it("compares the exact planned listing with a new arrival before creating any mounted metadata", async () => {
    const f = await fixture();
    const process = startShelfProcess(f, {
      phase: "after-plan-read",
      target: shelfBook,
    });
    await waitShelfBarrier(f);
    await writeFile(
      join(f.shelfRoot, "Analysis I Tao.pdf"),
      "newly arriving book",
    );
    await releaseShelfBarrier(f);
    const result = await process.finished;
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "refused", result.stderr);
    assert.equal(report.index, "not-written");
    assert.deepEqual(
      (await readdir(f.shelfRoot)).sort(),
      ["Analysis I Tao.pdf", shelfBook].sort(),
    );
  });

  for (const edit of ["in-place", "atomic", "old-descriptor"]) {
    it(`retains a late ${edit} Owner edit and reports published-unconfirmed`, async () => {
      const f = await fixture({ existingIndex: true });
      const library = await compileShelfInterposer(f.root);
      const descriptor = await open(join(f.shelfRoot, "00 Index.yaml"), "a");
      try {
        const process = startShelfProcess(
          f,
          edit === "old-descriptor"
            ? { phase: "after-exchange" }
            : { interposer: library, target: "00 Index.yaml" },
        );
        await waitShelfBarrier(f);
        const late = "# Late Owner\nlate: preserved\nbooks: {}\n";
        if (edit === "in-place")
          await writeFile(join(f.shelfRoot, "00 Index.yaml"), late);
        else if (edit === "atomic") {
          await writeFile(join(f.root, "replacement.yaml"), late);
          await rename(
            join(f.root, "replacement.yaml"),
            join(f.shelfRoot, "00 Index.yaml"),
          );
        } else {
          await descriptor.writeFile("late: preserved\n");
          await descriptor.sync();
        }
        await releaseShelfBarrier(f);
        const result = await process.finished;
        const report = JSON.parse(result.stdout);
        assert.equal(report.outcome, "partial", result.stderr);
        assert.equal(report.index, "published-unconfirmed");
        const capture = report.mutation.captures[0];
        assert.ok(typeof capture === "string");
        assert.match(await readFile(capture, "utf8"), /late: preserved/u);
        assert.match(
          await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
          /Axler:/u,
        );
        assert.doesNotMatch(
          await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
          /late:/u,
        );
        const fresh = await startShelfProcess(f).finished;
        assert.equal(JSON.parse(fresh.stdout).outcome, "refused", fresh.stderr);
        assert.match(await readFile(capture, "utf8"), /late: preserved/u);
      } finally {
        await descriptor.close();
      }
    });
  }

  it("exclusively publishes a missing index without clobbering an arriving canonical file", async () => {
    const f = await fixture();
    const library = await compileShelfInterposer(f.root);
    const process = startShelfProcess(f, {
      interposer: library,
      target: "00 Index.yaml",
    });
    await waitShelfBarrier(f);
    await writeFile(
      join(f.shelfRoot, "00 Index.yaml"),
      "foreign: arrival\nbooks: {}\n",
    );
    await releaseShelfBarrier(f);
    const result = await process.finished;
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partial", result.stderr);
    assert.equal(
      await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
      "foreign: arrival\nbooks: {}\n",
    );
    assert.match(
      await readFile(report.mutation.captures[0], "utf8"),
      /Axler:/u,
    );
  });

  it("reports proposal substitution after native identity checks as partial", async () => {
    const f = await fixture({ existingIndex: true });
    const library = await compileShelfInterposer(f.root);
    const process = startShelfProcess(f, {
      interposer: library,
      target: "00 Index.yaml",
    });
    await waitShelfBarrier(f);
    const run = await latestShelfRun(f);
    await rename(
      join(f.shelfRoot, run.proposal),
      join(f.root, "approved-proposal.yaml"),
    );
    await writeFile(join(f.shelfRoot, run.proposal), "foreign: proposal\n");
    await releaseShelfBarrier(f);
    const result = await process.finished;
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partial", result.stderr);
    assert.equal(
      await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
      "foreign: proposal\n",
    );
    assert.match(
      await readFile(join(f.shelfRoot, run.proposal), "utf8"),
      /owner: retained/u,
    );
    assert.match(
      await readFile(join(f.root, "approved-proposal.yaml"), "utf8"),
      /Axler:/u,
    );
  });

  it("pins proposal identity and intended bytes from the writer descriptor before pathname observation", async () => {
    const f = await fixture({ existingIndex: true });
    const process = startShelfProcess(f, { phase: "after-proposal-write" });
    await waitShelfBarrier(f);
    const run = await latestShelfRun(f);
    await rename(
      join(f.shelfRoot, run.proposal),
      join(f.root, "approved-proposal.yaml"),
    );
    await writeFile(
      join(f.shelfRoot, run.proposal),
      "owner: foreign-proposal\nbooks: {}\n",
    );
    await releaseShelfBarrier(f);
    const result = await process.finished;
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partial", result.stderr);
    assert.equal(report.index, "not-written");
    assert.equal(
      await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
      "# Owner\nowner: retained\nbooks: {}\n",
    );
    assert.equal(
      await readFile(join(f.shelfRoot, run.proposal), "utf8"),
      "owner: foreign-proposal\nbooks: {}\n",
    );
    assert.match(
      await readFile(join(f.root, "approved-proposal.yaml"), "utf8"),
      /Axler:/u,
    );
  });

  it("never adopts a substituted probe file as owned cleanup material", async () => {
    const f = await fixture();
    const process = startShelfProcess(f, { phase: "after-probe-write" });
    await waitShelfBarrier(f);
    const run = await latestShelfRun(f);
    const probe = join(
      f.shelfRoot,
      `.academic-os-shelf-probe-${run.runId}`,
      "a",
    );
    await rename(probe, join(f.root, "owned-probe-original"));
    await writeFile(probe, "foreign probe bytes");
    await releaseShelfBarrier(f);
    const result = await process.finished;
    assert.equal(JSON.parse(result.stdout).outcome, "partial", result.stderr);
    assert.equal(await readFile(probe, "utf8"), "foreign probe bytes");
    assert.equal(
      await readFile(join(f.shelfRoot, shelfBook), "utf8"),
      "approved book",
    );
    assert.equal((await readdir(f.shelfRoot)).includes("00 Index.yaml"), false);
  });

  it("pins index publication to the opened root and reports pathname replacement drift", async () => {
    const f = await fixture();
    const library = await compileShelfInterposer(f.root);
    const process = startShelfProcess(f, {
      interposer: library,
      target: "00 Index.yaml",
    });
    await waitShelfBarrier(f);
    await rename(f.shelfRoot, join(f.root, "moved-shelf"));
    await mkdir(f.shelfRoot);
    await writeFile(join(f.shelfRoot, "foreign.pdf"), "replacement root bytes");
    await releaseShelfBarrier(f);
    const result = await process.finished;
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partial", result.stderr);
    assert.equal(
      await readFile(join(f.root, "moved-shelf", shelfBook), "utf8"),
      "approved book",
    );
    assert.equal(
      await readFile(join(f.shelfRoot, "foreign.pdf"), "utf8"),
      "replacement root bytes",
    );
    assert.match(
      await readFile(join(f.root, "moved-shelf", "00 Index.yaml"), "utf8"),
      /Axler:/u,
    );
    await assert.rejects(readFile(join(f.shelfRoot, "00 Index.yaml")), {
      code: "ENOENT",
    });
    assert.match(
      JSON.stringify(report.mutation.recovery),
      /root identity changed/u,
    );
  });

  for (const fault of [
    "receipt",
    "readback",
    "missing",
    "malformed",
    "duplicate",
    "version",
    "native-sync",
    "native-signal",
  ]) {
    it(`reconciles ${fault} failure without a second exchange`, async () => {
      const f = await fixture({ existingIndex: true });
      const library = fault.startsWith("native-")
        ? await compileShelfInterposer(f.root)
        : undefined;
      if (library !== undefined) await releaseShelfBarrier(f);
      const result = await startShelfProcess(f, {
        fault,
        ...(library === undefined
          ? {}
          : { interposer: library, target: "00 Index.yaml" }),
      }).finished;
      const report = JSON.parse(result.stdout);
      assert.equal(report.outcome, "partial", result.stderr);
      const capture = report.mutation.captures[0];
      assert.ok(typeof capture === "string");
      const originalIdentity = await lstat(capture, { bigint: true });
      const shelf = await openFileShelf(f);
      const run = await latestShelfRun(f);
      assert.equal(
        (await shelf.reconcile({ runId: run.runId })).state,
        "applied",
      );
      const retry = await startShelfProcess(f).finished;
      assert.equal(JSON.parse(retry.stdout).outcome, "caught-up", retry.stderr);
      assert.equal(JSON.parse(retry.stdout).index, "not-written");
      assert.equal(
        (await lstat(capture, { bigint: true })).ino,
        originalIdentity.ino,
      );
      assert.match(await readFile(capture, "utf8"), /owner: retained/u);
    });
  }

  it("observes a timed-out helper's exact unapplied pair before a fresh owned retry", async () => {
    const f = await fixture({ existingIndex: true });
    const library = await compileShelfInterposer(f.root);
    const process = startShelfProcess(f, {
      interposer: library,
      target: "00 Index.yaml",
    });
    await waitShelfBarrier(f);
    const result = await process.finished;
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partial", result.stderr);
    assert.equal(report.index, "not-written");
    const run = await latestShelfRun(f);
    assert.equal(
      (await (await openFileShelf(f)).reconcile({ runId: run.runId })).state,
      "unapplied",
    );
    const proposal = await readFile(join(f.shelfRoot, run.proposal), "utf8");
    const retry = await startShelfProcess(f).finished;
    assert.equal(JSON.parse(retry.stdout).outcome, "caught-up", retry.stderr);
    assert.equal(
      await readFile(join(f.shelfRoot, run.proposal), "utf8"),
      proposal,
    );
  });

  it("releases only matching native artifacts and preserves an unrelated sidecar", async () => {
    const f = await fixture({ existingIndex: true });
    const process = startShelfProcess(f, { phase: "started" });
    await waitShelfBarrier(f);
    const { runId } = await latestShelfRun(f);
    const runtime = join(f.stateRoot, "shelf-runs", runId);
    const sidecar = join(runtime, "owner-evidence.txt");
    const before = await lstat(runtime, { bigint: true });
    await writeFile(sidecar, "unrelated bytes", { flag: "wx" });
    await releaseShelfBarrier(f);

    const result = await process.finished;
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "caught-up");
    assert.equal(report.index, "written");
    assert.match(
      report.mutation.reasons.join(" "),
      /Retained nonempty Shelf native runtime/u,
    );
    assert.equal((await lstat(runtime, { bigint: true })).ino, before.ino);
    assert.deepEqual(await readdir(runtime), ["owner-evidence.txt"]);
    assert.equal(await readFile(sidecar, "utf8"), "unrelated bytes");
  });

  it("preserves modified source and replacement executable at native cleanup", async () => {
    const f = await fixture({ existingIndex: true });
    const process = startShelfProcess(f, { phase: "before-terminal" });
    await waitShelfBarrier(f);
    const { runId } = await latestShelfRun(f);
    const runtime = join(f.stateRoot, "shelf-runs", runId);
    const source = join(runtime, "native-rename.c");
    const binary = join(runtime, "native-rename");
    const replacement = join(f.root, "owner-file");
    await writeFile(source, "modified source");
    await writeFile(replacement, "owner bytes");
    await unlink(binary);
    await symlink(replacement, binary);
    await releaseShelfBarrier(f);

    const result = await process.finished;
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "caught-up");
    assert.match(
      report.mutation.reasons.join(" "),
      /Retained changed .*native-rename\.c/u,
    );
    assert.match(
      report.mutation.reasons.join(" "),
      /Retained changed .*\/native-rename\.(?: |$)/u,
    );
    assert.equal(await readFile(source, "utf8"), "modified source");
    assert.equal((await lstat(binary)).isSymbolicLink(), true);
    assert.equal(await readFile(replacement, "utf8"), "owner bytes");
  });

  it("reconciles a pre-version Shelf journal with its original listing projection", async () => {
    const f = await fixture({ existingIndex: true });
    const marker = join(f.shelfRoot, "Icon\r");
    await writeFile(marker, "ordinary nonempty file");
    const process = startShelfProcess(f, { phase: "started" });
    await waitShelfBarrier(f);
    process.child.kill("SIGKILL");
    assert.equal((await process.finished).signal, "SIGKILL");
    const { path, runId } = await latestShelfRun(f);
    const versioned = JSON.parse((await readFile(path, "utf8")).trim());
    assert.equal(versioned.run.listingVersion, 2);
    assert.deepEqual(versioned.run.listing, ["Icon\r", shelfBook]);
    const {
      listing,
      listingVersion: _listingVersion,
      ...historical
    } = versioned.run;
    const historicalEvent = {
      ...versioned,
      run: {
        ...historical,
        listing: listing.filter((name: string) => name !== "Icon\r"),
      },
    };
    await writeFile(path, `${JSON.stringify(historicalEvent)}\n`);
    const shelf = await openFileShelf(f);

    assert.equal((await shelf.reconcile({ runId })).state, "unapplied");
    await rename(marker, join(f.root, "owner-marker"));
    await symlink(join(f.root, "owner-marker"), marker);
    assert.equal((await shelf.reconcile({ runId })).state, "partial");
    await unlink(marker);
    await rename(join(f.root, "owner-marker"), marker);

    const retry = await startShelfProcess(f).finished;
    assert.equal(retry.code, 0, retry.stderr);
    assert.equal(JSON.parse(retry.stdout).index, "written");
    assert.equal(await readFile(marker, "utf8"), "ordinary nonempty file");
  });

  it("fences a new run when an empty Finder marker becomes an ordinary nonempty entry", async () => {
    const f = await fixture({ existingIndex: true });
    const marker = join(f.shelfRoot, "Icon\r");
    await writeFile(marker, "");
    const process = startShelfProcess(f, { phase: "started" });
    await waitShelfBarrier(f);
    process.child.kill("SIGKILL");
    assert.equal((await process.finished).signal, "SIGKILL");
    const { runId } = await latestShelfRun(f);
    const shelf = await openFileShelf(f);
    assert.equal((await shelf.reconcile({ runId })).state, "unapplied");

    await writeFile(marker, "new ordinary bytes");
    assert.equal((await shelf.reconcile({ runId })).state, "partial");
    const retry = await startShelfProcess(f).finished;
    assert.equal(retry.code, 0, retry.stderr);
    const report = JSON.parse(retry.stdout);
    assert.equal(report.outcome, "refused");
    assert.match(report.mutation.reasons.join(" "), /unresolved Shelf run/u);
    assert.equal(await readFile(marker, "utf8"), "new ordinary bytes");
  });

  it("needs no compiler for preview/no-op, and refuses actual append before mounted effects without cc", async () => {
    const f = await fixture();
    const emptyPath = join(f.root, "empty-path");
    await mkdir(emptyPath);
    const refused = await startShelfProcess(f, { path: emptyPath }).finished;
    assert.equal(JSON.parse(refused.stdout).outcome, "refused", refused.stderr);
    assert.deepEqual(await readdir(f.shelfRoot), [shelfBook]);
    assert.deepEqual(await readdir(join(f.stateRoot, "shelf-runs")), []);
    const request = JSON.parse(await readFile(f.request, "utf8"));
    await writeFile(f.request, JSON.stringify({ ...request, mode: "preview" }));
    const preview = await startShelfProcess(f, { path: emptyPath }).finished;
    assert.equal(
      JSON.parse(preview.stdout).outcome,
      "previewed",
      preview.stderr,
    );
    await writeFile(f.request, JSON.stringify(request));
    const completed = await startShelfProcess(f).finished;
    assert.equal(
      JSON.parse(completed.stdout).outcome,
      "caught-up",
      completed.stderr,
    );
    const noop = await startShelfProcess(f, { path: emptyPath }).finished;
    assert.equal(JSON.parse(noop.stdout).outcome, "caught-up", noop.stderr);
    assert.equal(JSON.parse(noop.stdout).index, "not-written");
  });

  it("retains ambiguous compiler output when compilation fails after writing it", async () => {
    const f = await fixture();
    const compilerPath = join(f.root, "compiler-path");
    await mkdir(compilerPath);
    await writeFile(
      join(compilerPath, "cc"),
      '#!/bin/sh\nprintf "partial output" > "$8"\nexit 1\n',
      { mode: 0o700 },
    );
    const result = await startShelfProcess(f, { path: compilerPath }).finished;
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "refused");
    assert.match(
      report.mutation.reasons.join(" "),
      /needs a working C compiler/u,
    );
    assert.match(
      report.mutation.reasons.join(" "),
      /Retained nonempty Shelf native runtime/u,
    );
    const runtimeRoot = join(f.stateRoot, "shelf-runs");
    const [runId, ...others] = await readdir(runtimeRoot);
    assert.ok(runId);
    assert.deepEqual(others, []);
    const runtime = join(runtimeRoot, runId);
    assert.deepEqual(await readdir(runtime), ["native-rename"]);
    assert.equal(
      await readFile(join(runtime, "native-rename"), "utf8"),
      "partial output",
    );
    assert.deepEqual(await readdir(f.shelfRoot), [shelfBook]);
  });

  it("refuses unsupported native operations before index publication and retains exact probe evidence", async () => {
    const f = await fixture();
    const library = await compileShelfInterposer(f.root);
    await releaseShelfBarrier(f);
    const result = await startShelfProcess(f, {
      fault: "unsupported",
      interposer: library,
      target: "b",
    }).finished;
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "partial", result.stderr);
    assert.equal(report.index, "not-written");
    assert.equal(
      await readFile(join(f.shelfRoot, shelfBook), "utf8"),
      "approved book",
    );
    assert.equal((await readdir(f.shelfRoot)).includes("00 Index.yaml"), false);
    assert.deepEqual(await readdir(join(f.stateRoot, "shelf-runs")), []);
    assert.match(
      JSON.stringify(report.mutation.recovery),
      /capability probe needs exact-path inspection/u,
    );
  });

  for (const phase of [
    "started",
    "after-proposal-write",
    "publication-intent",
    "after-exchange",
    "before-terminal",
  ]) {
    it(`freshly reconciles SIGKILL at ${phase} and fences genuine partial work`, async () => {
      const f = await fixture({ existingIndex: true });
      const process = startShelfProcess(f, { phase });
      await waitShelfBarrier(f);
      process.child.kill("SIGKILL");
      assert.equal((await process.finished).signal, "SIGKILL");
      const run = await latestShelfRun(f);
      const shelf = await openFileShelf(f);
      const observation = await shelf.reconcile({ runId: run.runId });
      const expected = ["started", "publication-intent"].includes(phase)
        ? "unapplied"
        : phase === "after-proposal-write"
          ? "partial"
          : "applied";
      assert.equal(observation.state, expected, JSON.stringify(observation));
      const captureBefore =
        expected === "applied"
          ? await readFile(join(f.shelfRoot, run.proposal), "utf8")
          : undefined;
      const fresh = await startShelfProcess(f).finished;
      const report = JSON.parse(fresh.stdout);
      assert.equal(
        report.outcome,
        expected === "partial" ? "refused" : "caught-up",
        fresh.stderr,
      );
      if (captureBefore !== undefined)
        assert.equal(
          await readFile(join(f.shelfRoot, run.proposal), "utf8"),
          captureBefore,
        );
      if (expected === "partial")
        assert.equal(
          await readFile(join(f.shelfRoot, "00 Index.yaml"), "utf8"),
          "# Owner\nowner: retained\nbooks: {}\n",
        );
    });
  }
});
