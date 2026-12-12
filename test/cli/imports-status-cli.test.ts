import assert from "node:assert/strict";
import { readFile, writeFile, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { editModuleDefinition } from "../fixtures/module-controls.js";
import { morningFixture } from "../fixtures/morning.js";
import { attachment, changeJson, publishFixture } from "../fixtures/imports.js";
import { runCli } from "../support/run-cli.js";

async function setup(t: TestContext) {
  const f = await morningFixture(t);
  const roots = ["NTULearn", "NTULearn Extra"];
  const courses = roots.map((name, i) => ({
    key: `key-${i}`,
    courseId: `site-${i}`,
    destination: join(f.moduleRoot, name),
  }));
  await writeFile(
    join(f.moduleRoot, writtenControlPaths.definition),
    editModuleDefinition((d) => ({
      ...d,
      sources: {
        ntulearn: roots.map((destination, i) => ({
          role: i ? "tutorials" : "primary",
          destination,
          evidence: ["course-site"],
        })),
      },
    })),
  );
  assert.ok(courses[0]);
  const publish = (results: Parameters<typeof publishFixture>[3] = []) =>
    publishFixture(f.config, f.configPath, courses, results);
  const feed = await publish();
  const run = async (expected: number, mode = "status") => {
    const args =
      mode === "morning" ? ["routine", "morning"] : ["imports", mode];
    const r = await runCli(...args, "--config", f.configPath, "--json");
    assert.equal(r.exitCode, expected, r.stdout + r.stderr);
    return JSON.parse(r.stdout);
  };
  return { ...f, ...feed, run, publish, first: courses[0].destination };
}

it("keeps same-path sites distinct in preflight status and morning and rejects a same-length edit", async (t) => {
  const f = await setup(t);
  const plan = await f.run(0, "preflight");
  const report = await f.run(0);
  const first = await f.run(0, "morning");
  assert.equal(report.outcome, "current");
  assert.deepEqual(
    plan.sites.map((s: { siteId: string }) => s.siteId),
    report.sites.map((s: { siteId: string }) => s.siteId),
  );
  assert.equal(
    new Set(report.sites.map((s: { siteId: string }) => s.siteId)).size,
    2,
  );
  assert.deepEqual(
    first.imports.sites.map((s: { status: string }) => s.status),
    ["current", "current"],
  );
  assert.equal((await f.run(0, "morning")).imports.hashed, 0);
  const path = join(f.first, attachment);
  await writeFile(path, "EXAMPLE slides");
  const damaged = await f.run(2, "morning");
  assert.match(damaged.gaps.join(" "), /digest|bytes/u);
  assert.equal(
    damaged.imports.sites.filter(
      (s: { status: string }) => s.status === "current",
    ).length,
    1,
  );
  assert.equal(await readFile(path, "utf8"), "EXAMPLE slides");
});

it("refusal unread announcements and a prior successful receipt cannot turn a failed run green", async (t) => {
  const f = await setup(t);
  await f.publish(["complete", "refused"]);
  const partial = await f.run(1);
  assert.equal(partial.schedule, "partial");
  assert.equal(partial.sites[1].status, "refused");
  await f.publish(["partial", "partial"]);
  const failed = await f.run(1);
  assert.equal(failed.schedule, "failed");
  assert.deepEqual(failed.sites[0].unread, ["announcements"]);
  await f.publish(["running", "running"]);
  assert.equal((await f.run(1)).schedule, "running");
  await f.publish();
  assert.equal((await f.run(0)).outcome, "current");
});

it("rejects mismatched attempts manifest digests unsafe paths and legacy evidence", async (t) => {
  const f = await setup(t);
  const receipt = join(f.first, "Sync status.json");
  const manifest = join(f.first, "Source manifest.json");
  await changeJson(receipt, (r) => {
    r.attemptId = "11111111-1111-4111-8111-111111111111";
  });
  assert.equal((await f.run(2)).sites[0].status, "invalid");
  await f.publish();
  await changeJson(manifest, (m) => {
    m.entries = [];
  });
  assert.match((await f.run(2)).sites[0].error, /manifest/iu);
  await f.publish();
  await rm(join(f.first, attachment));
  await symlink(join(f.first, "Course.md"), join(f.first, attachment));
  assert.match((await f.run(2)).sites[0].error, /symbolic link/u);
  await writeFile(
    receipt,
    JSON.stringify({
      schemaVersion: 1,
      producer: "ntulearn",
      status: "complete",
    }),
  );
  assert.equal((await f.run(2)).sites[0].status, "legacy");
  await rm(receipt);
  assert.equal((await f.run(2)).sites[0].status, "missing");
});
