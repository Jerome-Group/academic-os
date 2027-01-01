import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { request } from "node:http";
import { type NetworkInterfaceInfoIPv4, tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { sha256 } from "../../src/checksum.js";
import { monday } from "../../src/curation/reader.js";
import { page } from "../../src/dashboard/page.js";
import { estimatedUsd } from "../../src/dashboard/pricing.js";
import { deviceStats } from "../../src/dashboard/resources.js";
import { nextSlot } from "../../src/dashboard/schedule.js";
import { assessments } from "../../src/dashboard/semester.js";
import { serve } from "../../src/dashboard/server.js";
import { snapshot } from "../../src/dashboard/snapshot.js";
import { nextRefresh } from "../../src/papers/run.js";
import { runCli } from "../support/run-cli.js";

const now = new Date("2026-12-11T23:00:00.000Z");
const at = "2026-12-11T22:50:00.000Z";
const startedAt = "2026-12-11T21:00:00.000Z";
const attemptId = "49e71751-785b-4372-a29d-327fb6989486";
const other = "49e71751-785b-4372-a29d-327fb6989487";
const secret = "private-content-cannot-appear";
const save = (file: string, value: unknown) =>
  writeFile(file, JSON.stringify(value));
const target = "Y1S1/AB1234";
const good = { lastAttempt: at, lastSuccess: at, exitCode: 0 };
const state = {
  schemaVersion: 1,
  services: { tasks: good, calendar: good },
  registration: good,
};
async function fixture(t: TestContext) {
  const base = await realpath(await mkdtemp(join(tmpdir(), "dashboard-")));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, "state"),
    producer = join(base, "producer"),
    libraryRoot = join(base, secret);
  const file = join(base, "config.json"),
    daily = join(producer, "latest.json"),
    status = join(producer, "daily-status.json"),
    weekly = join(producer, "weekly", "latest.json"),
    weekStatus = join(producer, "weekly", "status.json"),
    health = join(root, "state-refresh", "status.json"),
    morning = join(root, "morning", "latest.json"),
    coursesPath = join(base, "courses.json");
  for (const path of [
    join(producer, "weekly"),
    join(producer, "media-usage"),
    ...["morning", "filing", "state-refresh", "papers"].map((f) =>
      join(root, f),
    ),
  ])
    await mkdir(path, { recursive: true });
  const config = {
    stateRoot: root,
    driveMount: join(base, "Drive"),
    activeSemester: "Y1S1",
    semesters: {
      Y1S1: { status: "active", root: "Modules/Y1S1", modules: ["AB1234"] },
    },
    ntulearn: {
      coursesPath,
      libraryRoot,
      schedulePath: daily,
      weeklySchedulePath: weekly,
      scheduledCourseIds: ["one", "two"],
      bindings: {
        one: { module: target, role: "lec" },
        two: { module: target, role: "tut" },
        archived: { module: "Y1S2/ZZ9876", role: "lec" },
      },
    },
  };
  const courses = ["one", "two", "archived"].map((id, i) => ({
    key: `${secret}-${id}`,
    courseId: id,
    module: i === 2 ? "Y1S2/ZZ9876" : target,
    enabled: i !== 2,
    destination: join(libraryRoot, id),
    visualLessons: i === 0,
  }));
  await save(coursesPath, { libraryRoot, courses });
  await mkdir(join(root, "morning-launcher"));
  await save(join(root, "morning-launcher", `${sha256(file)}.json`), {
    schemaVersion: 1,
    exitCode: 2,
    status: "waiting",
    lastAttempt: at,
    lastCompletedAt: startedAt,
  });
  await save(file, config);
  const identity = courses.map((c) => ({
    siteId: sha256(c.courseId),
    destinationSha256: sha256(c.destination),
  }));
  const [lec, tut, extra] = identity;
  const common = {
    schemaVersion: 1,
    producer: "ntulearn",
    attemptId,
    startedAt,
    finishedAt: at,
    status: "partial",
  };
  const run = {
    ...common,
    schemaVersion: 2,
    sites: [
      { ...lec, status: "partial" },
      { ...tut, status: "complete" },
      { ...extra, status: "excluded" },
    ],
  };
  const video = {
    ...common,
    kind: "weekly",
    status: "complete",
    attemptId: other,
    sites: [
      {
        ...lec,
        status: "complete",
        access: "open",
        recordingsSha256: sha256("one"),
      },
      { ...tut, status: "disabled", access: null, recordingsSha256: null },
      { ...extra, status: "excluded", access: null, recordingsSha256: null },
    ],
  };
  const blank = { lastSuccessfulAt: null, ready: null, unresolved: null };
  const ordinary = {
    ...common,
    kind: "daily",
    sites: [
      { ...lec, ...blank, status: "partial", access: "empty" },
      {
        ...tut,
        ...blank,
        status: "complete",
        access: "open",
        lastSuccessfulAt: at,
      },
    ],
  };
  const lessons = {
    ...video,
    sites: [
      {
        ...lec,
        ...blank,
        status: "complete",
        access: "open",
        lastSuccessfulAt: at,
        ready: 2,
        unresolved: 0,
      },
      { ...tut, ...blank, status: "disabled", access: null },
    ],
  };
  const keys = courses.map((c) => c.key);
  const report = {
    observedAt: at,
    covered: 1,
    gaps: [secret],
    filing: {
      schemaVersion: 1,
      processed: [keys[1]],
      pending: [keys[0]],
      failed: [],
      readerCalls: 0,
      placed: 0,
      lessons: 1,
      profiles: [],
      gaps: 1,
    },
    imports: {
      schemaVersion: 2,
      attemptId,
      weekly: { attemptId: other },
      sites: identity.map((s, i) => ({
        ...s,
        target,
        key: keys[i],
        status: ["partial", "current", "excluded"][i],
        access: i ? "open" : "empty",
        error: secret,
      })),
    },
  };
  for (const [name, value] of [
    [health, state],
    [daily, run],
    [weekly, video],
    [status, ordinary],
    [weekStatus, lessons],
    [morning, report],
  ] as const)
    await save(name, value);
  return {
    base,
    file,
    root,
    config,
    producer,
    health,
    daily,
    status,
    weekly,
    weekStatus,
    run,
    ordinary,
    lessons,
    video,
    report,
    morning,
    view: (date = now) => snapshot(file, date),
  };
}
it("keeps an empty lecture, filed tutorial and weekly progress distinct without the library", async (t) => {
  const f = await fixture(t);
  const d = await f.view();
  assert.equal(d.targetCount, 1);
  assert.deepEqual(
    d.routes.map((r) => [
      r.role,
      r.material.state,
      r.filing.state,
      r.videos.state,
    ]),
    [
      ["Lecture", "empty", "pending", "complete"],
      ["Tutorial", "complete", "processed", "disabled"],
    ],
  );
  assert.equal(d.morning?.lessons, 1);
  assert.match(d.routes[0]?.videos.detail ?? "", /2 ready/u);
  assert.match(page(d), /No action needed/u);
  assert.deepEqual(
    d.spend.map((v) => v.status),
    ["absent", "absent"],
  );
  const r = await runCli("dashboard", "status", "--config", f.file, "--json");
  assert.equal(r.exitCode, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).routes.length, 2);
  assert.doesNotMatch(
    r.stdout + page(d),
    /ZZ9876|private-content|siteId|destinationSha256|attemptId|[a-f0-9]{64}/u,
  );
  assert.equal(
    (await runCli("dashboard", "status", "--config", f.file, "--apply"))
      .exitCode,
    2,
  );
});
it("separates lock and login, preserves the last success and rejects a stale or crossed attempt", async (t) => {
  const f = await fixture(t);
  const before = "2026-12-10T21:01:00.000Z";
  for (const [status, access, expected] of [
    ["refused", "locked", "locked"],
    ["failed", "login", "login"],
    ["failed", "error", "failed"],
    ["refused", "refused", "refused"],
  ] as const) {
    const sites = f.run.sites.map((s, i) => (i ? s : { ...s, status }));
    await save(f.daily, { ...f.run, sites });
    await save(f.status, {
      ...f.ordinary,
      sites: f.ordinary.sites.map((s, i) =>
        i ? s : { ...s, status, access, lastSuccessfulAt: before },
      ),
    });
    const d = await f.view();
    assert.equal(d.routes[0]?.material.state, expected);
    assert.equal(d.routes[0]?.material.lastSuccess, before);
    assert.equal(d.routes[1]?.material.state, "complete");
    if (access === "login") {
      assert.match(page(d), /AB1234 Lecture.*npm run login/su);
      assert.match(page(d), /Sign in again/u);
      assert.doesNotMatch(page(d), /vnc:/u);
    }
  }
  const stale = await f.view(new Date("2026-12-13T00:00:00.000Z"));
  assert.equal(stale.routes[0]?.material.state, "overdue");
  assert.equal(stale.routes[0]?.videos.state, "overdue");
  assert.equal(stale.routes[1]?.filing.state, "overdue");
  await save(f.daily, f.run);
  for (const patch of [
    { attemptId: other },
    { kind: "weekly" },
    { schemaVersion: 2 },
    { sites: [f.ordinary.sites[1], f.ordinary.sites[1]] },
  ]) {
    await save(f.status, { ...f.ordinary, ...patch });
    const d = await f.view();
    assert.equal(d.routes[1]?.material.state, "unknown");
    assert.equal(d.routes[0]?.videos.state, "complete");
  }
  await save(f.status, {
    ...f.ordinary,
    sites: f.ordinary.sites.map((s, i) =>
      i ? s : { ...s, destinationSha256: sha256("moved") },
    ),
  });
  assert.deepEqual(
    (await f.view()).routes.map((r) => r.material.state),
    ["unknown", "complete"],
  );
  await save(f.status, f.ordinary);
  assert.equal((await f.view()).routes[0]?.material.state, "empty");
});
it("degrades only affected channels on producer loss, failed refresh or unconfirmed filing", async (t) => {
  const f = await fixture(t);
  await save(f.health, {
    ...state,
    services: {
      calendar: good,
      tasks: { ...good, exitCode: 1, lastSuccess: startedAt },
    },
  });
  await save(f.morning, {
    ...f.report,
    filing: {
      ...f.report.filing,
      processed: [],
      failed: f.report.filing.processed,
    },
  });
  let d = await f.view();
  assert.equal(
    d.services.find((s) => s.name === "Tasks")?.status.lastSuccess,
    startedAt,
  );
  assert.equal(
    d.services.find((s) => s.name === "Tasks")?.status.state,
    "failed",
  );
  assert.equal(d.routes[1]?.filing.state, "failed");
  await rename(f.producer, join(f.base, "offline"));
  d = await f.view();
  assert.equal(d.routes[1]?.material.state, "unknown");
  assert.equal(d.routes[1]?.filing.state, "failed");
  assert.equal(
    d.services.find((s) => s.name === "Calendar")?.status.state,
    "current",
  );
  await rename(join(f.base, "offline"), f.producer);
  await rename(f.root, join(f.base, "offline-state"));
  d = await f.view();
  assert.equal(d.routes[1]?.filing.state, "unknown");
  assert.equal(d.routes[1]?.material.state, "complete");
  await rename(f.status, join(f.base, "linked"));
  await symlink(join(f.base, "linked"), f.status);
  assert.equal((await f.view()).routes[0]?.material.state, "unknown");
});
it("validates current-week totals without adding note checks twice or charging missing measurements", async (t) => {
  const f = await fixture(t),
    week = monday(now);
  const path = join(f.producer, "media-usage", `${week}.json`);
  const usage = { input_tokens: 20, output_tokens: 3 };
  const attempts = [
    {
      scope: "notes",
      startedAt,
      retry: false,
      reservedTokens: 60,
      state: "accepted",
      usage,
    },
    {
      scope: "weekly",
      startedAt,
      retry: true,
      reservedTokens: 60,
      state: "failed",
      usage: null,
    },
  ];
  const summary = {
    calls: 2,
    unknown: 1,
    failures: 1,
    retries: 1,
    input: 20,
    output: 3,
    cachedInput: null,
    reasoning: null,
    reservedTokens: 60,
  };
  const receipt = {
    schemaVersion: 1,
    producer: "ntulearn",
    kind: "media",
    week,
    attempts,
    attemptsSha256: sha256(JSON.stringify(attempts)),
    limits: { weekCalls: 24, weekTokens: 600000 },
    summary,
  };
  const data = {
    version: 1,
    week,
    attempts: [
      {
        startedAt,
        packet: secret,
        model: secret,
        effort: "low",
        editions: [secret],
        status: "complete",
        elapsedMs: 8,
        usage,
        charged: 23,
        retry: false,
      },
    ],
    saved: [],
  };
  await save(path, receipt);
  const local = join(f.root, "filing", "filing-reader.json");
  await save(local, { data, digest: sha256(JSON.stringify(data)) });
  const d = await f.view();
  const [filing, media] = d.spend;
  assert.ok(
    media?.status === "observed" && filing?.status === "observed",
    JSON.stringify(d.spend),
  );
  assert.equal(filing.summary.calls, 1);
  assert.ok(!("weekCalls" in filing) && !("weekTokens" in media));
  await save(path, { ...receipt, limits: null });
  assert.deepEqual((await f.view()).spend, d.spend);
  assert.equal(media.notes, 1);
  assert.deepEqual(media.summary, summary);
  assert.equal(d.periods.all.total.calls, 3);
  assert.equal(d.periods.all.total.input, 40);
  assert.equal(d.periods.all.total.unknown, 1);
  assert.equal(d.periods.all.total.priced, 0);
  assert.equal(d.periods.all.total.estimatedUsd, null);
  assert.equal(d.periods.all.total.meanTokens, 23);
  assert.equal(d.periods.all.total.meanMs, 8);
  assert.equal(d.periods.all.total.medianMs, 8);
  assert.equal(d.periods.all.total.p95Ms, 8);
  const files = Array.from({ length: 7 }, (_, i) => ({
    module: "MH2100",
    title: "File " + i,
    anchor: "file-" + i,
    folder: "Tutorials",
    reason: "",
    owner: "",
    status: i === 0 ? "Queued" : "Filed",
    at: new Date(Date.parse(at) + 1000 * i).toISOString(),
  }));
  const list = page(d, "/filing", undefined, undefined, undefined, undefined, [
    ...files,
    ...["Source only", "Notice"].map((status) => ({
      module: "MH2100",
      status,
      title: "Excluded",
      reason: "",
      owner: "",
    })),
  ]);
  assert.doesNotMatch(list, /Excluded|Register history/u);
  assert.match(list, /id="file-6"/u);
  const home = page(d, "/", undefined, undefined, undefined, undefined, files);
  assert.match(home, /href="\/filing#file-6"/u);
  assert.equal(home.match(/href="\/filing#file-/gu)?.length, 6);
  const [first, more] = list.split('class="more-files"');
  assert.equal(first?.match(/data-module=/gu)?.length, 5);
  assert.ok(first?.includes("File 0") && first.includes("File 6"));
  assert.equal(more?.match(/data-module=/gu)?.length, 2);
  assert.match(more ?? "", /Show 2 more/u);
  assert.equal(d.periods.all.total.failures, 1);
  assert.equal(d.periods.all.total.successes, 2);
  assert.match(page(d), /66.7%/u);
  assert.match(page(d, "/stats"), /2 of 3 resolved/u);
  assert.match(page(d), /0 of 3 priced/u);
  assert.match(page(d), /Other \/ unknown/u);
  assert.equal(d.periods.all.total.notes, 1);
  const later = (await f.view(new Date("2026-12-13T16:00Z"))).periods;
  assert.equal(later.all.total.calls, 3);
  assert.equal(later.week.total.calls, 0);
  assert.equal(later.month.total.calls, 3);
  assert.doesNotMatch(JSON.stringify(d), new RegExp(secret, "u"));
  assert.deepEqual(
    (await f.view(new Date("2026-12-13T16:00Z"))).spend.map((s) => s.status),
    ["absent", "absent"],
  );
  await save(path, { ...receipt, summary: { ...summary, calls: 3 } });
  await save(local, { data, digest: sha256("previous") });
  assert.deepEqual(
    (await f.view()).spend.map((s) => s.status),
    ["invalid", "invalid"],
  );
});
it("requires matching registered sources and distinct mirror and filing receipts", async (t) => {
  const f = await fixture(t);
  const source = join(f.base, "sources.json"),
    checks = join(f.base, "checks.json");
  const item = {
    target,
    siteId: sha256("one"),
    path: secret,
    sha256: sha256(secret),
    edition: sha256("edition"),
    role: "lecture",
    week: 1,
    topic: secret,
    relatedEdition: null,
  };
  const body = JSON.stringify({
    schemaVersion: 1,
    producer: "academic-os",
    kind: "lecture-sources",
    sources: [item],
  });
  const feedback = {
    schemaVersion: 1,
    producer: "ntulearn",
    kind: "lecture-checks",
    sourcesSha256: sha256(body),
    checks: [],
  };
  await writeFile(source, body);
  await save(checks, feedback);
  await save(f.file, {
    ...f.config,
    papers: {
      root: join(f.base, "mirror"),
      sourceRoot: join(f.base, "studio"),
    },
    ntulearn: {
      ...f.config.ntulearn,
      lectureSourcesPath: source,
      lectureChecksPath: checks,
    },
  });
  await save(join(f.root, "filing", "lecture-status.json"), {
    schemaVersion: 1,
    preview: false,
    observedAt: at,
    targets: [target],
    sources: 1,
    published: { changed: false, sha256: sha256(body) },
    gaps: [],
  });
  const report = {
    schemaVersion: 1,
    checkedAt: at,
    lastSuccess: at,
    nextRefresh: nextRefresh(new Date(at)),
    outcome: "ready",
    mirror: { digest: sha256("paper"), edition: 1, papers: 4, bytes: 154 },
    transferred: 0,
    bytesTransferred: 0,
    elapsedMs: 31,
    targets: [{ target, held: 0, added: 1, failed: false }],
  };
  await save(join(f.root, "papers", "status.json"), report);
  let d = await f.view();
  assert.deepEqual(
    d.services.slice(-3).map((s) => s.status.state),
    ["pending", "current", "unknown"],
  );
  assert.match(page(d), /1 awaiting comparison/u);
  assert.doesNotMatch(page(d), new RegExp(secret, "u"));
  await save(join(f.root, "papers", "filing.json"), {
    ...report,
    outcome: "attention",
    lastSuccess: null,
    targets: [{ target, held: 1, added: 0, failed: false }],
  });
  await save(checks, { ...feedback, sourcesSha256: sha256("previous") });
  d = await f.view();
  assert.deepEqual(
    d.services.slice(-3).map((s) => s.status.state),
    ["review", "current", "review"],
  );
  await save(join(f.root, "papers", "filing.json"), report);
  assert.equal((await f.view()).services.at(-1)?.status.state, "current");
});
function statusAt(url: string) {
  return (authority: string, extra: Record<string, string> = {}) =>
    new Promise<number | undefined>((resolve, reject) => {
      request(url, { headers: { Host: authority, ...extra } }, (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      })
        .on("error", reject)
        .end();
    });
}
it("requires a private HTTPS pin and matching Serve headers on every request", async (t) => {
  const f = await fixture(t);
  const { url, server } = await serve(f.file, 0);
  t.after(() => {
    server.close();
  });
  const get = statusAt(url);
  const host = "study-mini.tail123.ts.net:8444";
  const origin = `https://${host}`;
  const pin = join(f.base, "dashboard-https.origin");
  const proxy = { "x-forwarded-host": host, "x-forwarded-proto": "https" };
  assert.equal(await get(host, proxy), 403);
  await writeFile(pin, `${origin}\n`, { mode: 0o600 });
  assert.equal(await get(host, proxy), 200);
  assert.equal(await get(host, { ...proxy, origin }), 200);
  const link = {
    ...proxy,
    "sec-fetch-site": "cross-site",
    "sec-fetch-mode": "navigate",
    "sec-fetch-dest": "document",
    "sec-fetch-user": "?1",
  };
  assert.equal(await get(host, link), 200);
  assert.equal(await statusAt(`${url}run`)(host, link), 403);
  assert.equal(await get(host, { ...link, "sec-fetch-user": "?0" }), 403);
  assert.equal(await get(host, { ...link, "sec-fetch-dest": "iframe" }), 403);
  assert.equal(
    await get(host, { ...link, origin: "https://example.org" }),
    403,
  );
  assert.equal(await get(host), 403);
  for (const bad of [
    { origin: `http://${host}` },
    { "x-forwarded-host": "another.tail123.ts.net:8444" },
    { "x-forwarded-proto": "http" },
    { "sec-fetch-site": "cross-site" },
    { "tailscale-funnel-request": "1" },
  ])
    assert.equal(await get(host, { ...proxy, ...bad }), 403);
  assert.equal(await get(new URL(url).host, proxy), 403);
  for (const other of [
    "another.tail123.ts.net:8444",
    "study-mini.tail123.ts.net:9443",
  ])
    assert.equal(
      await get(other, { ...proxy, "x-forwarded-host": other }),
      403,
    );
  await chmod(pin, 0o644);
  assert.equal(await get(host, proxy), 403);
  await chmod(pin, 0o600);
  for (const invalid of [
    "example.org:8444",
    "test.tail123.ts.net:65536",
    "test.tail123.ts.net:1023",
    "test.tail123.ts.net:08444",
    "bad-.tail123.ts.net:8444",
  ]) {
    await writeFile(pin, `https://${invalid}\n`);
    assert.equal(
      await get(invalid, { ...proxy, "x-forwarded-host": invalid }),
      403,
    );
  }
  await rm(pin);
  assert.equal(await get(host, proxy), 403);
  assert.equal(await get(new URL(url).host), 200);
});
it("serves forwarded requests for this machine's current tailnet IPv4 on the same loopback port", async (t) => {
  const f = await fixture(t);
  const nic: NetworkInterfaceInfoIPv4 = {
    family: "IPv4",
    address: "100.85.9.1",
    netmask: "255.255.255.255",
    mac: "00:00:00:00:00:00",
    cidr: "100.85.9.1/32",
    internal: false,
  };
  const assigned = [nic, { ...nic, address: "192.168.0.2" }];
  const { url, server } = await serve(f.file, 0, () => ({ tunnel: assigned }));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/u);
  const port = new URL(url).port;
  const host = `${nic.address}:${port}`;
  const get = statusAt(url);
  assert.equal(await get(host), 200);
  assert.equal(await get(host, { origin: `http://${host}` }), 200);
  assert.equal(await get(host, { origin: new URL(url).origin }), 403);
  assert.equal(await get(host, { "sec-fetch-site": "cross-site" }), 403);
  assert.equal(await get(host, { origin: `https://${host}` }), 403);
  for (const other of [
    `100.85.9.2:${port}`,
    `192.168.0.2:${port}`,
    `unknown.invalid:${port}`,
    `${nic.address}:0`,
    nic.address,
  ])
    assert.equal(await get(other, { "x-forwarded-host": host }), 403);
  assigned.length = 0;
  assert.equal(await get(host), 403);
  assert.equal(await get(new URL(url).host), 200);
});
it("serves only the read-only loopback view and reflects recovery on refresh without changing files", async (t) => {
  const f = await fixture(t);
  const inspect = async () =>
    Promise.all(
      (await readdir(f.base, { recursive: true, withFileTypes: true }))
        .filter((e) => e.isFile())
        .map(async (e) => [
          e.name,
          sha256(await readFile(join(e.parentPath, e.name), "utf8")),
        ]),
    );
  const original = await inspect();
  const { url, server } = await serve(f.file, 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/u);
  const res = await fetch(url);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(
    res.headers.get("content-security-policy") ?? "",
    /default-src 'none'/u,
  );
  const body = await res.text();
  assert.match(body, /Filter sites/u);
  assert.doesNotMatch(
    body,
    /private-content|ZZ9876|<script|<form|https?:\/\//u,
  );
  assert.equal((await fetch(`${url}dashboard.css`)).status, 200);
  for (const [path, title] of [
    ["tasks", "Tasks"],
    ["semesters", "Archive"],
    ["modules", "Modules"],
    ["assessments", "Assessments"],
    ["filing", "Filing decisions"],
    ["schedule", "Daily materials"],
    ["usage", "Est. API"],
    ["stats", "Reader averages"],
  ] as const) {
    const tab = await fetch(url + path);
    assert.equal(tab.status, 200);
    const html = await tab.text();
    assert.ok(html.includes(title));
    assert.doesNotMatch(html, /private-content|<script|<form|https?:\/\//u);
  }
  assert.equal((await fetch(url, { method: "POST" })).status, 405);
  assert.equal((await fetch(`${url}anything`)).status, 404);
  assert.equal(
    (await fetch(url, { headers: { origin: "https://example.invalid" } }))
      .status,
    403,
  );
  const view = async () =>
    JSON.stringify(await (await fetch(`${url}status.json`)).json());
  assert.doesNotMatch(await view(), /private-content|ZZ9876/u);
  assert.deepEqual(await inspect(), original);
  await writeFile(f.health, "{}");
  assert.match(await view(), /"name":"Tasks","status":\{"state":"unknown"/u);
  const date = new Date().toISOString();
  await save(f.health, {
    ...state,
    services: {
      tasks: { ...good, lastSuccess: date, lastAttempt: date },
      calendar: good,
    },
  });
  assert.match(await view(), /"name":"Tasks","status":\{"state":"current"/u);
  await writeFile(f.file, "{}");
  assert.equal((await fetch(url)).status, 503);
});
it("previews a dedicated dashboard service pointing to the compiled entry point", async (t) => {
  const f = await fixture(t);
  const script = fileURLToPath(
    new URL("../../../scripts/install-dashboard-launchd.mjs", import.meta.url),
  );
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [script, "--config", f.file, "--dry-run"],
    { env: { ...process.env, HOME: f.base } },
  );
  const plan = JSON.parse(stdout);
  assert.equal(
    plan.plistPath,
    join(f.base, "Library", "LaunchAgents", `${plan.label}.plist`),
  );
  assert.equal(plan.outcome, "preview");
  assert.equal(plan.port, 4767);
  assert.match(plan.label, /\.dashboard$/u);
  assert.match(plan.programArguments[1], /dashboard\/launchd-runner\.js$/u);
  assert.equal(plan.programArguments.at(-1), f.file);
  assert.match(plan.plist, /KeepAlive/u);
});
it("shows a newer launcher timeout even with a valid earlier morning report", async (t) => {
  const f = await fixture(t);
  const name = join(f.root, "morning-launcher", `${sha256(f.file)}.json`);
  const fresh = await f.view();
  assert.equal(fresh.services[0]?.status.state, "pending");
  await save(name, {
    schemaVersion: 1,
    exitCode: 124,
    status: "timed-out",
    lastAttempt: now.toISOString(),
    lastCompletedAt: startedAt,
    failure: secret,
  });
  const d = await f.view();
  assert.equal(d.services[0]?.status.state, "failed");
  assert.equal(d.services[0]?.status.lastSuccess, startedAt);
  assert.match(page(d), /timed out/u);
  assert.doesNotMatch(page(d), new RegExp(secret, "u"));
  assert.equal(d.routes[1]?.filing.state, "processed");
});
it("requires the filing report to identify the exact completed daily and weekly attempts", async (t) => {
  const f = await fixture(t);
  const changed = "49e71751-785b-4372-a29d-327fb6989488";
  const morning = (dailyId: string, weeklyId: string) =>
    save(f.morning, {
      ...f.report,
      imports: {
        ...f.report.imports,
        attemptId: dailyId,
        weekly: { attemptId: weeklyId },
      },
    });
  const service = (d: Awaited<ReturnType<typeof f.view>>) =>
    d.services.find((s) => s.name === "Morning filing")?.status.state;
  for (const [dailyId, weeklyId] of [
    [changed, other],
    [attemptId, changed],
  ] as const) {
    await morning(dailyId, weeklyId);
    const d = await f.view();
    assert.equal(service(d), "review");
    const route = d.routes[dailyId === changed ? 1 : 0];
    assert.equal(route?.filing.state, "review");
    assert.equal(route?.filing.lastSuccess, null);
    assert.match(page(d), /attempts differ/u);
    if (weeklyId === changed)
      assert.equal(d.routes[1]?.filing.state, "processed");
  }
  await morning(attemptId, other);
  assert.equal(service(await f.view()), "current");
  const after = "2026-12-11T22:55:00.000Z";
  await save(f.daily, { ...f.run, attemptId: changed, finishedAt: after });
  await save(f.status, {
    ...f.ordinary,
    attemptId: changed,
    finishedAt: after,
    sites: f.ordinary.sites.map((s) =>
      s.status === "complete" ? { ...s, lastSuccessfulAt: after } : s,
    ),
  });
  const pending = await f.view();
  assert.equal(service(pending), "pending");
  assert.equal(pending.routes[1]?.filing.lastSuccess, at);
  await rename(f.producer, join(f.base, "offline"));
  assert.equal((await f.view()).routes[1]?.filing.state, "processed");
});

it("counts one retained week across interrupted rollover and separates earlier media from live billing", async (t) => {
  const f = await fixture(t);
  const directory = join(f.root, "filing");
  const cmd = join(directory, "filing-reader.json");
  const item = {
    startedAt: "2026-11-30T16:00:00.000Z",
    model: "gpt-6.3-astra",
    effort: "low",
    status: "complete",
    elapsedMs: 1500,
    usage: {
      input_tokens: 100,
      output_tokens: 10,
      cached_input_tokens: 50,
      reasoning_output_tokens: 2,
      cache_write_input_tokens: 10,
    },
    charged: 110,
    retry: false,
  };
  const week = "2026-11-30";
  const seal = (data: unknown) => ({
    data,
    digest: sha256(JSON.stringify(data)),
  });
  const old = join(directory, `filing-week-${week}.json`);
  await save(old, seal({ version: 1, week, attempts: [item] }));
  await save(
    cmd,
    seal({
      version: 1,
      week,
      attempts: [
        {
          startedAt: item.startedAt,
          packet: secret,
          model: item.model,
          effort: item.effort,
          editions: [],
          status: item.status,
          elapsedMs: item.elapsedMs,
          usage: item.usage,
          charged: item.charged,
          retry: item.retry,
        },
      ],
      saved: [],
    }),
  );
  const install = async (key: string, before: string, again = false) => {
    const row = {
      key,
      recordedAt: "2026-11-30T15:59:59.999Z",
      model: "gpt-6.2-sol",
      elapsedMs: 2500,
      usage: { input_tokens: 100, output_tokens: 12 },
    };
    const rows = again ? [row, row] : [row];
    await save(join(directory, "prior-media.json"), {
      schemaVersion: 1,
      kind: "prior-media",
      before,
      rows,
      digest: sha256(JSON.stringify(rows)),
    });
  };
  await install(sha256(secret), "2026-12-01");
  const view = await f.view();
  assert.deepEqual(view.incomplete, []);
  assert.equal(view.periods.month.total.calls, 1);
  assert.equal(view.periods.all.total.calls, 2);
  assert.equal(view.periods.all.total.meanMs, 2000);
  assert.equal(view.periods.all.total.meanTokens, 111);
  assert.equal(view.periods.all.total.estimatedUsd, 0.00116);
  assert.equal(view.periods.all.total.assumed, 1);
  assert.equal(view.periods.all.total.cachedInput, null);
  assert.equal(view.periods.month.total.cachedInput, 50);
  assert.equal(view.periods.month.total.reasoning, 2);
  assert.equal(view.periods.week.total.calls, 0);
  assert.doesNotMatch(JSON.stringify(view), new RegExp(secret, "u"));
  await rm(cmd);
  assert.deepEqual((await f.view()).periods, view.periods);
  await install(sha256(secret), "2026-12-01", true);
  const collision = await f.view();
  assert.deepEqual(collision.incomplete, ["Media"]);
  assert.equal(collision.periods.all.total.calls, 1);
  await save(old, {});
  const broken = await f.view();
  assert.deepEqual(broken.incomplete, ["Filing", "Media"]);
  assert.equal(broken.periods.all.total.estimatedUsd, null);
});
it("applies per-call cache prices and long context rates without repricing reasoning", () => {
  const known = {
    input_tokens: 100,
    output_tokens: 30,
    cached_input_tokens: 40,
    cache_write_input_tokens: 10,
    reasoning_output_tokens: 25,
  };
  assert.equal(estimatedUsd("gpt-6-luna", known), 0.00002165);
  assert.equal(
    estimatedUsd("gpt-6-luna", {
      input_tokens: 31524,
      cached_input_tokens: 19693,
      output_tokens: 3047,
    }),
    0.00290353,
  );
  assert.equal(estimatedUsd("gpt-6.3-astra", known), 0.001716);
  assert.equal(estimatedUsd("gpt-6.2-sol", known), 0.000429);
  assert.equal(
    estimatedUsd("gpt-6.3-astra", { input_tokens: 272000, output_tokens: 10 }),
    2.1764,
  );
  assert.equal(
    estimatedUsd("gpt-6.3-astra", { input_tokens: 272001, output_tokens: 10 }),
    4.352616,
  );
  assert.equal(
    estimatedUsd("gpt-6.2-sol", { input_tokens: 272001, output_tokens: 10 }),
    1.088154,
  );
  assert.equal(estimatedUsd("unknown", known), null);
  assert.equal(
    estimatedUsd("gpt-6.2-sol", { ...known, cached_input_tokens: 98 }),
    null,
  );
});
it("projects Singapore slots, distinguishes unverified jobs and keeps missing hardware samples unknown", async (t) => {
  assert.equal(
    nextSlot(new Date("2026-12-31T20:59:59Z"), 5),
    "2026-12-31T21:00:00.000Z",
  );
  assert.equal(
    nextSlot(new Date("2026-12-31T22:00Z"), 6),
    "2027-01-01T22:00:00.000Z",
  );
  assert.equal(
    nextSlot(new Date("2027-01-02T11:59Z"), 20, true),
    "2027-01-02T12:00:00.000Z",
  );
  assert.equal(
    nextSlot(new Date("2027-01-02T12:00Z"), 20, true),
    "2027-01-09T12:00:00.000Z",
  );
  const f = await fixture(t);
  assert.ok(
    (await f.view()).schedule.every((s) => !s.confirmed && s.next === null),
  );
  const vm =
    "page size of 100 bytes\nPages active: 3.\nPages wired down: 4.\nPages occupied by compressor: 5.";
  assert.deepEqual(deviceStats('"Device Utilization %"=5', vm, 1600), {
    gpu: 5,
    memory: 1200,
    capacity: 1600,
  });
  assert.deepEqual(deviceStats("", "", 1600), {
    gpu: null,
    memory: null,
    capacity: 1600,
  });
});

it("filters reader usage by model, Singapore day and metric without leaking private labels", async (t) => {
  const f = await fixture(t);
  const clock = new Date("2026-12-11T16:00:00.000Z");
  const rows = [
    {
      model: "gpt-6.2-sol",
      recordedAt: "2026-12-10T15:59:59.999Z",
      usage: { input_tokens: 100, output_tokens: 12 },
    },
    {
      model: "gpt-6.3-astra",
      recordedAt: "2026-12-10T16:00:00.001Z",
      usage: {
        input_tokens: 200,
        output_tokens: 45,
        cached_input_tokens: 50,
        cache_write_input_tokens: 0,
        reasoning_output_tokens: 5,
      },
    },
    {
      model: secret,
      recordedAt: "2026-12-11T15:59:59.999Z",
      usage: { input_tokens: 40, output_tokens: 5 },
    },
  ].map((r, i) => ({
    key: sha256(String(i)),
    recordedAt: r.recordedAt,
    model: r.model,
    elapsedMs: 120,
    usage: r.usage,
  }));
  const path = join(f.root, "filing", "prior-media.json");
  await save(path, {
    schemaVersion: 1,
    kind: "prior-media",
    before: "2026-12-12",
    rows,
    digest: sha256(JSON.stringify(rows)),
  });
  const d = await f.view(clock);
  assert.equal(d.activity.length, 3);
  const a = d.activity.find((r) => r.model === "gpt-6.3-astra");
  assert.equal(a?.date, "2026-12-11");
  assert.equal(a?.reasoning, 5);
  assert.equal(a?.cached, 50);
  assert.ok(Math.abs((a?.savings ?? 0) - 0.00038) < 1e-10);
  assert.equal(
    d.activity.find((r) => r.model === "gpt-6.2-sol")?.hoursAgo,
    null,
  );
  assert.equal(
    d.activity.reduce((n, r) => n + r.input + r.output, 0),
    402,
  );
  assert.doesNotMatch(JSON.stringify(d.activity), new RegExp(secret, "u"));
  const { server, url } = await serve(f.file, 0, undefined, () => clock);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const html = async (suffix: string) => {
    const res = await fetch(`${url}usage${suffix}`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.doesNotMatch(text, /private-content|<script|<form|https?:\/\//u);
    return text;
  };
  assert.match(await html(""), /3 calls · 3 models/u);
  const hour = await html("?range=24h&metric=calls&by=day");
  assert.match(hour, /2 calls · 2 models/u);
  assert.match(hour, /2026-12-11/u);
  assert.doesNotMatch(hour, /<th scope="row">2026-12-10/u);
  assert.match(await html("?by=day"), /<th scope="row">2026-12-10/u);
  const cost = await html(
    "?model=gpt-6.3-astra&source=recordings&metric=cost&by=reader",
  );
  assert.match(cost, /1 calls? · 1 model/u);
  assert.match(cost, /50 cached/u);
  assert.match(cost, /5 reasoning/u);
  assert.match(await html("?source=notes&range=90d"), /No recorded calls/u);
  for (const query of [
    "range=2d",
    "metric=cost&metric=tokens",
    "model=private",
    "path=something",
  ]) {
    assert.equal((await fetch(`${url}usage?${query}`)).status, 404);
  }
});

it("shows partial weekly history failures without chat data and recovers on replay", async (t) => {
  const f = await fixture(t);
  const path = join(f.root, "history-sync-status.json");
  const sync = {
    schemaVersion: 1,
    finishedAt: "2026-12-11T22:59:00+00:00",
    outcome: "partial",
    sources: [
      {
        profile: "mini",
        source: "codex",
        outcome: "completed",
        added: 3,
        updated: 1,
      },
      { profile: "studio.t3", source: "t3", outcome: "failed", error: secret },
    ],
  };
  await save(path, sync);
  const d = await f.view();
  assert.match(page(d), /studio · T3/u);
  assert.doesNotMatch(JSON.stringify(d), new RegExp(secret, "u"));
  assert.equal(
    d.schedule.find((s) => s.title === "Chat history")?.state,
    "failed",
  );
  await save(path, {
    ...sync,
    outcome: "completed",
    sources: sync.sources.map((s) => ({
      ...s,
      outcome: "completed",
      injected: 45,
      stoppedMessages: 14,
    })),
  });
  assert.equal(
    (await f.view()).schedule.find((s) => s.title === "Chat history")?.state,
    "current",
  );
  assert.equal(
    (await f.view(new Date("2026-12-20T00:00:00Z"))).schedule.find(
      (s) => s.title === "Chat history",
    )?.state,
    "overdue",
  );
  await save(path, {
    ...sync,
    outcome: "completed",
    sources: [{ ...sync.sources[0], omittedMessages: 1 }],
  });
  assert.equal(
    (await f.view()).services.find((s) => s.name === "Chat history")?.status
      .state,
    "review",
  );
});

it("uses Singapore profile dates and separates planned tasks, tentative and revised assessments", async (t) => {
  const f = await fixture(t);
  const d = { ...(await f.view()), asOf: "2027-01-01T16:00:00.000Z" };
  const profile = [
    "## Assessment Structure",
    "",
    "| Component | Weight | Timing | Evidence |",
    "| --- | --- | --- | --- |",
    "| Quiz | 20% | 2027-01-02 (tentative) | private-content |",
    "| Final | 60% | 2027-01-03 (revised) | private-content |",
    "| Assignment | 20% | 2027-02-30 | private-content |",
    "| Previous | unknown | 2027-01-01 | private-content |",
    "## Other",
    "| Irrelevant | 25% | 2027-01-02 | private-content |",
  ].join("\n");
  const plans = assessments(profile);
  assert.equal(plans?.length, 4);
  assert.equal(plans?.[2]?.date, null);
  assert.equal(assessments(""), null);
  const modules = [
    {
      code: "AB1234",
      title: "Module",
      materials: null,
      work: {
        open: 1,
        done: 0,
        synced: null,
        dates: ["2027-01-05"],
        items: [{ title: "Study", day: "2027-01-05" }],
      },
      assessments: plans,
    },
  ];
  const render = (route: "/" | "/assessments" | "/modules" | "/tasks") =>
    page(
      d,
      route,
      undefined,
      undefined,
      undefined,
      undefined,
      [],
      null,
      modules,
    );
  assert.match(
    render("/"),
    /Quiz.*Tentative.*Today.*Final.*Revised.*Tomorrow/su,
  );
  assert.match(render("/assessments"), /Upcoming · 2/u);
  assert.doesNotMatch(
    render("/assessments"),
    /2027-01-05|private-content|Irrelevant|2027-02-30/u,
  );
  assert.match(render("/modules"), /Earliest planned work · 2027-01-05/u);
  assert.ok(modules[0]);
  const work = modules[0].work;
  assert.ok(work);
  const entries: { day: string | null; title: string }[] = [
    { day: null, title: "No plan" },
    { day: "2027-01-10", title: "Further out" },
    { day: "2027-01-01", title: "Carry over" },
    { day: "2027-01-02", title: "Start here" },
  ];
  const active = [
    {
      ...modules[0],
      work: { ...work, items: [...work.items, ...entries], open: 5 },
    },
  ];
  const taskHtml = page(
    { ...d, auto: true },
    "/tasks",
    undefined,
    undefined,
    undefined,
    undefined,
    [],
    null,
    active,
  );
  assert.match(
    taskHtml,
    /Carry over.*Start here.*Study.*Further out.*No plan/su,
  );
  assert.match(taskHtml, /data-seconds="120"/u);
  assert.doesNotMatch(taskHtml, /2027-01-05|2027-01-10/u);
  assert.match(
    page({ ...d, auto: true }, "/semesters"),
    /data-seconds="1800"/u,
  );
  assert.match(
    page(
      { ...d, auto: true },
      "/filing",
      undefined,
      undefined,
      undefined,
      undefined,
      [
        {
          status: "Queued",
          module: "AB1234",
          title: "File",
          reason: "",
          owner: "",
        },
      ],
    ),
    /data-seconds="30"/u,
  );
});
