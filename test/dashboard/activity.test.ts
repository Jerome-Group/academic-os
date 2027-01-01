import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { it, type TestContext } from "node:test";
import { sha256 } from "../../src/checksum.js";
import type { AcademicConfig } from "../../src/config/index.js";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { moduleTaskProvenanceKeys } from "../../src/contract/task-register.js";
import type { RecordRow } from "../../src/curation/records.js";
import { activity, recordings } from "../../src/dashboard/activity.js";
import { semester } from "../../src/dashboard/semester.js";
import { editionKey } from "../../src/imports/records.js";
import { taskRegisterValue } from "../../src/tasks/task-register-value.js";

const now = new Date("2026-12-31T12:00:00.000Z");
const filedAt = "2026-12-30T01:00:00.000Z";
const renamedAt = "2026-12-31T10:00:00.000Z";
const folder = "10 Learning Materials/10 Lecture Notes";
const first = `${folder}/AB1234_Original_Notes.pdf`;
const final = `${folder}/AB1234_Final_Notes.pdf`;

function record(name: string, options: Partial<RecordRow> = {}): RecordRow {
  const siteId = sha256("private-site");
  const version = sha256(name);
  const source = {
    sourceIdentity: sha256(`source:${name}`),
    version,
    sha256: version,
  };
  return {
    schema_version: 4,
    siteId,
    attempt: "49e71751-785b-4372-a29d-327fb6989486",
    ...source,
    edition: editionKey(siteId, source),
    kind: "attachment",
    relativePath: `private-source-folder/${name}`,
    timestamp: filedAt,
    evidence: "Issued lecture notes with a verified topic.",
    decision: "curated",
    ...options,
  };
}

const placement = (destination: string) => ({
  destination,
  section: "lectures" as const,
  units: ["Course materials"],
  role: "lecture" as const,
  block: "",
  locator: "private-file-locator",
});

async function fixture(t: TestContext) {
  const base = await realpath(
    await mkdtemp(join(tmpdir(), "dashboard-activity-")),
  );
  t.after(() => rm(base, { recursive: true, force: true }));
  const config: AcademicConfig = {
    driveMount: join(base, "drive"),
    stateRoot: join(base, "state"),
    activeSemester: "Y2S1",
    semesters: {
      Y2S1: { root: "active", status: "active", modules: ["CD1234", "EF1234"] },
      Y1S1: { root: "past", status: "past", modules: ["AB1234"] },
    },
  };
  const active = join(
    config.driveMount,
    "active",
    "CD1234",
    writtenControlPaths.curationRegister,
  );
  const past = join(
    config.driveMount,
    "past",
    "AB1234",
    writtenControlPaths.curationRegister,
  );
  const reader = join(config.stateRoot, "filing", "filing-reader.json");
  for (const path of [active, past, reader])
    await mkdir(dirname(path), { recursive: true });
  return { config, active, past, reader };
}

const jsonl = (...rows: unknown[]) =>
  `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;

it("reads final filenames and attributed filing decisions without exposing private fields", async (t) => {
  const { config, active, past, reader } = await fixture(t);
  const release = record("original.pdf", { placement: placement(first) });
  const notice = record("Course Notice.md", {
    decision: "notice",
    kind: "announcement",
    timestamp: "2026-12-31T09:00:00.000Z",
    evidence: "See /private/example or contact owner@example.com. token=demo",
  });
  const history = jsonl({ schema_version: 1 });
  const source =
    history +
    jsonl({ schema_version: 4, history_sha256: sha256(history) }, release, {
      schema_version: 4,
      edition: release.edition,
      timestamp: renamedAt,
      rename: { from: first, to: final, sha256: release.sha256 },
    });
  await writeFile(past, source);
  await writeFile(active, jsonl(notice));
  const data = {
    version: 1,
    week: "2026-12-28",
    attempts: [
      {
        startedAt: "2026-12-30T01:00:10.000Z",
        packet: "private-packet",
        model: "gpt-6.2-sol",
        effort: "low",
        editions: [release.edition],
        status: "complete",
        elapsedMs: 12,
        usage: null,
        charged: 0,
        retry: false,
      },
    ],
    saved: [
      {
        key: "private-key",
        choice: {
          id: release.edition,
          kind: "lecture",
          stem: "private-stem",
          role: "lecture",
          units: [],
          block: "",
          evidence: release.evidence,
          missing: "",
        },
      },
    ],
  };
  await writeFile(
    reader,
    JSON.stringify({ data, digest: sha256(JSON.stringify(data)) }),
  );
  const result = await activity(config, now);
  const expected = {
    at: renamedAt,
    module: "AB1234",
    title: "AB1234_Final_Notes.pdf",
    decision: "curated",
    reason: release.evidence,
    status: "Renamed",
    model: "gpt-6.2-sol",
  };
  assert.deepEqual(result, {
    recentReleases: [expected],
    filingDecisions: [
      expected,
      {
        at: notice.timestamp,
        module: "CD1234",
        title: "Course Notice.md",
        decision: "notice",
        status: "Recorded",
      },
    ],
  });
  assert.equal(await readFile(past, "utf8"), source);
  const attempt = data.attempts[0];
  assert.ok(attempt);
  const ambiguous = {
    ...data,
    attempts: [...data.attempts, { ...attempt, model: "gpt-6.3-astra" }],
  };
  await writeFile(
    reader,
    JSON.stringify({
      data: ambiguous,
      digest: sha256(JSON.stringify(ambiguous)),
    }),
  );
  assert.equal(
    (await activity(config, now)).recentReleases[0]?.model,
    undefined,
  );
  await writeFile(reader, JSON.stringify({ data, digest: sha256("wrong") }));
  assert.equal(
    (await activity(config, now)).recentReleases[0]?.model,
    undefined,
  );
});

it("keeps good modules when a register is missing or invalid and bounds both lists", async (t) => {
  const { config, active, past } = await fixture(t);
  assert.deepEqual(await activity(config, now), {
    recentReleases: [],
    filingDecisions: [],
  });
  await writeFile(past, "invalid register with private details");
  const rows = Array.from({ length: 250 }, (_, index) => {
    const name = `Notes${index}.pdf`;
    return record(name, {
      placement: placement(`${folder}/CD1234_${name}`),
      timestamp: new Date(Date.parse(filedAt) + index * 1000).toISOString(),
    });
  });
  await writeFile(active, jsonl(...rows));
  const { recentReleases, filingDecisions } = await activity(config, now);
  assert.equal(recentReleases.length, 12);
  assert.equal(filingDecisions.length, 200);
  assert.deepEqual(recentReleases, filingDecisions.slice(0, 12));
  assert.equal(filingDecisions[0]?.title, "CD1234_Notes249.pdf");
  assert.equal(filingDecisions.at(-1)?.title, "CD1234_Notes50.pdf");
});

it("collapses editions of a source while keeping unrelated identical filenames", async (t) => {
  const { config, active } = await fixture(t);
  const first = record("first.pdf", {
    placement: placement(folder + "/CD1234_Old.pdf"),
  });
  const next = record("second.pdf", {
    sourceIdentity: first.sourceIdentity,
    placement: placement(folder + "/CD1234_New.pdf"),
  });
  next.edition = editionKey(first.siteId, next);
  const other = record("third.pdf", {
    relativePath: "other/second.pdf",
    placement: placement(folder + "/CD1234_Other.pdf"),
  });
  await writeFile(active, jsonl(first, next, other));
  assert.equal((await activity(config, now)).filingDecisions.length, 3);
  assert.deepEqual(
    (await activity(config, now)).recentReleases.map((r) => r.title),
    ["CD1234_New.pdf", "CD1234_Other.pdf"],
  );
});

it("bounds video lessons by teaching date and hides private recording fields", async (t) => {
  const { config } = await fixture(t);
  const root = join(config.driveMount, "past", "AB1234");
  const dir = join(config.stateRoot, "filing", sha256(root));
  await mkdir(dir, { recursive: true });
  const file = join(dir, "recordings.json");
  const reservations = Array.from({ length: 8 }, (_, i) => ({
    key: sha256(String(i)),
    video: sha256("video"),
    videoPath: "/private/example",
    videoIdentity: "private-id",
    date: "2026-09-0" + (i + 1),
    title: "Lecture " + i,
    week: i + 1,
    purpose: "Lecture",
    part: 1,
    digest: sha256("lesson"),
    pending: i === 7 ? sha256("pending") : null,
  }));
  await writeFile(file, JSON.stringify({ version: 1, reservations }));
  const gallery = await recordings(config);
  assert.deepEqual(gallery.modules, [{ module: "AB1234", total: 8, filed: 7 }]);
  assert.equal(gallery.latest.length, 6);
  assert.equal(gallery.latest[0]?.date, "2026-09-08");
  assert.equal(gallery.latest[0]?.filed, false);
  assert.doesNotMatch(
    JSON.stringify(gallery),
    /private|digest|videoPath|videoIdentity/u,
  );
  await writeFile(file, "{}");
  assert.deepEqual(await recordings(config), {
    modules: [],
    latest: [],
    partial: true,
  });
});

it("projects only open tasks from the current task writer without inferring titles or publishing notes", async (t) => {
  const { config, active } = await fixture(t);
  const file = join(dirname(dirname(active)), writtenControlPaths.taskRegister);
  const register = taskRegisterValue(
    {
      listId: "private-list",
      tasks: [
        {
          status: "open",
          title: "Work with a different naming scheme",
          doDate: "2027-01-05",
          notes: "private notes",
          taskId: "private-id",
        },
        { status: "open", title: "Next Monday" },
        { status: "completed", title: "Finished" },
        { status: "cancelled", title: "Cancelled" },
      ],
    },
    moduleTaskProvenanceKeys,
  );
  await writeFile(file, JSON.stringify(register));
  const rows = await semester(config);
  assert.deepEqual(rows[0]?.work, {
    open: 2,
    done: 1,
    synced: null,
    dates: ["2027-01-05"],
    items: [
      { title: "Work with a different naming scheme", day: "2027-01-05" },
      { title: "Next Monday", day: null },
    ],
  });
  assert.equal(rows[1]?.work, null);
});
