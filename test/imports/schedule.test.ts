import assert from "node:assert/strict";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { observeImports } from "../../src/imports/observe.js";
import type { Edition, Receipt, Schedule } from "../../src/imports/records.js";
import { withMorningIndex } from "../../src/routine/morning-index.js";
import { changeJson, publishFixture } from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";

const start = new Date("2026-06-10T21:00:00.000Z");
const later = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
async function site(t: TestContext) {
  const { config, configPath } = await morningFixture(t);
  const destination = join(config.stateRoot, "library", "lecture");
  const publish = (
    at = start,
    result: Parameters<typeof publishFixture>[3] = [],
  ) =>
    publishFixture(
      config,
      configPath,
      [{ key: "Example", courseId: "one", destination }],
      result,
      at,
    );
  const { schedulePath } = await publish();
  const check = async (minute = 1) =>
    (await observeImports(config, later(minute))).report;
  return {
    config,
    publish,
    schedulePath,
    check,
    destination,
    receipt: join(destination, "Sync status.json"),
    manifest: join(destination, "Source manifest.json"),
  };
}

it("uses the scheduled start for grace missed interrupted and catch-up outcomes", async (t) => {
  const { check, publish, schedulePath, config } = await site(t);
  assert.equal((await check(-1)).outcome, "unobserved");
  assert.equal((await check(0)).schedule, "complete");
  await publish(later(-1));
  await changeJson<Schedule>(schedulePath, (d) => {
    d.finishedAt = later(2).toISOString();
  });
  assert.equal((await check(29)).schedule, "pending");
  const stale = await check(30);
  assert.equal(stale.schedule, "missed");
  assert.equal(stale.sites[0]?.status, "missed");
  const missed = await observeImports(config, later(30));
  assert.deepEqual(missed.verified, []);
  assert.equal(stale.outcome, "attention");
  await publish(later(5), ["running"]);
  assert.equal((await check(34)).schedule, "running");
  assert.equal((await check(35)).schedule, "interrupted");
  await publish(later(36));
  const recovered = await check(36);
  assert.equal(recovered.schedule, "catch-up");
  assert.equal(recovered.outcome, "current");
  await changeJson<Schedule>(schedulePath, (d) => {
    assert.ok(d.sites[0]);
    d.sites[0].destinationSha256 = "f".repeat(64);
  });
  assert.equal((await check(37)).schedule, "configuration-changed");
  assert.equal((await check(37)).outcome, "unobserved");
});

it("does not release editions if a same-attempt receipt or schedule changes during observation", async (t) => {
  const { config, schedulePath, receipt } = await site(t);
  for (const path of [schedulePath, receipt]) {
    await withMorningIndex(config.stateRoot, start, true, async (index) => {
      const observe = index.observe.bind(index);
      index.observe = async (key, ...args) => {
        const value = await observe(key, ...args);
        if (key.startsWith("edition/"))
          await writeFile(path, `${await readFile(path, "utf8")} `);
        return value;
      };
      const result = await observeImports(config, start, { index });
      assert.equal(result.report.outcome, "unobserved");
      assert.match(result.report.gaps.join(), /changed during inspection/u);
      assert.deepEqual(result.verified, []);
    });
  }
});

it("does not require a new receipt for unvisited sites", async (t) => {
  const { check, schedulePath, receipt } = await site(t);
  await changeJson<Schedule>(schedulePath, (d) => {
    assert.ok(d.sites[0]);
    d.sites[0].status = "pending";
    d.status = "running";
    d.finishedAt = null;
  });
  assert.equal((await check()).sites[0]?.status, "pending");
  await rm(receipt);
  assert.equal((await check(31)).sites[0]?.status, "interrupted");
  await changeJson<Schedule>(schedulePath, (d) => {
    d.status = "skipped";
    d.finishedAt = d.startedAt;
  });
  assert.equal((await check()).outcome, "attention");
  assert.equal((await check()).sites[0]?.status, "skipped");
});

it("counts additions and revisions only on the first accepted read, including after an interrupted inspection", async (t) => {
  const { config, receipt, manifest, schedulePath, destination } =
    await site(t);
  const count = (race = false, rebuild = false) =>
    withMorningIndex(config.stateRoot, start, rebuild, async (index) => {
      if (race) {
        const observe = index.observe.bind(index);
        index.observe = async (key, ...args) => {
          const value = await observe(key, ...args);
          if (key.startsWith("edition/"))
            await writeFile(
              schedulePath,
              `${await readFile(schedulePath, "utf8")} `,
            );
          return value;
        };
      }
      const { report } = await observeImports(config, start, { index });
      assert.equal(report.outcome, race ? "unobserved" : "current");
      return report.sites[0]?.changed;
    });
  assert.equal(await count(), 0);
  const update = async () => {
    const digest = sha256(await readFile(manifest, "utf8"));
    await changeJson<Receipt>(receipt, (d) => {
      d.manifestSha256 = digest;
      d.counts.skipped = 2;
    });
  };
  type Manifest = { entries: [Edition, ...Edition[]] };
  const added = "new.pdf";
  await changeJson<Manifest>(manifest, (d) => {
    d.entries.push({
      ...d.entries[0],
      relativePath: added,
      sourceIdentity: sha256("added"),
    });
  });
  await writeFile(join(destination, added), "example slides");
  await update();
  assert.equal(await count(), 1);
  await changeJson<Manifest>(manifest, (d) => {
    assert.ok(d.entries[1]);
    d.entries[1].sha256 = d.entries[1].version = sha256("revision");
    d.entries[1].bytes = 8;
  });
  await writeFile(join(destination, added), "revision");
  await update();
  assert.equal(await count(true), undefined);
  assert.equal(await count(), 1);
  assert.equal(await count(), 0);
  assert.equal(await count(false, true), 0);
});

it("validates identities, paths, chronology and accepted counts before reading material", async (t) => {
  const { check, receipt, manifest, publish, destination } = await site(t);
  type Manifest = { entries: [Edition, ...Edition[]]; siteId: string };
  const manifestCases: [string, (d: Manifest) => void, string][] = [
    [
      "parent path",
      (d) => {
        d.entries[0].relativePath = "../secret";
      },
      "Invalid source manifest.",
    ],
    [
      "reserved path",
      (d) => {
        d.entries[0].relativePath = "Source editions/v1.pdf";
      },
      "Invalid source manifest.",
    ],
    [
      "duplicate source",
      (d) => {
        d.entries.push({ ...d.entries[0], relativePath: "other.pdf" });
      },
      "Invalid source manifest.",
    ],
    [
      "colliding path",
      (d) => {
        d.entries.push({
          ...d.entries[0],
          relativePath: "example/slides.pdf",
          sourceIdentity: "a".repeat(64),
        });
      },
      "Invalid source manifest.",
    ],
    [
      "different version",
      (d) => {
        d.entries[0].version = "a".repeat(64);
      },
      "Invalid source manifest.",
    ],
    [
      "wrong site",
      (d) => {
        d.siteId = "c".repeat(64);
      },
      "Manifest ownership or counts disagree.",
    ],
  ];
  for (const [name, mutate, expected] of manifestCases) {
    await publish();
    await changeJson(manifest, mutate);
    const hash = sha256(await readFile(manifest, "utf8"));
    await changeJson(receipt, (d) => {
      d.manifestSha256 = hash;
    });
    const result = await check();
    assert.deepEqual(
      [result.outcome, result.hashed, result.reused, result.sites[0]?.error],
      ["unobserved", 0, 0, expected],
      name,
    );
  }
  const invalidReceipt = "Invalid site receipt.";
  const receiptCases: [string, (d: Receipt) => void, string][] = [
    [
      "failed copy",
      (d) => {
        d.counts.failures = 1;
      },
      invalidReceipt,
    ],
    [
      "uncopied material",
      (d) => {
        d.counts.uncopied = 1;
      },
      invalidReceipt,
    ],
    [
      "empty complete receipt",
      (d) => {
        d.counts.skipped = 0;
      },
      invalidReceipt,
    ],
    [
      "unlisted Markdown",
      (d) => {
        d.counts.markdown = 1;
      },
      "Manifest ownership or counts disagree.",
    ],
    [
      "unread announcements",
      (d) => {
        d.unread = ["announcements"];
      },
      invalidReceipt,
    ],
    [
      "failed verification",
      (d) => {
        d.verification = "failed";
      },
      invalidReceipt,
    ],
    [
      "started before schedule",
      (d) => {
        d.startedAt = later(-1).toISOString();
      },
      "Receipt and scheduled attempt disagree.",
    ],
    [
      "future completion",
      (d) => {
        d.finishedAt = d.lastSuccessfulAt = later(2).toISOString();
      },
      "Receipt and configured site or clock disagree.",
    ],
  ];
  for (const [name, mutate, expected] of receiptCases) {
    await publish();
    await changeJson(receipt, mutate);
    const result = await check();
    assert.deepEqual(
      [result.outcome, result.hashed, result.reused, result.sites[0]?.error],
      ["unobserved", 0, 0, expected],
      name,
    );
  }
  await publish();
  await writeFile(
    join(destination, "Course.md"),
    "- Source: https://ntulearn.ntu.edu.sg/ultra/courses/other/outline\n",
  );
  assert.match((await check()).gaps.join(), /Course.md/u);
});
