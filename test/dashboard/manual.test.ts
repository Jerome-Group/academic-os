import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { dirname, join } from "node:path";
import { it, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { sha256 } from "../../src/checksum.js";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { approvalPath, handoff } from "../../src/dashboard/selection.js";
import { serve } from "../../src/dashboard/server.js";
import {
  changeJson,
  publishFixture,
  researchFixture,
} from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";

const read = (file: string) => readFile(file, "utf8");
const hints = "Tutorial 6 Hints. Worked solutions for substitution.";
async function setup(t: TestContext) {
  const f = await morningFixture(t);
  const { root, config, configPath, moduleRoot } = f;
  const old = process.env.HOME;
  process.env.HOME = root;
  t.after(() => {
    if (old) process.env.HOME = old;
    else delete process.env.HOME;
  });
  const bin = join(root, ".local/bin");
  await mkdir(bin, { recursive: true });
  const script = fileURLToPath(
    new URL("../fixtures/manual-pull.js", import.meta.url),
  );
  const launcher = join(bin, "academic-os");
  await writeFile(launcher, "#!/bin/sh\nexit 64\n", { mode: 0o700 });
  await writeFile(
    join(bin, "ntulearn"),
    `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`,
    { mode: 0o700 },
  );
  const library = join(config.stateRoot, "library");
  const { project } = await researchFixture(config);
  await mkdir(
    join(project, "10 Source Materials/10 Programme and Project/NTULearn"),
    { recursive: true },
  );
  await writeFile(
    join(project, "00 Project Admin/20 Source Register.json"),
    '{"sources":[]}\n',
  );
  const body = "# URECA programme briefing\n\nFirst release.",
    sourceIdentity = sha256("brief");
  const { schedulePath, coursesPath } = await publishFixture(
    config,
    configPath,
    [
      {
        key: "open-lecture",
        courseId: "one",
        destination: join(library, "lec"),
        items: [],
      },
      {
        key: "new-tutorial",
        courseId: "two",
        destination: join(library, "tut"),
        items: [
          {
            id: "sheet",
            path: "09 Tutorial 5-8/03 Tutorial 6 Hints.txt",
            body: hints,
          },
        ],
      },
      {
        key: "project",
        courseId: "_123_1",
        module: "Research/Example",
        destination: join(library, "research"),
        items: [{ id: "brief", path: "Briefing.md", body, kind: "page" }],
      },
      {
        key: "archive",
        courseId: "old",
        module: "Y1S1/ZZ1234",
        destination: join(library, "old"),
        enabled: false,
      },
    ],
    ["partial", "complete", "complete"],
  );
  const raw = JSON.stringify({
    schemaVersion: 2,
    sourceIdentity,
    kind: "page",
    version: sha256(body),
    sha256: sha256(body),
    bytes: Buffer.byteLength(body),
    relativePath: "Briefing.md",
    originalPath: "Briefing.md",
  });
  const folder = join(library, "research", "Source editions", sourceIdentity);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, `${sha256(raw)}.json`), raw);
  await mkdir(join(moduleRoot, "20 Tutorials"), { recursive: true });
  await writeFile(
    join(moduleRoot, "20 Tutorials/MH2100_Tutorial_06_Questions.txt"),
    "Practice questions",
  );
  await writeFile(
    join(moduleRoot, writtenControlPaths.sourceMap),
    JSON.stringify({
      units: [4, 5].map((i) => ({
        unit: `Handout ${i}`,
        source: {
          topics: ["Integration"],
          lectures: [],
          textbook: [],
          tutorials: [
            {
              block: "Tutorial 06",
              exercises: "Tutorial 6",
              sources: [
                {
                  role: "questions",
                  file: "20 Tutorials/MH2100_Tutorial_06_Questions.txt",
                  locator: "All",
                },
              ],
            },
          ],
        },
      })),
    }),
  );
  await writeFile(join(moduleRoot, writtenControlPaths.curationRegister), "");
  assert.ok(config.ntulearn);
  config.ntulearn.scheduledCourseIds = ["one", "two", "_123_1"];
  await writeFile(configPath, JSON.stringify(config));
  await changeJson(coursesPath, (c) => {
    c.academicOS = { launcher, config: configPath };
    c.statePath = join(config.stateRoot, "state.json");
  });
  const mode = (s: string) => writeFile(join(root, "mode"), s);
  await mode("normal");
  const calls = () => read(join(root, "calls"));
  await writeFile(join(root, "calls"), "");
  const approval = fileURLToPath(
    new URL("../../../scripts/approve-dashboard-runs.mjs", import.meta.url),
  );
  const approve = async (...args: string[]) =>
    JSON.parse(
      (
        await promisify(execFile)(process.execPath, [
          approval,
          "--config",
          configPath,
          ...args,
        ])
      ).stdout,
    );
  let clock = new Date("2026-06-13T06:00:00Z");
  let logins = 0;
  const { server, url } = await serve(
    configPath,
    0,
    undefined,
    () => clock,
    async () => {
      logins++;
    },
  );
  t.after(() => {
    server.close();
  });
  const page = async () => {
    const res = await fetch(`${url}run`);
    assert.equal(res.status, 200);
    return res.text();
  };
  const get = async (label = "Run MH2100") => {
    const html = await page();
    const ticket = [
      ...html.matchAll(/name="run" value="([^"]+)"[^>]*>([^<]+)</gu),
    ].find((m) => m[2] === label)?.[1];
    assert.ok(ticket, html.slice(-1300));
    return ticket;
  };
  const post = async (id: string, origin = url.slice(0, -1)) =>
    (
      await fetch(`${url}run`, {
        method: "POST",
        headers: {
          Origin: origin,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: `run=${id}`,
        redirect: "manual",
      })
    ).status;
  const wait = async () => {
    for (let n = 0; n < 150; n++) {
      const html = await page();
      if (!html.includes('http-equiv="refresh"')) return html;
      await delay(40);
    }
    throw new Error("Run did not settle.");
  };
  const enable = async () => {
    const plan = await approve();
    assert.equal(plan.sites.length, 3);
    assert.equal((await approve("--approve", plan.digest)).status, "enabled");
  };
  return {
    ...f,
    url,
    coursesPath,
    schedulePath,
    mode,
    calls,
    logins: () => logins,
    approve,
    enable,
    page,
    get,
    post,
    wait,
    advance: (ms: number) => {
      clock = new Date(clock.getTime() + ms);
    },
    copy: join(moduleRoot, "20 Tutorials/MH2100_Tutorial_06_Hints.txt"),
  };
}
it("delivers one Module with both roles and then all active targets through real filing", async (t) => {
  const f = await setup(t);
  const schedule = await read(f.schedulePath),
    tasks = await read(f.register);
  await f.enable();
  const ticket = await f.get();
  assert.equal(await f.post(ticket), 303);
  assert.equal(await f.post(ticket), 409);
  const done = await f.wait();
  assert.match(done, />Empty</u);
  assert.match(done, />Verified</u);
  assert.match(done, /Files \+1 · Records \+1 · Lessons \+0 · 20 Tutorials/u);
  assert.doesNotMatch(
    done,
    /new-tutorial|archive|Worked solutions|\.md|\.txt|\.json/u,
  );
  assert.equal(await read(f.copy), hints);
  assert.equal(await f.calls(), "open-lecture\nnew-tutorial\n");
  assert.equal(await f.post(ticket), 403);
  assert.equal(await f.post(await f.get("Run all")), 303);
  const all = await f.wait();
  assert.equal(all.match(/>Verified</gu)?.length, 2, all.slice(-1900));
  assert.match(all, /10 Source Materials/u);
  assert.equal(
    await f.calls(),
    "open-lecture\nnew-tutorial\nopen-lecture\nnew-tutorial\nproject\n",
  );
  assert.equal(await read(f.schedulePath), schedule);
  assert.equal(await read(f.register), tasks);
});
it("binds Run now to the approved HTTPS origin through filing", async (t) => {
  const f = await setup(t);
  await f.enable();
  const host = "study-mini.tail123.ts.net:8444";
  const origin = `https://${host}`;
  const pin = join(dirname(f.configPath), "dashboard-https.origin");
  await writeFile(pin, `${origin}\n`, { mode: 0o600 });
  function send(ticket?: string, from?: string, route = "run") {
    return new Promise<{ status: number | undefined; html: string }>(
      (resolve, reject) => {
        const headers = {
          host,
          "x-forwarded-host": host,
          "x-forwarded-proto": "https",
          ...(from && { origin: from }),
          "content-type": "application/x-www-form-urlencoded",
        };
        request(
          `${f.url}${route}`,
          { method: ticket ? "POST" : "GET", headers },
          (res) => {
            let html = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
              html += chunk;
            });
            res.on("end", () => resolve({ status: res.statusCode, html }));
          },
        )
          .on("error", reject)
          .end(ticket && (route === "run" ? `run=${ticket}` : ticket));
      },
    );
  }
  const view = await send();
  assert.equal(view.status, 200);
  const ticket = /name="run" value="([^"]+)"[^>]*>Run MH2100</u.exec(
    view.html,
  )?.[1];
  assert.ok(ticket);
  assert.equal((await send(ticket)).status, 403);
  assert.equal((await send(ticket, `http://${host}`)).status, 403);
  assert.equal((await send(await f.get(), origin)).status, 403);
  await writeFile(pin, "");
  assert.equal((await send(ticket, origin)).status, 403);
  assert.equal(await f.calls(), "");
  await writeFile(pin, `${origin}\n`);
  assert.equal((await send(ticket, origin)).status, 303);
  assert.match(await f.wait(), />Verified</u);
  assert.equal((await send(ticket, origin)).status, 403);
  assert.equal(await read(f.copy), hints);
  const edit = async () => {
    const key = /name="ticket" value="([^"]+)"/u.exec(
      (await send(undefined, origin, "corrections")).html,
    )?.[1];
    assert.ok(key);
    return "ticket=" + key + "&name=";
  };
  const invalid = await edit();
  assert.equal(
    (await send(invalid + "MH2100_Invalid.pdf", origin, "corrections")).status,
    400,
  );
  const filingPage = (await send(undefined, origin, "filing")).html;
  assert.match(filingPage, /Filing guidance/u);
  assert.match(filingPage, /name="folder"/u);
  assert.equal(
    (await send((await edit()) + "&folder=..%2Fprivate", origin, "corrections"))
      .status,
    400,
  );
  assert.equal(
    (
      await send(
        (await edit()) + "&note=Check+this+topic",
        origin,
        "corrections",
      )
    ).status,
    303,
  );
  assert.match(
    (await send(undefined, origin, "filing")).html,
    /Check this topic/u,
  );
  const stale = await edit();
  const correction = (await edit()) + "MH2100_Tutorial_06_Extra_Hints.txt";
  assert.equal(
    (await send(correction, "https://elsewhere.invalid", "corrections")).status,
    403,
  );
  assert.equal((await send(correction, origin, "corrections")).status, 303);
  assert.equal((await send(correction, origin, "corrections")).status, 403);
  assert.equal(
    (await send(stale + "MH2100_Stale.txt", origin, "corrections")).status,
    409,
  );
  assert.match(
    (await send(undefined, origin, "filing")).html,
    /Queued for filing/u,
  );
  assert.equal(await f.post(await f.get()), 303);
  await f.wait();
  assert.equal(
    await read(join(dirname(f.copy), "MH2100_Tutorial_06_Extra_Hints.txt")),
    hints,
  );
  assert.equal(await read(f.copy), hints);
  const login = /name="run" value="([^"]+)"[^>]*>Start sign-in</u.exec(
    (await send()).html,
  )?.[1];
  assert.ok(login);
  assert.doesNotMatch(await f.page(), /Start sign-in/u);
  assert.equal((await send(login, "https://elsewhere.invalid")).status, 403);
  assert.equal(f.logins(), 0);
  assert.equal((await send(login, origin)).status, 303);
  assert.equal((await send(login, origin)).status, 403);
  assert.equal(f.logins(), 1);
  assert.match((await send()).html, /Sign-in requested/u);
  assert.equal(
    await f.calls(),
    "open-lecture\nnew-tutorial\nopen-lecture\nnew-tutorial\n",
  );
});
it("requires opt-in, same-origin one-use selection, current approval and a free handoff", async (t) => {
  const f = await setup(t);
  assert.match(await f.page(), /Manual runs disabled/u);
  await assert.rejects(f.approve("--approve", sha256("old digest")));
  await f.enable();
  await assert.rejects(f.approve("--approve", (await f.approve()).digest));
  const key = await f.get();
  assert.equal(await f.post(key, "https://example.test"), 403);
  assert.equal(await f.post("all"), 403);
  f.advance(600001);
  assert.equal(await f.post(key), 403);
  const live = await f.get();
  await writeFile(f.coursesPath, `${await read(f.coursesPath)}\n`);
  assert.equal(await f.post(live), 409);
  assert.match(await f.page(), /Manual runs disabled/u);
  assert.equal(await f.calls(), "");
  assert.equal(handoff(new Date("2026-06-12T21:30:00Z")), true);
  assert.equal(handoff(new Date("2026-06-12T22:10:00Z")), false);
  assert.ok((await read(approvalPath(f.configPath))).includes("courses"));
});
it("holds overlapping producers and stops a batch on login", async (t) => {
  const f = await setup(t);
  await f.enable();
  for (const [mode, result] of [
    ["busy", "Busy"],
    ["login", "Sign in"],
  ] as const) {
    await f.mode(mode);
    assert.equal(await f.post(await f.get("Run all")), 303);
    const page = await f.wait();
    assert.ok(page.includes(`>${result}<`) && page.includes(">Held<"));
  }
  assert.equal(await f.calls(), "open-lecture\nopen-lecture\n");
  assert.match(await (await fetch(f.url)).text(), /Sign in again/u);
  await f.mode("normal");
  assert.equal(await f.post(await f.get()), 303);
  assert.match(await f.wait(), /Access observed/u);
  assert.doesNotMatch(await (await fetch(f.url)).text(), /Sign in again/u);
});
it("rejects stale, mismatched and preview receipts and recovers on a fresh pull", async (t) => {
  const f = await setup(t);
  await f.enable();
  for (const mode of ["stale", "mismatch", "preview", "normal"]) {
    await f.mode(mode);
    assert.equal(await f.post(await f.get("Run Example")), 303);
    const page = await f.wait();
    if (mode === "normal") assert.match(page, />Verified</u);
    else {
      assert.match(page, />Check receipt</u);
      assert.doesNotMatch(page, />Verified</u);
    }
  }
});
it("detects edited academic bytes after a successful producer return", async (t) => {
  const f = await setup(t);
  await f.enable();
  await f.mode("tamper");
  assert.equal(await f.post(await f.get()), 303);
  const page = await f.wait();
  assert.match(page, />Check receipt</u);
  assert.doesNotMatch(page, />Verified</u);
  assert.equal(await read(f.copy), "Edited copy");
});

it("checks the filed lesson and its plain text before claiming delivery", async (t) => {
  for (const mode of ["normal", "lesson-edit", "attachment-edit"]) {
    await t.test(mode, async (inner) => {
      const f = await setup(inner);
      const dir = join(f.config.stateRoot, "library/tut");
      const item = {
        id: "clip",
        title: "Tutorial",
        date: "2026-09-15",
        week: 6,
        purpose: "Tutorial",
        videoPath: join(dir, "v.mp4"),
        videoSha256: sha256("clip"),
        textPath: join(dir, "v.txt"),
        textSha256: sha256("transcript"),
        markdownPath: join(dir, "lesson.md"),
        markdownSha256: sha256("# Example"),
        assets: [],
        notes: "",
      };
      await writeFile(item.videoPath, "clip");
      await writeFile(item.textPath, "transcript");
      await writeFile(item.markdownPath, "# Example");
      await writeFile(
        join(dir, "recordings.json"),
        JSON.stringify({
          siteId: sha256("two"),
          status: "complete",
          errors: [],
          recordings: [item],
        }),
      );
      await f.enable();
      await f.mode(mode);
      assert.equal(await f.post(await f.get()), 303);
      const html = await f.wait();
      assert.equal(
        html.includes(">Verified<"),
        mode === "normal",
        html.slice(-1360),
      );
      if (mode === "normal") assert.match(html, /Lessons \+1/u);
      else {
        assert.match(html, />Check receipt</u);
        const folder = join(f.moduleRoot, "Media Gallery/Week 6");
        const base = "MH2100-2026-09-15-Tutorial";
        const path =
          mode === "lesson-edit"
            ? join(folder, `${base}.md`)
            : join(folder, "assets", `${base}.txt`);
        assert.equal(await read(path), "Local revision");
      }
    });
  }
});
