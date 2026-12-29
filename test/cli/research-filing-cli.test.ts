import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { publishFixture, researchFixture } from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";
import { runCli } from "../support/run-cli.js";

it("files only receipt-backed programme editions, recovers the register and missing copies and keeps edits and Tasks", async (t) => {
  const f = await morningFixture(t);
  const { project, path, bytes } = await researchFixture(f.config);
  const register = join(project, "00 Project Admin/20 Source Register.json");
  const tasks = join(project, "00 Project Admin/30 Task Register.json");
  const home = "10 Source Materials/10 Programme and Project/NTULearn";
  const destination = join(f.config.stateRoot, "library", "project");
  const id = "briefing",
    sourceIdentity = sha256(id);
  await mkdir(join(project, home), { recursive: true });
  const prior = '{"sources":[]}\n';
  const baseline = '{"tasks":[]}\n';
  await writeFile(register, prior);
  await writeFile(tasks, baseline);
  const publish = async (body: string, receipt = true) => {
    const item = { id, path: "Briefing.md", body, kind: "page" as const };
    await publishFixture(f.config, f.configPath, [
      {
        key: "project",
        module: "Research/Example",
        courseId: "_123_1",
        items: [item],
        destination,
      },
    ]);
    const raw = JSON.stringify({
      schemaVersion: 2,
      sourceIdentity,
      kind: item.kind,
      version: sha256(body),
      sha256: sha256(body),
      bytes: Buffer.byteLength(body),
      relativePath: item.path,
      originalPath: item.path,
    });
    const evidence = join(
      destination,
      "Source editions",
      sourceIdentity,
      `${sha256(raw)}.json`,
    );
    await mkdir(dirname(evidence), { recursive: true });
    if (receipt) await writeFile(evidence, raw);
    return evidence;
  };
  const check = async (expected: number, ...extra: string[]) => {
    const result = await runCli(
      "imports",
      "file",
      "--config",
      f.configPath,
      "--json",
      ...extra,
    );
    assert.equal(result.exitCode, expected, result.stdout + result.stderr);
    const out = JSON.parse(result.stdout);
    assert.deepEqual(out.readerAttempts, []);
    assert.equal(await readFile(tasks, "utf8"), baseline);
    assert.equal(await readFile(path, "utf8"), bytes);
    return out.research[0];
  };
  const body = "# URECA programme briefing\n\nFirst release.";
  await publish(body, false);
  assert.deepEqual((await check(2)).pending, ["Briefing.md"]);
  await publish(body);
  const preview = await check(0, "--preview");
  assert.equal(preview.placed.length, 1);
  const copy = join(project, preview.placed[0]);
  await assert.rejects(readFile(copy), { code: "ENOENT" });
  assert.equal(await readFile(register, "utf8"), prior);
  const swap = join(
    dirname(register),
    `.swap-${sha256("20 Source Register.json")}`,
  );
  await writeFile(swap, "conflict");
  await check(2);
  assert.equal(await readFile(register, "utf8"), prior);
  assert.equal(await readFile(swap, "utf8"), "conflict");
  assert.equal(await readFile(copy, "utf8"), body);
  await rm(swap);
  assert.equal((await check(0)).recorded, 1);
  const saved = await readFile(register, "utf8");
  const row = JSON.parse(saved).sources[0];
  assert.equal(row.status, "queued");
  assert.equal(row.local_file, preview.placed[0]);
  assert.match(row.evidence, /Source editions\//u);
  await writeFile(swap, prior);
  assert.equal((await check(0)).resumed, true);
  await assert.rejects(readFile(swap), { code: "ENOENT" });
  assert.deepEqual((await check(0)).placed, []);
  assert.equal(await readFile(register, "utf8"), saved);
  await rm(copy);
  assert.deepEqual((await check(0)).placed, preview.placed);
  await writeFile(copy, "personal annotation");
  await check(2);
  assert.equal(await readFile(copy, "utf8"), "personal annotation");
  assert.equal(await readFile(register, "utf8"), saved);
  await writeFile(copy, body);
  await publish(`${body} Updated.`);
  const revision = await check(0);
  assert.equal(revision.recorded, 1);
  assert.notEqual(revision.placed[0], preview.placed[0]);
  assert.equal(await readFile(copy, "utf8"), body);
  const after = await readFile(register, "utf8");
  assert.equal(JSON.parse(after).sources.length, 2);
  assert.deepEqual(JSON.parse(after).sources[0], row);
  await publish("# Briefing\n\nCheck later.");
  assert.deepEqual((await check(2)).pending, ["Briefing.md"]);
  assert.equal(await readFile(register, "utf8"), after);
});
