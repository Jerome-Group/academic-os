import assert from "node:assert/strict";
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { extname, join } from "node:path";
import { it, type TestContext } from "node:test";
import { sha256 } from "../../src/checksum.js";
import { writtenControlPaths as paths } from "../../src/conformance/control-paths.js";
import { readSourceMap } from "../../src/conformance/source-map.js";
import { moduleDecisions } from "../../src/conformance/validate-curation-register.js";
import { fileImports } from "../../src/curation/file.js";
import {
  readBoard,
  requestChange,
  requestName,
  saveBoard,
} from "../../src/curation/owner.js";
import { FilingReader } from "../../src/curation/reader.js";
import { editionKey } from "../../src/imports/records.js";
import { filingDue } from "../../src/routine/material-trigger.js";
import {
  type Course,
  publishFixture,
  researchFixture,
} from "../fixtures/imports.js";
import { morningFixture } from "../fixtures/morning.js";
import { paper } from "../fixtures/paper.js";
import { recordBehaviorEvidence } from "../support/rule-evidence.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const lecture = "main";
const issued = {
  id: "sheet",
  path: "09 Tutorial 5-8/03 Tutorial 6 Hints.txt",
  body: "Tutorial 6 Hints. Worked solutions for substitution.",
};
const item = {
  id: "notice",
  kind: "announcement" as const,
  path: "Changes/Room.md",
  body: "The due date changed to 7 June. Please meet in room A.",
};
const key = (body: string, id = "sheet", site = lecture) =>
  editionKey(sha256(site), {
    sourceIdentity: sha256(id),
    version: sha256(body),
    sha256: sha256(body),
  });
const destination = "20 Tutorials/MH2100_Tutorial_06_Hints.txt";
const read = (file: string) => readFile(file, "utf8");
const empty = `${JSON.stringify({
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
})}\n`;

async function fixture(t: TestContext) {
  const f = await morningFixture(t);
  const dir = join(f.config.stateRoot, "library", "lecture");
  const site: Course = {
    key: "lecture",
    courseId: lecture,
    destination: dir,
    items: [issued, item],
  };
  const map = join(f.moduleRoot, paths.sourceMap),
    register = join(f.moduleRoot, paths.curationRegister),
    copy = join(f.moduleRoot, destination);
  const save = () => writeFile(f.configPath, JSON.stringify(f.config));
  const publish = (
    courses: Course[] = [site],
    status: Parameters<typeof publishFixture>[3] = [],
  ) => publishFixture(f.config, f.configPath, courses, status);
  const { schedulePath } = await publish();
  await mkdir(join(f.moduleRoot, "20 Tutorials"), { recursive: true });
  await writeFile(
    join(f.moduleRoot, "20 Tutorials/MH2100_Tutorial_06_Questions.txt"),
    "Practice questions",
  );
  await writeFile(map, empty);
  await writeFile(register, "");
  const run = async (command: string[], expected: number) => {
    const r = await runCli(...command, "--config", f.configPath, "--json");
    assert.equal(r.exitCode, expected, (r.stdout + r.stderr).slice(0, 2500));
    return JSON.parse(r.stdout);
  };
  const file = (expected = 0, ...flags: string[]) =>
    run(["imports", "file", ...flags], expected);
  const morning = (expected = 0) => run(["routine", "morning"], expected);
  return {
    ...f,
    dir,
    site,
    map,
    register,
    copy,
    save,
    publish,
    schedulePath,
    file,
    morning,
  };
}

it("leaves staged and interrupted work untouched until manual filing, then recovers missing links and copies", async (t) => {
  const f = await fixture(t);
  delete f.config.ntulearn?.schedulePath;
  await f.save();
  await rm(f.schedulePath);
  const pending = join(
    f.config.stateRoot,
    "filing",
    `${sha256(lecture)}.pending.json`,
  );
  await mkdir(join(f.config.stateRoot, "filing"), {
    recursive: true,
    mode: 0o700,
  });
  await writeFile(pending, "staged");
  assert.equal((await f.morning()).imports, undefined);
  assert.equal(await read(pending), "staged");
  assert.deepEqual(await readdir(join(f.moduleRoot, "20 Tutorials")), [
    "MH2100_Tutorial_06_Questions.txt",
  ]);
  await rm(pending);
  const human = await runCli(
    "imports",
    "file",
    "--config",
    f.configPath,
    "--preview",
    "--site",
    "lecture",
  );
  assert.equal(human.exitCode, 0);
  assert.ok(human.stdout.includes(destination));
  assert.match(human.stdout, /Preview.*module sites[\s\S]+room A/u);
  const preview = await f.file(0, "--preview", "--site", "lecture");
  assert.deepEqual(preview.modules[0].placed, [destination]);
  assert.equal(await read(f.map), empty);
  assert.equal(await read(f.register), "");
  const beforeTasks = await read(join(f.moduleRoot, paths.taskRegister));
  const result = await f.file();
  assert.equal(result.modules[0].recorded, 2);
  assert.match(result.modules[0].notices[0].summary, /room A/u);
  assert.equal(await read(f.copy), issued.body);
  const after = await read(f.register),
    map = await read(f.map);
  assert.equal(
    moduleDecisions(after).get(key(issued.body))?.placement?.role,
    "hints",
  );
  const observed = readSourceMap(map);
  assert.equal(observed.kind, "valid");
  for (const row of observed.units)
    assert.deepEqual(
      row.source.tutorials.flatMap((b) =>
        typeof b === "string" ? [] : b.sources.map((s) => s.role),
      ),
      ["questions", "hints"],
    );
  await rm(f.copy);
  await writeFile(f.map, empty);
  const recovered = await f.file();
  assert.equal(recovered.modules[0].recorded, 0);
  assert.equal(await read(f.map), map);
  await rm(join(f.config.stateRoot, "filing", "index.sqlite"), { force: true });
  const retry = await f.file();
  recordBehaviorEvidence("MF-CURATION-006", () =>
    assert.equal(retry.modules[0].changed, false),
  );
  assert.equal(await read(f.copy), issued.body);
  assert.equal(await read(f.register), after);
  const corrected = destination.replace("_Hints", "_2026_Hints");
  const legacy = destination.replace("_Hints", "_2025-2026_Hints");
  const retained = after.replaceAll(destination, legacy);
  await writeFile(f.register, retained);
  await rm(f.copy);
  await writeFile(f.map, empty);
  const restored = await f.file();
  assert.deepEqual(restored.modules[0].placed, [legacy]);
  assert.equal(await read(f.register), retained);
  const renamed =
    retained +
    JSON.stringify({
      schema_version: 4,
      edition: key(issued.body),
      timestamp: "2026-10-10T12:13:14Z",
      rename: { from: legacy, to: corrected, sha256: sha256(issued.body) },
    }) +
    "\n";
  await writeFile(f.register, renamed);
  await rm(join(f.moduleRoot, legacy));
  await writeFile(f.map, empty);
  const replay = await f.file();
  assert.deepEqual(replay.modules[0].placed, [corrected]);
  assert.equal(await read(join(f.moduleRoot, corrected)), issued.body);
  assert.equal(await read(f.map), map.replaceAll(destination, corrected));
  assert.equal(await read(f.register), renamed);
  await assert.rejects(read(join(f.moduleRoot, legacy)), { code: "ENOENT" });
  await assert.rejects(read(f.copy), { code: "ENOENT" });
  assert.equal(await read(join(f.moduleRoot, paths.taskRegister)), beforeTasks);
});

it("opens a static module index without contacting the provider and preserves local edits", async (t) => {
  const f = await fixture(t);
  const index = join(f.moduleRoot, "NTULearn.html");
  const sensitive = {
    ...item,
    body: 'Use room <script>alert("meeting")</script> & check the due date.',
  };
  await f.publish([{ ...f.site, items: [issued, sensitive] }]);
  await f.morning();
  const html = await read(index);
  assert.ok(
    html.includes('href="20%20Tutorials/MH2100_Tutorial_06_Hints.txt"'),
  );
  assert.ok(html.includes("file:///"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.doesNotMatch(html, /<script|https?:\/\//iu);
  const again = await f.file();
  assert.equal(again.modules[0].overview.changed, false);
  const capture = join(f.moduleRoot, `.swap-${sha256("NTULearn.html")}`);
  await writeFile(capture, "personal notes");
  const held = await f.file(2);
  assert.match(held.gaps.join(" "), /exchange/u);
  assert.equal(await read(capture), "personal notes");
  const body = html.slice(html.indexOf("\n") + 1);
  const prior = `${body} earlier`;
  await writeFile(
    capture,
    html.replace(sha256(body), sha256(prior)).replace(body, prior),
  );
  const finished = await f.file();
  assert.equal(finished.modules[0].overview.changed, true);
  await assert.rejects(read(capture), { code: "ENOENT" });
  assert.equal(await read(index), html);
  await rm(index);
  const restore = await f.file();
  assert.equal(restore.modules[0].overview.changed, true);
  assert.equal(await read(index), html);
  await writeFile(index, `${html}my notes`);
  const conflict = await f.file(2);
  assert.match(conflict.gaps.join(" "), /edited or unrelated/u);
  assert.equal(await read(index), `${html}my notes`);
});

it("delivers the same bytes and links through an isolated connected morning and a deliberate manual pull", async (t) => {
  const a = await fixture(t),
    b = await fixture(t);
  const manual = await a.file();
  assert.equal(manual.mode, "manual");
  const morning = await b.morning();
  assert.equal(morning.imports.sites[0].status, "current");
  assert.match(morning.decisions.join(" "), /room A/u);
  assert.equal(await read(a.map), await read(b.map));
  assert.equal(await read(a.copy), await read(b.copy));
  assert.deepEqual(
    [...moduleDecisions(await read(a.register)).keys()],
    [...moduleDecisions(await read(b.register)).keys()],
  );
  const next = await b.morning();
  assert.deepEqual(next.changed, []);
  assert.equal(next.work.checked, 0);
  assert.equal(next.imports.hashed, 0);
  assert.ok(!next.decisions.some((s: string) => s.includes("room A")));
});

it("keeps revised bytes, reordered sources, split identities and edited student copies distinct", async (t) => {
  const f = await fixture(t);
  await f.file();
  const tut = {
    ...f.site,
    courseId: "tut",
    key: "tut",
    destination: join(f.config.stateRoot, "library", "tut"),
    items: [issued],
  };
  const revised = { ...issued, body: `${issued.body} Revised example.` };
  await f.publish([
    { ...f.site, items: [revised, { ...item, body: "Use room B instead." }] },
    tut,
  ]);
  const next = await f.file();
  const suffix = sha256(revised.body).slice(0, 10);
  assert.equal(await read(f.copy), issued.body);
  assert.equal(
    await read(f.copy.replace(".txt", `_Edition${suffix}.txt`)),
    revised.body,
  );
  assert.equal(next.modules[1].placed.length, 0);
  assert.match(next.modules[0].notices[0].summary, /room B/u);
  assert.equal(moduleDecisions(await read(f.register)).size, 5);
  await f.publish([
    { ...f.site, items: [{ ...revised, path: "02 Tutorial 6 Hints.txt" }] },
    tut,
  ]);
  const relisted = (await f.file()).modules[0];
  assert.equal(relisted.overview.changed, true);
  assert.equal(relisted.changedMap, false);
  assert.equal(relisted.recorded, 0);
  assert.deepEqual(relisted.placed, []);
  assert.match(
    await read(join(f.moduleRoot, relisted.overview.name)),
    /02%20Tutorial%206%20Hints.txt/u,
  );
  assert.equal((await f.file()).modules[0].changed, false);
  await writeFile(f.copy, "My working");
  const report = await f.file(2);
  assert.match(report.gaps.join(" "), /local edit|different bytes/u);
  assert.equal(await read(f.copy), "My working");
});

it("restores a de-listed copy and links from the prior decision without adopting replacement bytes", async (t) => {
  const f = await fixture(t);
  await f.file();
  const register = await read(f.register),
    map = await read(f.map);
  await f.publish([{ ...f.site, items: [item] }]);
  await rm(f.copy);
  await writeFile(f.map, empty);
  const recovered = await f.file();
  assert.deepEqual(recovered.modules[0].placed, [destination]);
  assert.equal(await read(f.copy), issued.body);
  assert.equal(await read(f.map), map);
  assert.equal(await read(f.register), register);
  await writeFile(join(f.dir, issued.path), "Unrelated replacement");
  await writeFile(f.map, empty);
  await f.file();
  assert.equal(await read(f.map), map);
  await rm(f.copy);
  const lost = await f.file(2);
  assert.match(lost.gaps.join(" "), /earlier edition/u);
  assert.equal(await read(f.register), register);
  await assert.rejects(read(f.copy), { code: "ENOENT" });
  await writeFile(join(f.dir, issued.path), issued.body);
  assert.deepEqual((await f.file()).modules[0].placed, [destination]);
  assert.equal((await f.file()).modules[0].changed, false);
});

it("uses only admitted partial material on manual runs and isolates failed sites and conflicting files", async (t) => {
  const f = await fixture(t);
  const unavailable = {
    ...f.site,
    courseId: "two",
    key: "refused",
    destination: join(f.config.stateRoot, "library", "refused"),
  };
  await f.publish([unavailable, f.site], ["refused", "partial"]);
  await f.morning(2);
  assert.equal(await read(f.register), "");
  const result = await f.file(2);
  assert.match(result.gaps.join(" "), /partial/u);
  assert.match(result.gaps.join(" "), /refused/u);
  assert.equal(await read(f.copy), issued.body);
  await rm(f.copy);
  const original = join(f.dir, issued.path);
  await symlink(original, f.copy);
  const before = await lstat(f.copy, { bigint: true });
  const rejected = await f.file(2);
  const issue = rejected.modules[0].issues.find(
    ({ edition }: { edition: string }) => edition === key(issued.body),
  );
  assert.equal(issue?.path, issued.path);
  assert.match(issue?.reason ?? "", /is a symbolic link/u);
  const after = await lstat(f.copy, { bigint: true });
  assert.ok(after.isSymbolicLink());
  assert.deepEqual(
    [after.dev, after.ino, after.ctimeNs],
    [before.dev, before.ino, before.ctimeNs],
  );
  assert.equal(await readlink(f.copy), original);
  assert.equal(await read(original), issued.body);
});

it("promotes a verified retained attachment without borrowing the latest producer attempt", async (t) => {
  const f = await fixture(t);
  const digest = sha256(issued.body),
    source = sha256(issued.id);
  const archive = join(f.dir, "Source editions", source);
  const body = JSON.stringify({
    schemaVersion: 2,
    sourceIdentity: source,
    kind: "attachment",
    version: digest,
    relativePath: issued.path,
    bytes: Buffer.byteLength(issued.body),
    sha256: digest,
  });
  await mkdir(archive, { recursive: true });
  const receipt = sha256(body);
  const journal = join(archive, `${receipt}.json`);
  await writeFile(journal, body);
  await f.publish([{ ...f.site, items: [item] }]);
  const path = join(f.root, "review.json");
  await writeFile(
    path,
    JSON.stringify([
      {
        decision: "curated",
        edition: key(issued.body),
        archive: { siteId: sha256(lecture), sourceIdentity: source, receipt },
        evidence: "Checked both pages",
        placement: {
          destination,
          role: "hints",
          units: ["Handout 4", "Handout 5"],
          section: "tutorials",
          locator: "Both pages",
          block: "Tutorial 06",
        },
      },
    ]),
  );
  await f.file(0, "--decisions", path);
  assert.equal(
    moduleDecisions(await read(f.register)).get(key(issued.body))?.attempt,
    null,
  );
  await rm(f.copy);
  await f.file();
  assert.equal(await read(f.copy), issued.body);
  await writeFile(journal, `${body} `);
  assert.match((await f.file(2)).gaps.join(" "), /receipt/iu);
});

it("surfaces a late deadline change and withholds a relabelled answer despite identical bytes", async (t) => {
  const f = await fixture(t);
  await f.file();
  const ambiguous = {
    ...issued,
    id: "other",
    path: "Tutorial 07 Questions.txt",
  };
  const change = {
    ...item,
    body:
      "Please read the general guidance. " +
      "Earlier lecture overview. ".repeat(380) +
      "The submission deadline moved to 14 June at 21:00.",
  };
  await f.publish([{ ...f.site, items: [ambiguous, change] }]);
  const report = await f.file(2);
  const site = report.modules[0];
  assert.match(site.notices[0].summary, /14 June at 21:00/u);
  assert.match(site.issues[0].reason, /printed number|protected|conflict/iu);
  assert.equal(site.issues[0].path, ambiguous.path);
  assert.equal(
    moduleDecisions(await read(f.register)).has(key(issued.body, ambiguous.id)),
    false,
  );
  assert.doesNotMatch(await read(f.map), /Tutorial 07/u);
  assert.equal(await read(f.copy), issued.body);
});

it("files printed topics and grouped activities but holds contradictory headings and duplicate weeks", async (t) => {
  const f = await fixture(t);
  const definition = join(f.moduleRoot, paths.definition);
  const data = JSON.parse(await read(definition));
  data.structure.tutorials = {
    layout: "grouped",
    groups: ["Tutorial 02"],
    evidence: ["course-site"],
  };
  data.structure.projects = { enabled: true, evidence: ["course-site"] };
  await writeFile(definition, JSON.stringify(data));
  for (const folder of [
    "10 Learning Materials/10 Lecture Materials",
    "20 Tutorials/Tutorial 02",
    "40 Projects and Labs/10 Projects/10 Briefs",
  ])
    await mkdir(join(f.moduleRoot, folder), { recursive: true });
  await writeFile(
    f.map,
    JSON.stringify({
      units: [
        {
          unit: "Week 02",
          source: {
            topics: ["Integration"],
            lectures: [],
            textbook: [],
            tutorials: [],
          },
        },
      ],
    }),
  );
  const materials = [
    {
      id: "topic",
      path: "03 Topic 2. Line Integrals/01 Line Integrals (2).txt",
      body: "MH2100 Calculus III Line Integrals",
    },
    {
      id: "activity",
      path: "02 Week 2/01 Session 2 Pre-Tutorial Activity.txt",
      body: "Tutorial 2: Integration. Learning objectives",
    },
    {
      id: "brief",
      path: "04 Group_Project_info/01 Project_Proposal.txt",
      body: "Project proposal rubric (20%)",
    },
    {
      id: "clash",
      path: "Tutorial 02 Questions.txt",
      body: "Tutorial 3 Questions for discussion.",
    },
    {
      id: "copy-a",
      path: "Week 1 Credits.txt",
      body: "Credits for illustrations.",
    },
    {
      id: "copy-b",
      path: "Week 2 Credits.txt",
      body: "Credits for illustrations.",
    },
    {
      id: "other",
      path: "Lecture Notes.txt",
      body: "MH3300 Foundations, Week 1",
    },
    {
      id: "moved",
      path: "Week 4 Lecture Slides.txt",
      body: "MH2100 Week 6 Lecture",
    },
  ];
  await f.publish([{ ...f.site, items: materials }]);
  const preview = await f.file(2, "--preview");
  assert.equal(await read(f.register), "");
  assert.equal(preview.modules[0].proposals.length, 3);
  const result = await f.file(2);
  const site = result.modules[0];
  assert.equal(site.placed.length, 3);
  assert.equal(site.issues.length, 5);
  assert.deepEqual(site.runs, []);
  assert.match(
    site.issues.map((i: { reason: string }) => i.reason).join(" "),
    /MH3300/,
  );
  assert.equal(
    await read(
      join(
        f.moduleRoot,
        "10 Learning Materials/10 Lecture Materials/MH2100_Topic_02_Line_Integrals.txt",
      ),
    ),
    materials[0]?.body,
  );
  assert.match(
    site.placed.join(" "),
    /20 Tutorials\/Tutorial 02\/MH2100_Tutorial_02/,
  );
  assert.match(site.placed.join(" "), /10 Projects\/10 Briefs\/MH2100_Project/);
  const register = await read(f.register);
  assert.equal(moduleDecisions(register).size, 3);
  assert.match(register, /Session 2 Pre-Tutorial Activity/);
  assert.match(await read(f.map), /Tutorial 02/);
  assert.match(
    await read(join(f.moduleRoot, "NTULearn.html")),
    /MH2100_Topic_02_Line_Integrals/,
  );
  assert.deepEqual((await f.file(2)).modules[0].placed, []);
  assert.equal(await read(f.register), register);
});

it("splits large reader packets without losing prior placements or charging twice", async (t) => {
  const f = await fixture(t);
  assert.ok(f.config.ntulearn);
  const reader = join(f.root, "reader");
  await writeFile(
    reader,
    `#!/usr/bin/env node
const fs = require("node:fs");
const [packet] = JSON.parse(fs.readFileSync(0, "utf8").trim().split("\\n").at(-1));
const items = packet.items.map(({id, precedents}) => ({
  id, kind:"resource", role:"resource", stem:"Guide", units:[], block:"",
  missing:"", evidence:precedents?.[0]?.destination ?? "missing"
}));
console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:JSON.stringify({items})}}));
console.log(JSON.stringify({type:"turn.completed"}));
`,
    { mode: 0o700 },
  );
  f.config.ntulearn.codexPath = reader;
  const destination = "90 Resources/00 Unclassified/Guide.pdf";
  const items = Array.from({ length: 6 }, (_, i) => ({
    id: sha256(String(i)),
    name: "Guide.pdf",
    kind: "attachment",
    body: "课".repeat(760),
    precedents: Array.from({ length: 3 }, () => ({
      name: "A".repeat(150),
      destination,
    })),
  }));
  const run = async () => {
    const filing = new FilingReader(f.root, f.config.ntulearn, new Date());
    const choices: string[] = [];
    await filing.read(
      { items, units: [] },
      "definition",
      async (a) => {
        choices.push(a.evidence);
        return undefined;
      },
      (_, e) => {
        throw e;
      },
    );
    assert.deepEqual(
      choices,
      items.map(() => destination),
    );
    return filing.attempts.length;
  };
  assert.equal(await run(), 2);
  assert.equal(await run(), 0);
  const path = join(f.root, "filing-reader.json");
  const { data } = JSON.parse(await read(path));
  while (data.saved.length < 512) data.saved.push(data.saved.at(-1));
  await writeFile(
    path,
    JSON.stringify({ data, digest: sha256(JSON.stringify(data)) }),
  );
  const first = items[0];
  assert.ok(first);
  items.push({ ...first, id: sha256("new edition") });
  assert.equal(await run(), 1);
  assert.equal(await run(), 0);
});

it("routes only revisions with prior evidence to Astra Low and skips idle reader runs", async (t) => {
  const f = await fixture(t);
  assert.ok(f.config.ntulearn);
  const reader = join(f.root, "reader");
  await writeFile(
    reader,
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const model = args[args.indexOf("-m") + 1];
const effort = args.find((arg) => arg.startsWith("model_reasoning_effort="));
const [packet] = JSON.parse(fs.readFileSync(0, "utf8").trim().split("\\n").at(-1));
const items = packet.items.map(({id}) => ({
  id, kind:"resource", role:"resource", stem:"Guide", units:[], block:"",
  missing:"", evidence:model + " " + effort
}));
console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:JSON.stringify({items})}}));
console.log(JSON.stringify({type:"turn.completed"}));
`,
    { mode: 0o700 },
  );
  f.config.ntulearn.codexPath = reader;
  const items = [
    { id: "guide", name: "Setup Guide.pdf" },
    {
      id: "revision",
      name: "Worksheet Erratum.pdf",
      history: ["20 Tutorials/Tutorial_01_Questions.pdf"],
    },
    { id: "no-history", name: "Updated Resource.pdf" },
  ].map((item) => ({
    ...item,
    kind: "attachment",
    body: "Issued material.",
  }));
  const ledgerPath = join(f.root, "filing-reader.json");
  const run = async (pending: typeof items) => {
    const filing = new FilingReader(f.root, f.config.ntulearn, new Date());
    const accepted = new Map<string, string>();
    await filing.read(
      { items: pending, units: [] },
      "definition",
      async ({ id, evidence }) => {
        accepted.set(id, evidence);
        return undefined;
      },
      (_, error) => {
        throw error;
      },
    );
    return { attempts: filing.attempts, accepted };
  };
  assert.deepEqual((await run([])).attempts, []);
  await assert.rejects(lstat(ledgerPath), { code: "ENOENT" });
  const { attempts, accepted } = await run(items);
  assert.deepEqual(
    attempts.map(({ model, effort, editions }) => [model, effort, editions]),
    [
      ["gpt-6-luna", "max", ["guide", "no-history"]],
      ["gpt-6.3-astra", "low", ["revision"]],
    ],
  );
  assert.deepEqual(
    [...accepted],
    [
      ["guide", 'gpt-6-luna model_reasoning_effort="max"'],
      ["no-history", 'gpt-6-luna model_reasoning_effort="max"'],
      ["revision", 'gpt-6.3-astra model_reasoning_effort="low"'],
    ],
  );
  const ledger = await read(ledgerPath);
  assert.deepEqual(await run(items), { attempts: [], accepted });
  assert.equal(await read(ledgerPath), ledger);
  await writeFile(reader, "#!/bin/sh\nexit 1\n");
  const broken = {
    id: "broken",
    name: "New guide.pdf",
    kind: "attachment",
    body: "Reader offline.",
  };
  for (const [entries, expected] of [
    [[broken], ["broken"]],
    [[broken], ["broken"]],
    [[broken], []],
    [[broken, { ...broken, id: "new", name: "New material.pdf" }], ["new"]],
  ] as const) {
    const filing = new FilingReader(
      f.root,
      f.config.ntulearn,
      new Date(),
      true,
    );
    const errors: string[] = [];
    await filing.read(
      { items: [...entries], units: [] },
      "definition",
      async () => assert.fail(),
      (_, error) => errors.push(String(error)),
    );
    const attempted = filing.attempts.flatMap(({ editions }) => editions);
    assert.deepEqual(attempted, expected);
    if (expected[0] !== "broken")
      assert.match(errors.join(" "), /Repeated reader failure/u);
  }
});

it("carries scheduled corrections across manifests and weeks without charging twice", async (t) => {
  const f = await fixture(t);
  await f.file();
  const reader = join(f.root, "weekly-reader");
  await writeFile(
    reader,
    `#!/usr/bin/env node
const fs = require("node:fs");
const [packet] = JSON.parse(fs.readFileSync(0, "utf8").trim().split("\\n").at(-1));
if (packet.items.some(({body}) => body.includes("Fail"))) process.exit(1);
const items = packet.items.map(({id}) => ({
  id, kind:"tutorial", role:"hints", stem:"Tutorial_06_Revised_Hints", units:[],
  block:"", missing:"", evidence:"Issued revised hints."
}));
console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:JSON.stringify({items})}}));
console.log(JSON.stringify({type:"turn.completed",usage:{input_tokens:4,output_tokens:3}}));
`,
    { mode: 0o700 },
  );
  const corrected = {
    ...issued,
    path: issued.path.replace("Hints", "Revised Hints"),
    body: "Revised hints. Synthetic revision.",
  };
  const id = key(corrected.body);
  const sourceIdentity = sha256(issued.id);
  const folder = join(f.dir, "Source editions", sourceIdentity);
  const body = JSON.stringify({
    schemaVersion: 2,
    kind: "attachment",
    sourceIdentity,
    relativePath: corrected.path,
    sha256: sha256(corrected.body),
    version: sha256(corrected.body),
    bytes: Buffer.byteLength(corrected.body),
  });
  await mkdir(folder, { recursive: true });
  const receiptPath = join(folder, `${sha256(body)}.json`);
  const pull = async (stamp: string, items: Course["items"]) => {
    const now = new Date(stamp);
    const { schedule } = await publishFixture(
      f.config,
      f.configPath,
      [{ ...f.site, items: items ?? [] }],
      [],
      now,
    );
    assert.ok(f.config.ntulearn);
    f.config.ntulearn.codexPath = reader;
    f.config.ntulearn.scheduledCourseIds = [lecture];
    const logs = join(f.config.stateRoot, "logs");
    await mkdir(logs, { recursive: true });
    await writeFile(
      join(logs, `${schedule.attemptId}.json`),
      JSON.stringify({
        run: schedule,
        results: [
          {
            key: "lecture",
            status: "complete",
            access: items?.length ? "open" : "empty",
          },
        ],
      }),
    );
    return now;
  };
  const run = async (stamp: string, items: Course["items"]) =>
    fileImports(f.config, await pull(stamp, items), { scheduled: true });

  await writeFile(receiptPath, body);
  const saturday = await run("2027-01-01T22:00:00Z", [corrected]);
  assert.deepEqual(saturday.readerAttempts, []);
  assert.match(saturday.gaps.join(" "), /queued for the week of 2027-01-04/u);
  assert.equal(moduleDecisions(await read(f.register)).has(id), false);
  const earlyReview = join(f.root, "early-review.json");
  await writeFile(
    earlyReview,
    JSON.stringify([
      { edition: id, decision: "source-only", evidence: "Manually reviewed." },
    ]),
  );
  const early = await fileImports(f.config, new Date("2027-01-01T22:01:00Z"), {
    preview: true,
    site: "lecture",
    decisions: earlyReview,
  });
  assert.deepEqual(early.readerAttempts, []);
  assert.deepEqual(early.reviewed, [{ edition: id, status: "planned" }]);
  assert.equal(moduleDecisions(await read(f.register)).has(id), false);

  const sunday = await run("2027-01-02T22:00:00Z", []);
  assert.deepEqual(sunday.readerAttempts, []);
  assert.match(sunday.gaps.join(" "), /queued for the week of 2027-01-04/u);
  await rm(receiptPath);
  const monday = await run("2027-01-03T22:00:00Z", []);
  assert.deepEqual(monday.readerAttempts, []);
  assert.match(monday.gaps.join(" "), /needs its verified retained source/u);
  const listedWithoutReceipt = await run("2027-01-03T22:01:00Z", [corrected]);
  assert.deepEqual(listedWithoutReceipt.readerAttempts, []);
  assert.equal(moduleDecisions(await read(f.register)).has(id), false);
  await writeFile(receiptPath, body);
  const tuesday = await run("2027-01-04T22:00:00Z", []);
  assert.deepEqual(
    tuesday.readerAttempts.map(({ model, effort, charged }) => [
      model,
      effort,
      charged,
    ]),
    [["gpt-6.3-astra", "low", 7]],
  );
  const filed = moduleDecisions(await read(f.register)).get(id);
  assert.ok(filed?.placement);
  assert.equal(filed.archive?.receipt, sha256(body));
  assert.equal(
    await read(join(f.moduleRoot, filed.placement.destination)),
    corrected.body,
  );
  assert.deepEqual((await run("2027-01-05T22:00:00Z", [])).readerAttempts, []);

  const failed = {
    ...corrected,
    body: "Revised hints. Fail this model attempt.",
  };
  const missing = await run("2027-01-06T22:00:00Z", [failed]);
  assert.deepEqual(missing.readerAttempts, []);
  assert.match(missing.gaps.join(" "), /verified retained receipt/u);
  const failedReceipt = JSON.stringify({
    ...JSON.parse(body),
    sha256: sha256(failed.body),
    version: sha256(failed.body),
    bytes: Buffer.byteLength(failed.body),
  });
  await writeFile(join(folder, `${sha256(failedReceipt)}.json`), failedReceipt);
  const queued = await run("2027-01-07T22:00:00Z", [failed]);
  assert.deepEqual(queued.readerAttempts, []);
  const first = await run("2027-01-10T22:00:00Z", [failed]);
  assert.deepEqual(
    first.readerAttempts.map(({ model, status }) => [model, status]),
    [["gpt-6.3-astra", "failed"]],
  );
  const again = await run("2027-01-10T22:00:30Z", [failed]);
  assert.deepEqual(again.readerAttempts, []);
  assert.match(again.gaps.join(" "), /already attempted/u);
  const reviewed = join(f.root, "weekly-review.json");
  const failedId = key(failed.body);
  await writeFile(
    reviewed,
    JSON.stringify([
      {
        edition: failedId,
        decision: "source-only",
        evidence: "Reviewed duplicate.",
      },
    ]),
  );
  const manual = await fileImports(f.config, new Date("2027-01-10T22:01:00Z"), {
    site: "lecture",
    decisions: reviewed,
  });
  assert.deepEqual(manual.readerAttempts, []);
  assert.deepEqual(manual.reviewed, [{ edition: failedId, status: "applied" }]);
});

it("checks unsettled filing daily and verified Unclassified copies weekly", async (t) => {
  const f = await fixture(t);
  const reader = join(f.root, "review-reader");
  const home = "90 Resources/10 Computing Guides";
  const fallback = "90 Resources/00 Unclassified";
  const materials = ["Hold", "Wrong", "Keep", "Guide", "Edited"].map(
    (name) => ({
      id: name,
      path: `${name}/${name}.txt`,
      body: `Issued ${name} material. Computing notes on installing MATLAB.`,
    }),
  );
  const definition = join(f.moduleRoot, paths.definition);
  const data = JSON.parse(await read(definition));
  data.structure.resource_categories = [
    { name: "10 Computing Guides", evidence: ["course-site"] },
  ];
  await writeFile(definition, JSON.stringify(data));
  await mkdir(join(f.moduleRoot, home), { recursive: true });
  await mkdir(join(f.moduleRoot, fallback), { recursive: true });
  await writeFile(
    reader,
    `#!/usr/bin/env node
const assert = require("node:assert/strict");
const args = process.argv.slice(2);
const model = args[args.indexOf("-m") + 1];
const [packet] = JSON.parse(require("node:fs").readFileSync(0, "utf8").trim().split("\\n").at(-1));
const items = packet.items.map(({id, name, history,currentPlacement,ownerGuidance}) => {
  if(ownerGuidance){assert.equal(ownerGuidance,"Move to computing guides");return {id,stem:"Owner_Choice",kind:"resource",role:"resource",units:["Course materials"],block:"",evidence:"Issued guidance.",missing:"",resourceHome:${JSON.stringify(home)}};}
  const stem = name.split("/").at(-1).replace(/\\.txt$/, "");
  const daily = model === "gpt-6.2-sol";
  const weekly = model === "gpt-6.3-astra";
  if (daily&&!currentPlacement) assert.match(history.join(" "), /Earlier proposal needed verification/);
  if (weekly) assert.ok(currentPlacement);
  if(currentPlacement){
    assert.ok(!["Keep"].includes(stem));
    if(stem==="Sunday")return {id,stem:daily?"Sunday_Reference":"Sunday_Setup_Reference",kind:"resource",role:"resource",units:["Course materials"],block:"",evidence:"Source identifies reference.",missing:"",resourceHome:""};
    const fix = stem==="Guide";
    return {id,stem:weekly?"Computing_Guide":stem,kind:fix?"resource":"keep",role:"resource",units:["Course materials"],block:"",evidence:"Check the source against the filed title.",missing:"",resourceHome:fix?${JSON.stringify(home)}:""};
  }
  const hold = stem === "Keep" || (stem === "Hold" && !daily);
  return {
    id, stem, kind: hold ? "hold" : "resource", role: "resource",
    units: ["Course materials"], block: "", evidence: "Issued computing notes.",
    missing: hold ? "confirmed category" : "",
    resourceHome: stem === "Wrong" && !daily ? "bad" : (daily || weekly ? ${JSON.stringify(home)} : "")
  };
});
console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:JSON.stringify({items})}}));
console.log(JSON.stringify({type:"turn.completed",usage:{input_tokens:4,output_tokens:3}}));
`,
    { mode: 0o700 },
  );
  const run = async (stamp: string, items = materials) => {
    const now = new Date(stamp);
    const { schedule } = await publishFixture(
      f.config,
      f.configPath,
      [{ ...f.site, items }],
      [],
      now,
    );
    assert.ok(f.config.ntulearn);
    f.config.ntulearn.codexPath = reader;
    f.config.ntulearn.scheduledCourseIds = [lecture];
    const logs = join(f.config.stateRoot, "logs");
    await mkdir(logs, { recursive: true });
    await writeFile(
      join(logs, `${schedule.attemptId}.json`),
      JSON.stringify({
        run: schedule,
        results: [{ key: "lecture", status: "complete", access: "open" }],
      }),
    );
    return fileImports(f.config, now, { scheduled: true });
  };
  const calls = (result: Awaited<ReturnType<typeof run>>) =>
    result.readerAttempts.map(({ model, effort, editions, charged }) => [
      model,
      effort,
      editions.length,
      charged,
    ]);
  const first = await run("2026-12-31T22:00:00Z");
  assert.deepEqual(calls(first), [["gpt-6-luna", "max", 5, 7]]);
  assert.match(first.gaps.join(" "), /Need confirmed category/u);
  assert.match(first.gaps.join(" "), /Resources folder approved/u);
  assert.deepEqual(calls(await run("2027-01-01T02:00:00Z")), []);
  assert.deepEqual(calls(await run("2027-01-01T21:59:00Z")), []);
  const daily = await run("2027-01-01T22:00:00Z");
  assert.deepEqual(calls(daily), [
    ["gpt-6.2-sol", "low", 3, 7],
    ["gpt-6.2-sol", "low", 2, 7],
  ]);
  assert.equal(daily.modules[0]?.refiled.length, 1, daily.gaps.join(" "));
  assert.equal(
    await read(join(f.moduleRoot, home, "MH2100_Guide.txt")),
    materials[3]?.body,
  );
  assert.match(daily.gaps.join(" "), /Need confirmed category/u);
  const afterDaily = await read(f.register);
  const edits = join(f.moduleRoot, fallback, "MH2100_Edited.txt");
  await writeFile(edits, "Student edit to preserve.");
  assert.deepEqual(calls(await run("2027-01-01T23:00:00Z")), []);
  assert.deepEqual(calls(await run("2027-01-02T22:00:00Z")), []);
  assert.equal(await read(f.register), afterDaily);
  for (const row of materials.filter(({ id }) =>
    ["Hold", "Wrong"].includes(id),
  ))
    assert.equal(
      await read(join(f.moduleRoot, home, `MH2100_${row.id}.txt`)),
      row.body,
    );

  const directory = join(f.config.stateRoot, "filing");
  const board = await readBoard(
    directory,
    sha256(lecture),
    daily.modules[0]?.target ?? "",
  );
  const keep = board.rows.find((r) => r.title === "Keep.txt");
  assert.ok(keep);
  const unplaced = { ...keep };
  assert.ok(
    requestChange(board, unplaced, "", home, "", "", await read(definition)),
  );
  assert.equal(unplaced.requested, "MH2100_Keep.txt");
  assert.match(keep.issue, /confirmed category/u);
  assert.equal(requestName(board, keep, "../MH2100_Invalid.txt"), false);
  assert.equal(requestName(board, keep, "MH2100_Owner.txt"), true);
  await saveBoard(directory, board);
  assert.equal(
    await filingDue(f.config, new Date("2027-01-02T22:59:00Z")),
    false,
  );
  assert.equal(
    await filingDue(f.config, new Date("2027-01-02T23:00:00Z")),
    true,
  );
  const occupied = join(f.moduleRoot, fallback, "MH2100_Owner.txt");
  await writeFile(occupied, "Unrelated local edit.");
  const blocked = await run("2027-01-02T23:00:00Z");
  assert.match(blocked.gaps.join(" "), /different bytes or a local edit/u);
  assert.equal(await read(occupied), "Unrelated local edit.");
  await rm(occupied);
  assert.equal(
    await filingDue(f.config, new Date("2027-01-03T00:00:00Z")),
    true,
  );
  const corrected = await run("2027-01-03T00:00:00Z");
  assert.deepEqual(calls(corrected), []);
  assert.equal(
    await read(join(f.moduleRoot, fallback, "MH2100_Owner.txt")),
    materials[2]?.body,
  );
  const conflict = join(f.root, "conflicting.json");
  await writeFile(
    conflict,
    JSON.stringify([
      {
        edition: keep.edition,
        decision: "source-only",
        evidence: "Conflicting recommendation.",
      },
    ]),
  );
  const disputed = await fileImports(
    f.config,
    new Date("2027-01-03T00:01:00Z"),
    { scheduled: true, decisions: conflict },
  );
  assert.deepEqual(disputed.reviewed, [
    { edition: keep.edition, status: "disputed" },
  ]);
  assert.deepEqual(calls(disputed), []);
  const sunday = {
    id: "Sunday",
    path: "Sunday.txt",
    body: "Issued course reference.",
  };
  const extra = await run("2027-01-03T02:00:00Z", [...materials, sunday]);
  assert.deepEqual(calls(extra), [["gpt-6-luna", "max", 1, 7]]);
  const remaining = [...materials.filter(({ id }) => id !== "Guide"), sunday];
  const weekly = await run("2027-01-03T22:00:00Z", remaining);
  assert.deepEqual(calls(weekly), [
    ["gpt-6.2-sol", "low", 1, 7],
    ["gpt-6.3-astra", "low", 3, 7],
  ]);
  assert.equal(
    await read(join(f.moduleRoot, fallback, "MH2100_Sunday_Reference.txt")),
    sunday.body,
  );
  assert.equal(
    await read(join(f.moduleRoot, home, "MH2100_Computing_Guide.txt")),
    materials[3]?.body,
  );
  assert.equal(weekly.modules[0]?.refiled.length, 2);
  assert.equal(
    await read(join(f.moduleRoot, home, "MH2100_Guide.txt")),
    materials[3]?.body,
  );
  assert.equal(
    await read(join(f.moduleRoot, fallback, "MH2100_Guide.txt")),
    materials[3]?.body,
  );
  assert.equal(await read(edits), "Student edit to preserve.");

  assert.deepEqual(calls(await run("2027-01-04T22:00:00Z", remaining)), [
    ["gpt-6.3-astra", "low", 1, 7],
  ]);
  for (const name of ["Sunday", "Sunday_Reference", "Sunday_Setup_Reference"])
    assert.equal(
      await read(join(f.moduleRoot, fallback, `MH2100_${name}.txt`)),
      sunday.body,
    );
  const afterWeekly = await read(f.register);
  assert.match(afterWeekly, /Sunday_Setup_Reference/u);
  assert.deepEqual(calls(await run("2027-01-05T22:00:00Z", remaining)), []);
  assert.equal(await read(f.register), afterWeekly);
  const latest = await readBoard(directory, board.site, board.target);
  const chosen = latest.rows.find((r) => r.edition === keep.edition);
  assert.ok(chosen);
  assert.ok(
    requestChange(
      latest,
      chosen,
      "",
      home,
      "",
      "Exact destination",
      await read(definition),
    ),
  );
  await saveBoard(directory, latest);
  const moved = await run("2027-01-06T00:00:00Z", remaining);
  assert.deepEqual(calls(moved), []);
  assert.equal(
    await read(join(f.moduleRoot, home, "MH2100_Owner.txt")),
    materials[2]?.body,
  );
  const placed = await readBoard(directory, board.site, board.target);
  const current = placed.rows.find((r) => r.edition === keep.edition);
  assert.ok(current?.confirmed);
  assert.ok(
    requestChange(
      placed,
      current,
      "",
      "",
      "",
      "Move to computing guides",
      await read(definition),
    ),
  );
  await saveBoard(directory, placed);
  const guided = await run("2027-01-06T01:00:00Z", remaining);
  assert.equal(guided.readerAttempts.length, 1, guided.gaps.join(" "));
  assert.equal(
    await read(join(f.moduleRoot, home, "MH2100_Owner_Choice.txt")),
    materials[2]?.body,
  );
  assert.deepEqual(calls(await run("2027-01-06T02:00:00Z", remaining)), []);
  const final = await readBoard(directory, board.site, board.target);
  const item = final.rows.find((r) => r.edition === keep.edition);
  assert.ok(item?.confirmed);
  assert.ok(
    requestChange(
      final,
      item,
      "",
      "",
      "Computing References",
      "",
      await read(definition),
    ),
  );
  await saveBoard(directory, final);
  const created = await run("2027-01-06T03:00:00Z", remaining);
  assert.equal(created.modules[0]?.refiled.length, 1, created.gaps.join(" "));
  assert.equal(
    await read(
      join(
        f.moduleRoot,
        "90 Resources/20 Computing References/MH2100_Owner_Choice.txt",
      ),
    ),
    materials[2]?.body,
  );
});

it("files useful administrative attachments with approved precedent and keeps doubtful files for review", async (t) => {
  const f = await fixture(t);
  const category = "10 Course Administration";
  const home = `90 Resources/${category}`;
  const fallback = "90 Resources/00 Unclassified";
  const definition = join(f.moduleRoot, paths.definition);
  const data = JSON.parse(await read(definition));
  data.structure.resource_categories = [
    { name: category, evidence: ["course-site"] },
  ];
  await writeFile(definition, JSON.stringify(data));
  for (const folder of [home, fallback]) {
    await mkdir(join(f.moduleRoot, folder), { recursive: true });
  }
  const prior = {
    id: "prior-timetable",
    path: "01 Course Information/02 Instructor Timetable and Contacts.txt",
    body: "Instructor Timetable and Contacts. Teaching sessions and consultation arrangements.",
  };
  const priorPath = `${home}/MH2100_Instructor_Timetable_And_Contacts.txt`;
  await f.publish([{ ...f.site, items: [prior] }]);
  const approved = join(f.root, "review.json");
  await writeFile(
    approved,
    JSON.stringify([
      {
        edition: key(prior.body, prior.id),
        decision: "curated",
        evidence: "Issued teaching timetable.",
        placement: {
          destination: priorPath,
          units: ["Course materials"],
          section: "supplementary_materials",
          role: "resource",
          block: "",
          locator: "Whole file",
        },
      },
    ]),
  );
  await f.file(0, "--decisions", approved);

  const schedule = {
    id: "schedule",
    path: "01 Course Information/03 MH2100 AY26-27 S02 Instructor Timetable and Contact List.pdf",
    body: paper(
      "MH2100 AY26-27 S02 Contact List\nTime and location for each teaching session",
      "schedule",
    ),
  };
  const guide = {
    id: "guide",
    path: "Course Guide.txt",
    body: "Course guide, classroom arrangements, and directions to the learning materials.",
  };
  const ambiguous = {
    id: "unclear",
    path: "Information.txt",
    body: "For reading next week.",
  };
  const wrongHome = {
    id: "wrong-home",
    path: "Other Course Guide.txt",
    body: "Alternative course guide and classroom arrangements.",
  };
  const worked = {
    id: "worked-guide",
    path: "Course Guide Worked Solutions.txt",
    body: "Worked solutions to the assessed discussion questions.",
  };
  const privateList = {
    id: "student-list",
    path: "Student List.txt",
    body: "Matriculation number and contact details.",
  };
  await f.publish([
    {
      ...f.site,
      items: [
        prior,
        schedule,
        guide,
        ambiguous,
        wrongHome,
        worked,
        privateList,
      ],
    },
  ]);
  assert.ok(f.config.ntulearn);
  const reader = join(f.root, "synthetic-reader");
  const request = join(f.root, "request.txt");
  f.config.ntulearn.codexPath = reader;
  await f.save();
  const response = [
    [schedule, "Instructor_Timetable_And_Contact_List", home],
    [guide, "Course_Guide", ""],
    [ambiguous, "Information", ""],
    [wrongHome, "Other_Course_Guide", "90 Resources/20 Undeclared"],
    [worked, "Worked_Guide", home],
  ].map(([item, stem, resourceHome]) => {
    assert.ok(item && typeof item === "object");
    return {
      id: key(item.body, item.id),
      kind: item === ambiguous ? "hold" : "resource",
      stem,
      resourceHome,
      role: "resource",
      units: ["Course materials"],
      block: "",
      evidence: "Checked the issued document.",
      missing: item === ambiguous ? "its intended purpose" : "",
    };
  });
  await writeFile(
    reader,
    [
      "#!/bin/sh",
      `/bin/cat > '${request}'`,
      "/bin/cat <<'RESULT'",
      JSON.stringify({
        type: "item.completed",
        item: {
          type: "agent_message",
          text: JSON.stringify({ items: response }),
        },
      }),
      JSON.stringify({ type: "turn.completed" }),
      "RESULT",
      "",
    ].join("\n"),
    { mode: 0o700 },
  );

  const report = await f.file(2);
  const timetable = `${home}/MH2100_Instructor_Timetable_And_Contact_List.pdf`;
  const defaultGuide = `${fallback}/MH2100_Course_Guide.txt`;
  assert.deepEqual(report.modules[0].placed, [timetable, defaultGuide]);
  assert.equal(await read(join(f.moduleRoot, timetable)), schedule.body);
  assert.equal(await read(join(f.moduleRoot, defaultGuide)), guide.body);
  assert.equal(await read(join(f.moduleRoot, priorPath)), prior.body);
  const decisions = moduleDecisions(await read(f.register));
  assert.equal(decisions.size, 3);
  const map = readSourceMap(await read(f.map));
  assert.equal(map.kind, "valid");
  assert.deepEqual(
    map.units.find(({ unit }) => unit === "Course materials")?.source
      .supplementary_materials,
    [priorPath, timetable, defaultGuide],
  );
  const html = await read(join(f.moduleRoot, "NTULearn.html"));
  assert.ok(
    html.includes(
      `href="${timetable.split("/").map(encodeURIComponent).join("/")}"`,
    ),
  );
  assert.match(report.gaps.join(" "), /intended purpose/u);
  assert.match(report.gaps.join(" "), /Resources folder approved/u);
  assert.match(report.gaps.join(" "), /Possible worked material/u);
  assert.match(report.gaps.join(" "), /Possible personal records/u);
  const reviewBoard = await readBoard(
    join(f.config.stateRoot, "filing"),
    sha256(lecture),
    report.modules[0].target,
  );
  const privateItem = reviewBoard.rows.find((r) =>
    r.issue.includes("Possible personal records"),
  );
  assert.ok(privateItem);
  assert.equal(
    requestName(
      reviewBoard,
      privateItem,
      "MH2100_Guide" + extname(privateItem.title),
    ),
    false,
  );

  const sent = await read(request);
  assert.match(sent, /File every supported item/u);
  assert.match(sent, /File issued student-facing administrative references/u);
  assert.match(sent, /comparable previously filed material/u);
  assert.doesNotMatch(sent, /Matriculation number/u);
  const [packet] = JSON.parse(sent.slice(sent.lastIndexOf("\n") + 1));
  assert.deepEqual(packet.resourceHomes, [fallback, home]);
  const material = packet.items.find(
    ({ id }: { id: string }) => id === key(schedule.body, schedule.id),
  );
  assert.equal(material.duplicates, undefined);
  assert.deepEqual(material.precedents, [
    { name: "Instructor Timetable and Contacts.txt", destination: priorPath },
  ]);
});

it("adds one evidence-backed Resources category and resumes its interrupted Definition exchange", async (t) => {
  const f = await fixture(t);
  const definition = join(f.moduleRoot, paths.definition);
  const data = JSON.parse(await read(definition));
  data.structure.resource_categories = [
    { name: "10 Lab References", evidence: ["course-site"] },
  ];
  const before = JSON.stringify(data);
  await writeFile(definition, before);
  for (const folder of ["00 Unclassified", "10 Lab References"])
    await mkdir(join(f.moduleRoot, "90 Resources", folder), {
      recursive: true,
    });
  const materials = [
    {
      id: "schedule",
      path: "Course Schedule.txt",
      body: "Teaching dates, class locations and consultation hours.",
      stem: "Course_Schedule",
    },
    {
      id: "instructor",
      path: "Instructor Contact Guide.txt",
      body: "Instructor roles and consultation contact information.",
      stem: "Instructor_Contact_Guide",
    },
  ];
  await f.publish([{ ...f.site, items: materials }]);
  assert.ok(f.config.ntulearn);
  const reader = join(f.root, "reader");
  f.config.ntulearn.codexPath = reader;
  await f.save();
  const response = materials.map(({ id, body, stem }) => ({
    id: key(body, id),
    kind: "resource",
    role: "resource",
    stem,
    newResourceCategory: "Course Logistics",
    resourceHome: "",
    units: ["Course materials"],
    block: "",
    evidence: "Issued logistical information used throughout the offering.",
    missing: "",
  }));
  await writeFile(
    reader,
    [
      "#!/bin/sh",
      "/bin/cat >/dev/null",
      "/bin/cat <<'RESULT'",
      JSON.stringify({
        type: "item.completed",
        item: {
          type: "agent_message",
          text: JSON.stringify({ items: response }),
        },
      }),
      JSON.stringify({ type: "turn.completed" }),
      "RESULT",
      "",
    ].join("\n"),
    { mode: 0o700 },
  );
  const category = "20 Course Logistics";
  const home = `90 Resources/${category}`;
  const destinations = materials.map(
    ({ stem }) => `${home}/MH2100_${stem}.txt`,
  );
  const preview = await f.file(0, "--preview");
  assert.deepEqual(preview.modules[0].placed, destinations);
  assert.equal(await read(definition), before);
  assert.equal(await read(f.register), "");
  await assert.rejects(lstat(join(f.moduleRoot, home)), { code: "ENOENT" });

  const capture = join(
    f.moduleRoot,
    "00 Module Admin",
    `.swap-${sha256("10 Module Definition.json")}`,
  );
  await writeFile(capture, "intervening exchange");
  const interrupted = await f.file(2);
  assert.match(interrupted.gaps.join(" "), /exchange/u);
  assert.equal(await read(definition), before);
  assert.equal(await read(f.map), empty);
  assert.equal(await read(f.register), "");
  for (const [i, destination] of destinations.entries())
    assert.equal(
      await read(join(f.moduleRoot, destination)),
      materials[i]?.body,
    );
  await writeFile(definition, `${before}\n`);
  const disputed = await f.file(2);
  assert.match(disputed.gaps.join(" "), /Filing target changed/u);
  assert.equal(await read(definition), `${before}\n`);
  assert.equal(await read(capture), "intervening exchange");
  await writeFile(definition, before);
  await rm(capture);

  const resumed = await f.file();
  assert.deepEqual(resumed.readerAttempts, []);
  const saved = JSON.parse(await read(definition));
  const evidence = `ntulearn-resource-${response[0]?.id}`;
  assert.deepEqual(saved, {
    ...data,
    structure: {
      ...data.structure,
      resource_categories: [
        ...data.structure.resource_categories,
        { name: category, evidence: [evidence] },
      ],
    },
    evidence: {
      ...data.evidence,
      [evidence]: {
        source: `NTULearn attachment edition ${response[0]?.id}`,
        checked_at: saved.evidence[evidence].checked_at,
      },
    },
  });
  assert.match(saved.evidence[evidence].checked_at, /^\d{4}-\d{2}-\d{2}$/u);
  const decisions = moduleDecisions(await read(f.register));
  assert.deepEqual(
    [...decisions.values()].map((row) => row.placement?.destination),
    destinations,
  );
  const map = readSourceMap(await read(f.map));
  assert.equal(map.kind, "valid");
  assert.deepEqual(
    map.units.find(({ unit }) => unit === "Course materials")?.source
      .supplementary_materials,
    destinations,
  );
  assert.deepEqual(
    await readdir(join(f.moduleRoot, "90 Resources", "00 Unclassified")),
    [],
  );
  assert.equal((await f.file()).modules[0].changed, false);
});

it("keeps streams separate and reuses only exact reader evidence across previews and more than six high-usage calls", async (t) => {
  const f = await fixture(t);
  const work = {
    id: "health",
    path: "Wk 2 HL Tutorial 1 Student.txt",
    body: "HL Tutorial 1. Explore the case.",
  };
  const site = { ...f.site, items: [work] };
  await f.publish([site]);
  const mapped = JSON.parse(empty);
  for (const [i, track] of ["HL", "WB"].entries())
    mapped.units[i].source.tutorials[0].block = `${track} Tutorial 01`;
  await writeFile(f.map, JSON.stringify(mapped));
  assert.ok(f.config.ntulearn);
  const reader = join(f.root, "reader");
  const log = join(f.root, "calls");
  f.config.ntulearn.codexPath = reader;
  f.config.ntulearn.filingBudget = {
    runCalls: 1,
    runTokens: 25000,
    weeklyCalls: 1,
    weeklyTokens: 25000,
  };
  await f.save();
  const answer = {
    id: key(work.body, work.id),
    kind: "tutorial",
    stem: "HL_Tutorial_01_Questions",
    role: "questions",
    units: ["Handout 4"],
    block: "HL Tutorial 01",
    evidence: "Printed activity.",
    missing: "",
  };
  await writeFile(
    reader,
    [
      "#!/bin/sh",
      "/bin/cat >/dev/null",
      `echo call >> '${log}'`,
      "/bin/cat <<'END'",
      JSON.stringify({
        type: "item.completed",
        item: {
          type: "agent_message",
          text: JSON.stringify({ items: [answer] }),
        },
      }),
      JSON.stringify({
        type: "turn.completed",
        usage: {
          input_tokens: 200000,
          cached_input_tokens: 50,
          output_tokens: 22,
          reasoning_output_tokens: 10,
        },
      }),
      "END",
      "",
    ].join("\n"),
    { mode: 0o700 },
  );
  const preview = await f.file(0, "--preview");
  assert.equal(preview.readerAttempts[0].charged, 200022);
  assert.equal(preview.readerAttempts[0].model, "gpt-6-luna");
  assert.equal(preview.readerAttempts[0].effort, "max");
  assert.equal(await read(f.register), "");
  mapped.units.push({
    unit: "Course materials",
    source: {
      topics: ["Course materials"],
      lectures: [],
      textbook: [],
      tutorials: [],
    },
  });
  await writeFile(f.map, JSON.stringify(mapped));
  assert.deepEqual((await f.file(0, "--preview")).readerAttempts, []);
  const diff = JSON.parse(JSON.stringify(mapped));
  for (let i = 0; i < 7; ++i) {
    diff.units[0].source.topics = [`Revised course ${i}`];
    await writeFile(f.map, JSON.stringify(diff));
    const revised = await f.file(0, "--preview");
    assert.equal(revised.readerAttempts[0].charged, 200022);
    assert.equal(revised.readerAttempts[0].status, "complete");
  }
  assert.equal(await read(f.register), "");
  await writeFile(f.map, JSON.stringify(mapped));
  assert.deepEqual((await f.file()).readerAttempts, []);
  const row = moduleDecisions(await read(f.register)).get(answer.id);
  assert.deepEqual(row?.placement?.units, ["Handout 4"]);
  assert.equal(row?.placement?.block, "HL Tutorial 01");
  assert.equal(
    row?.placement?.destination,
    "20 Tutorials/MH2100_HL_Tutorial_01_Questions.txt",
  );
  assert.deepEqual((await f.file()).readerAttempts, []);
  assert.equal((await f.morning()).filing.readerCalls, 0);
  assert.equal(await read(log), "call\n".repeat(8));
});

it("holds an activity with a printed number shared by two streams", async (t) => {
  const f = await fixture(t);
  const mapped = JSON.parse(empty);
  mapped.units[0].unit = "Week 02";
  for (const [i, track] of ["HL", "WB"].entries())
    mapped.units[i].source.tutorials[0].block = `${track} Tutorial 01`;
  await writeFile(f.map, JSON.stringify(mapped));
  const ambiguous = {
    id: "mixed",
    path: "02 Week 2/01 Session 2 Pre-Tutorial Activity.txt",
    body: "Tutorial 1: Activity for discussion.",
  };
  await f.publish([{ ...f.site, items: [ambiguous] }]);
  const conflict = await f.file(2);
  assert.match(conflict.gaps.join(" "), /tutorial stream/u);
  assert.equal(await read(f.register), "");
  assert.deepEqual(JSON.parse(await read(f.map)), mapped);
  assert.deepEqual(conflict.modules[0].placed, []);
  const definition = join(f.moduleRoot, paths.definition);
  const data = JSON.parse(await read(definition));
  const other = mapped.units[1].source.tutorials[0].block;
  const intended = mapped.units[0].source.tutorials[0].block;
  data.structure.tutorials = {
    layout: "grouped",
    groups: [other],
    evidence: ["course-site"],
  };
  await writeFile(definition, JSON.stringify(data));
  for (const folder of [other, intended])
    await mkdir(join(f.moduleRoot, "20 Tutorials", folder), {
      recursive: true,
    });
  const named = { ...ambiguous, body: "HL Topic 1. Discuss in class." };
  await f.publish([{ ...f.site, items: [named] }]);
  const wrong = await f.file(2);
  assert.match(wrong.gaps.join(" "), /tutorial group/u);
  assert.equal(await read(f.register), "");
  data.structure.tutorials.groups.push(intended);
  await writeFile(definition, JSON.stringify(data));
  const right = await f.file();
  assert.ok(right.modules[0].placed[0].startsWith(`20 Tutorials/${intended}/`));
  assert.match(right.modules[0].placed[0], /Pre_Tutorial_Activity/u);
});

it("records failed attempts and retries all batches immediately while preserving weekly history", async (t) => {
  const f = await fixture(t);
  await f.publish([
    {
      ...f.site,
      items: [
        issued,
        ...Array.from({ length: 43 }, (_, i) => ({
          id: `item-${i}`,
          path: `Unknown${i}.txt`,
          body: `Other reading ${i}`,
        })),
      ],
    },
  ]);
  assert.ok(f.config.ntulearn);
  f.config.ntulearn.codexPath = join(f.root, "no-reader");
  const run = (stamp: string) => fileImports(f.config, new Date(stamp));
  const first = await run("2027-01-03T15:59:00Z");
  assert.equal(first.readerAttempts.length, 8);
  assert.equal(first.readerAttempts[0]?.status, "failed");
  assert.equal(first.readerAttempts[0]?.usage, null);
  assert.equal(first.readerAttempts[0]?.charged, 0);
  assert.equal(await read(f.copy), issued.body);
  const retry = await run("2027-01-03T15:59:59Z");
  assert.equal(retry.readerAttempts.length, 8);
  assert.ok(retry.readerAttempts.every((row) => row.retry));
  assert.doesNotMatch(retry.gaps.join(" "), /Monday|allowance/u);
  const live = join(f.config.stateRoot, "filing", "filing-reader.json");
  const { data } = JSON.parse(await read(live));
  while (data.attempts.length < 1001) data.attempts.push(data.attempts[0]);
  await writeFile(
    live,
    JSON.stringify({ data, digest: sha256(JSON.stringify(data)) }),
  );
  const resumed = await run("2027-01-03T16:00:00Z");
  assert.equal(resumed.readerAttempts.length, 8);
  assert.deepEqual(resumed.modules[0]?.placed, []);
  const history = join(
    f.config.stateRoot,
    "filing",
    "filing-week-2026-12-28.json",
  );
  const archived = JSON.parse(await read(history));
  assert.equal(archived.data.attempts.length, 1001);
  assert.equal(archived.data.attempts[0].status, "failed");
  assert.equal(archived.data.attempts[0].usage, null);
  assert.doesNotMatch(JSON.stringify(archived), /packet|editions|saved/u);
  await run("2027-01-03T16:00:05Z");
  assert.deepEqual(JSON.parse(await read(history)), archived);
  await writeFile(
    join(f.config.stateRoot, "filing", "filing-reader.json"),
    "{}",
  );
  const corrupted = await run("2027-01-03T16:00:10Z");
  assert.deepEqual(corrupted.readerAttempts, []);
  assert.match(corrupted.gaps.join(" "), /ledger/u);
});

it("keeps unresolved material retryable when the configured reader is unavailable", async (t) => {
  const f = await fixture(t);
  const uncertain = {
    id: "extra",
    path: "Extra.txt",
    body: "A supplementary note about substitution.",
  };
  await f.publish([{ ...f.site, items: [issued, uncertain] }]);
  assert.ok(f.config.ntulearn);
  f.config.ntulearn.codexPath = join(f.root, "missing-reader");
  await f.save();
  const report = await f.file(2);
  assert.match(report.gaps.join(" "), /reader unavailable/u);
  assert.equal(await read(f.copy), issued.body);
  assert.equal(moduleDecisions(await read(f.register)).size, 1);
  const file = join(f.root, "review.json");
  await writeFile(
    file,
    JSON.stringify([
      {
        edition: key(uncertain.body, "extra"),
        decision: "source-only",
        evidence: "Historical administrative note.",
      },
    ]),
  );
  await f.file(0, "--decisions", file);
  assert.equal((await f.file()).modules[0].changed, false);
});

it("resumes an interrupted register exchange without overwriting an intervening Module edit", async (t) => {
  const f = await fixture(t);
  const stop = `import proc from "node:child_process";import {syncBuiltinESMExports} from "node:module";
 const spawn=proc.spawn;proc.spawn=(file,args,options)=>{
  if(args[0]==="exchange"&&args[2]==="20 Curation Register.jsonl")process.exit(72);
  return spawn(file,args,options);
 };syncBuiltinESMExports();`;
  const staged = await runCliWithEnvironment(
    {
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(stop)}`,
    },
    "imports",
    "file",
    "--config",
    f.configPath,
    "--json",
  );
  assert.equal(staged.exitCode, 72, staged.stdout + staged.stderr);
  assert.equal(await read(f.copy), issued.body);
  assert.equal(await read(f.register), "");
  const checkpoint = join(
    f.config.stateRoot,
    "filing",
    `${sha256(lecture)}.pending.json`,
  );
  const legacy = JSON.parse(await read(checkpoint));
  delete legacy.reviewed;
  await writeFile(checkpoint, JSON.stringify(legacy));
  const map = await read(f.map);
  assert.ok(map.includes(destination));
  await writeFile(f.map, `${map} `);
  delete f.config.ntulearn?.schedulePath;
  await f.save();
  assert.equal((await f.morning()).imports, undefined);
  assert.match((await f.file(2)).gaps.join(" "), /edited during filing/u);
  assert.equal(await read(f.map), `${map} `);
  await writeFile(f.map, map);
  assert.equal((await f.file()).modules[0].resumed, true);
  assert.equal(moduleDecisions(await read(f.register)).size, 2);
  assert.equal((await f.file()).modules[0].changed, false);
});

it("repairs local figure links while preserving the instructor's markdown and the original page digest", async (t) => {
  const f = await fixture(t);
  const diagram = {
    id: "diagram",
    path: "Notes/02 (1) Topic.jpg",
    body: "Local image bytes",
  };
  const page = {
    id: "topic",
    kind: "page" as const,
    path: "Notes/02 Topic.md",
    body: "# Notes\n\nx<sup>2</sup>\n\n![Curve](<02%20(1)%20Topic.jpg>)\n\n[Instructor topic](https://ntulearn.ntu.edu.sg/ultra/courses/_1_1/discussion/_5_1)",
  };
  const path = join(f.root, "decisions.json");
  const decisions = [page, diagram].map(({ id, body }, i) => ({
    edition: key(body, id),
    decision: "curated",
    evidence: "Posted note and diagram",
    placement: {
      destination: `20 Tutorials/MH2100_Tutorial_06_Note${i ? "_Figure.jpg" : ".md"}`,
      units: ["Handout 4", "Handout 5"],
      role: "notes",
      section: "tutorials",
      block: "Tutorial 06",
      locator: "Whole note",
    },
  }));
  await writeFile(path, JSON.stringify(decisions));
  await f.publish([{ ...f.site, items: [page] }]);
  assert.match(
    (await f.file(2, "--decisions", path)).gaps.join(" "),
    /missing image reference/u,
  );
  await f.publish([{ ...f.site, items: [page, diagram] }]);
  const result = await f.file(0, "--decisions", path);
  assert.equal(result.modules[0].placed.length, 2);
  assert.ok(decisions[0] && decisions[1]);
  const pageFile = join(f.moduleRoot, decisions[0].placement.destination);
  const actual = await read(pageFile);
  assert.equal(
    actual,
    page.body.replace(
      "02%20(1)%20Topic.jpg",
      "MH2100_Tutorial_06_Note_Figure.jpg",
    ),
  );
  assert.equal(
    await read(join(f.moduleRoot, decisions[1].placement.destination)),
    diagram.body,
  );
  const row = moduleDecisions(await read(f.register)).get(
    key(page.body, page.id),
  );
  assert.equal(row?.sha256, sha256(page.body));
  assert.equal(row?.pageSha256, sha256(actual));
  assert.equal(await read(join(f.dir, page.path)), page.body);
  await rm(pageFile);
  await f.file();
  assert.equal(await read(pageFile), actual);
  assert.equal((await f.file()).modules[0].changed, false);
});

it("checks original and explicitly equivalent Research receipts without rewriting the register or inferring progress", async (t) => {
  const f = await morningFixture(t);
  const { project } = await researchFixture(f.config);
  const destination = join(f.config.stateRoot, "library", "research");
  const old = "Project orientation";
  const latest = `${old}\nOnline assessment notice`;
  const page = {
    id: "orientation",
    path: "Orientation.md",
    body: latest,
    kind: "page" as const,
  };
  await publishFixture(f.config, f.configPath, [
    {
      courseId: "_123_1",
      key: "project",
      module: "Research/Example",
      items: [page],
      destination,
    },
  ]);
  const register = join(project, "00 Project Admin/20 Source Register.json");
  const local_file =
    "10 Source Materials/10 Programme and Project/Orientation.md";
  const sourceIdentity = sha256(page.id);
  const folder = `Source editions/${sourceIdentity}`;
  const receipt = async (body: string) => {
    const text = JSON.stringify({
      kind: "page",
      sourceIdentity,
      version: sha256(body),
      sha256: sha256(body),
      bytes: Buffer.byteLength(body),
    });
    const path = `${folder}/${sha256(text)}.json`;
    await writeFile(join(destination, path), text);
    return `NTULearn/${path}`;
  };
  await mkdir(join(destination, folder), { recursive: true });
  await mkdir(join(project, "10 Source Materials/10 Programme and Project"), {
    recursive: true,
  });
  await writeFile(join(project, local_file), old);
  const original = await receipt(old),
    revision = await receipt(latest);
  const record = (equivalent: boolean) =>
    JSON.stringify({
      sources: [
        {
          id: "orientation",
          title: "Orientation",
          authority: "primary",
          role: "programme",
          locator: "https://ntulearn.ntu.edu.sg/ultra/courses/_123_1/outline",
          storage: "project",
          local_file,
          status: "queued",
          evidence: `SHA-256 ${sha256(old)}. ${original}. ${equivalent ? "Reviewed equivalent receipt " : ""}${revision}.`,
        },
      ],
    });
  const rejectCompiler = `import proc from "node:child_process";import {syncBuiltinESMExports} from "node:module";
 const execFile=proc.execFile;proc.execFile=(file,...args)=>{
  if(file==="cc")process.exit(73);
  return execFile(file,...args);
 };syncBuiltinESMExports();`;
  const check = () =>
    runCliWithEnvironment(
      {
        NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(rejectCompiler)}`,
      },
      "imports",
      "file",
      "--config",
      f.configPath,
      "--json",
    );
  await writeFile(register, record(false));
  assert.equal((await check()).exitCode, 2);
  await writeFile(register, record(true));
  const ok = await check();
  assert.equal(ok.exitCode, 0, ok.stdout + ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout).research[0].equivalents, [page.path]);
  await writeFile(join(project, local_file), `${old} `);
  assert.equal((await check()).exitCode, 2);
  assert.equal(await read(register), record(true));
});

it("keeps a filed lesson reachable when the recording disappears and restores its verified links on retry", async (t) => {
  const f = await fixture(t);
  const index = join(f.moduleRoot, "NTULearn.html");
  const register = join(f.moduleRoot, paths.taskRegister);
  const tasks = await read(register);
  const body = "## 00:00\n\n## Tangents & normals\n\nWe found $x=2$.";
  const clip = {
    id: "week-5",
    title: "Lecture",
    date: "2026-09-07",
    dateBasis: "teaching-monday",
    week: 5,
    purpose: "Worked Example",
    videoPath: join(f.dir, "film #1.mp4"),
    videoSha256: sha256("original"),
    textPath: join(f.dir, "lesson.txt"),
    textSha256: sha256("Words"),
    markdownPath: join(f.dir, "lesson.md"),
    markdownSha256: sha256(body),
    assets: [],
    notes: "",
  };
  const manifest = join(f.dir, "recordings.json");
  const offer = (recordings: unknown[]) =>
    writeFile(
      manifest,
      JSON.stringify({
        siteId: sha256(lecture),
        status: "complete",
        errors: [],
        recordings,
      }),
    );
  await writeFile(clip.videoPath, "original");
  await writeFile(clip.textPath, "Words");
  await writeFile(clip.markdownPath, body);
  await offer([clip]);
  const week = `Week ${clip.week}`;
  const label = `${clip.date}-${clip.purpose}`;
  const stem = `MH2100-${label}`;
  const relative = join("Media Gallery", week, `${stem}.md`);
  const path = join(f.moduleRoot, relative);
  const link = `href="${encodeURI(relative)}"`;
  await f.file();
  const original = await read(path);
  const page = await read(index);
  assert.ok(page.includes(link));
  const controls = [await read(f.map), await read(f.register), tasks];

  const alias = { ...clip, id: "new-id" };
  await offer([alias]);
  assert.equal((await f.file(0, "--preview")).modules[0].changed, false);
  assert.equal((await f.file()).modules[0].changed, false);
  assert.equal(await read(index), page);
  const attachment = join(
    f.moduleRoot,
    "Media Gallery",
    week,
    "assets",
    `${stem}.txt`,
  );
  const attached = await read(attachment);
  await writeFile(attachment, "My edits");
  await f.file(2);
  assert.equal(await read(attachment), "My edits");
  assert.doesNotMatch(await read(index), /Plain text|Play recording/u);
  await writeFile(attachment, attached);
  await writeFile(clip.textPath, "Other words");
  await offer([{ ...alias, textSha256: sha256("Other words") }]);
  await f.file(2);
  assert.doesNotMatch(await read(index), /Plain text|Play recording/u);
  assert.equal(await read(path), original);
  await writeFile(clip.textPath, "Words");
  await offer([clip]);
  await f.file();
  assert.equal(await read(index), page);

  await offer([]);
  const old = `<li><a ${link}>${label}<small>${week}</small></a></li>`;
  const sealed = `<!-- Academic OS ${sha256(lecture)} ${sha256(old)} -->\n${old}`;
  await writeFile(index, sealed);
  const preview = await f.file(2, "--preview");
  assert.match(preview.gaps.join(" "), /previously indexed lesson/iu);
  assert.equal(await read(index), sealed);
  await f.file(2);
  assert.equal(await read(path), original);
  const saved = await read(index);
  assert.ok(
    saved.includes(link),
    "Missing recording dropped the local lesson link",
  );
  assert.match(saved, /Local copy/u);
  assert.doesNotMatch(saved, /film%20|Plain text|Play recording/u);
  assert.equal((await f.file(2)).modules[0].overview.changed, false);
  assert.equal(await read(index), saved);
  await offer([clip]);
  await f.file();
  assert.equal(await read(index), page);
  assert.ok(page.includes('href="#week-5"') && page.includes('id="week-5"'));
  assert.match(page, /Tangents &amp; normals/u);
  assert.match(page, /recording date unknown/iu);
  assert.match(page, /film%20%231\.mp4/u);
  assert.ok(page.includes(`assets/${encodeURIComponent(stem)}.txt`));
  assert.equal((await f.file()).modules[0].overview.changed, false);

  const personal = `${original}\n## My private correction\n`;
  await writeFile(path, personal);
  await f.file(2);
  assert.ok((await read(index)).includes(link));
  await rm(clip.videoPath);
  await f.file(2);
  assert.ok((await read(index)).includes(link));
  assert.doesNotMatch(await read(index), /My private correction|film%20/u);
  assert.equal(await read(path), personal);
  assert.deepEqual(
    [await read(f.map), await read(f.register), await read(register)],
    controls,
  );

  await rm(path);
  await symlink(clip.markdownPath, path);
  await f.file(2);
  assert.ok(!(await read(index)).includes(link));
  assert.equal(await readlink(path), clip.markdownPath);
});

it("files a healthy gallery week and reports the linked week through imports file", async (t) => {
  const f = await fixture(t);
  const gallery = join(f.moduleRoot, "Media Gallery");
  const foreign = join(f.root, "Foreign Week");
  await mkdir(gallery);
  await mkdir(foreign);
  const linked = join(gallery, "Week 2");
  await symlink(foreign, linked);

  const recording = {
    id: "week-1",
    title: "Tutorial",
    date: "2026-08-11",
    week: 1,
    purpose: "Tutorial",
    videoPath: join(f.dir, "Recording.mp4"),
    videoSha256: sha256("synthetic recording"),
    textPath: join(f.dir, "Recording.txt"),
    textSha256: sha256("Workshop transcript"),
    notes: "",
  };
  await writeFile(recording.videoPath, "synthetic recording");
  await writeFile(recording.textPath, "Workshop transcript");
  await writeFile(
    join(f.dir, "recordings.json"),
    JSON.stringify({
      siteId: sha256(lecture),
      status: "complete",
      errors: [],
      recordings: [recording],
    }),
  );

  const result = await f.file(2);
  const expected = "Media Gallery/Week 1/MH2100-2026-08-11-Tutorial.txt";
  assert.equal(result.galleries[0].status, "partial");
  assert.deepEqual(result.galleries[0].files, [expected]);
  assert.match(
    result.gaps.join(" "),
    /lecture gallery.*ordinary directory.*Week 2/u,
  );
  assert.match(
    await read(join(f.moduleRoot, expected)),
    /Workshop transcript/u,
  );
  assert.equal(await readlink(linked), foreign);
  assert.deepEqual(await readdir(foreign), []);

  await rm(linked);
  const markdownPath = join(f.dir, "Recording.md");
  await writeFile(markdownPath, "## First workshop");
  const upgraded = {
    ...recording,
    markdownPath,
    markdownSha256: sha256("## First workshop"),
    assets: [],
  };
  await writeFile(
    join(f.dir, "recordings.json"),
    JSON.stringify({
      siteId: sha256(lecture),
      status: "complete",
      errors: [],
      recordings: [upgraded],
    }),
  );
  await f.file();
  const page = await read(join(f.moduleRoot, "NTULearn.html"));
  assert.equal(page.split(encodeURI(expected)).length, 2);
  assert.match(page, /First workshop/u);
  assert.doesNotMatch(page, /Local copy/u);
});

it("reports reviewed decisions after placement, including disputes and untouched prior editions", async (t) => {
  const f = await fixture(t);
  const edition = key(issued.body);
  const path = join(f.root, "review.json");
  const save = (placementPath: string, requestEdition = edition) =>
    writeFile(
      path,
      JSON.stringify([
        {
          decision: "curated",
          edition: requestEdition,
          evidence: "Issued hints checked.",
          placement: {
            destination: placementPath,
            role: "hints",
            units: ["Handout 4", "Handout 5"],
            section: "tutorials",
            locator: "Whole file",
            block: "Tutorial 06",
          },
        },
      ]),
    );
  await save(destination);
  const reviewed = async (exit: number, status: string, ...flags: string[]) => {
    const result = await f.file(exit, "--decisions", path, ...flags);
    assert.deepEqual(result.reviewed, [{ edition, status }]);
  };
  await reviewed(0, "planned", "--preview");
  assert.equal(await read(f.register), "");
  await writeFile(f.copy, "personal edits");
  await reviewed(2, "disputed");
  assert.equal(await read(f.copy), "personal edits");
  assert.equal(moduleDecisions(await read(f.register)).has(edition), false);
  await rm(f.copy);
  const prior = await read(f.register);
  const stop = `import proc from "node:child_process";import {syncBuiltinESMExports} from "node:module";
const spawn=proc.spawn;proc.spawn=(file,args,options)=>{
  if(args[0]==="exchange"&&args[2]==="20 Curation Register.jsonl")
    throw new Error("Synthetic register publication failure");
  return spawn(file,args,options);
};syncBuiltinESMExports();`;
  const failed = await runCliWithEnvironment(
    {
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(stop)}`,
    },
    "imports",
    "file",
    "--config",
    f.configPath,
    "--decisions",
    path,
    "--json",
  );
  assert.equal(failed.exitCode, 2, failed.stdout + failed.stderr);
  const interrupted = JSON.parse(failed.stdout);
  assert.deepEqual(interrupted.reviewed, [{ edition, status: "interrupted" }]);
  assert.match(
    interrupted.gaps.join(" "),
    /Synthetic register publication failure/u,
  );
  assert.equal(await read(f.copy), issued.body);
  assert.ok((await read(f.map)).includes(destination));
  assert.equal(await read(f.register), prior);
  await reviewed(2, "interrupted", "--preview");
  const alternate = destination.replace("Hints.txt", "Hints_Alternate.txt");
  await save(alternate);
  await reviewed(2, "disputed", "--preview");
  const other = key(item.body, item.id);
  await save(destination, other);
  assert.deepEqual(
    (await f.file(2, "--decisions", path, "--preview")).reviewed,
    [{ edition: other, status: "not-admitted" }],
  );
  assert.equal(await read(f.register), prior);
  await save(destination);
  await reviewed(0, "matched");

  const before = await read(f.register);
  await rm(f.copy);
  await reviewed(0, "planned", "--preview");
  await assert.rejects(read(f.copy), { code: "ENOENT" });
  await reviewed(0, "applied");
  assert.equal(await read(f.copy), issued.body);
  await writeFile(f.map, empty);
  await reviewed(0, "planned", "--preview");
  assert.equal(await read(f.map), empty);
  await reviewed(0, "applied");
  assert.ok((await read(f.map)).includes(destination));
  await reviewed(0, "matched");
  assert.equal(await read(f.register), before);
  await save(alternate);
  await reviewed(2, "disputed");
  assert.equal(await read(f.register), before);
  await assert.rejects(read(join(f.moduleRoot, alternate)), { code: "ENOENT" });
  const unknown = sha256("unknown");
  await save(destination, unknown);
  assert.deepEqual((await f.file(2, "--decisions", path)).reviewed, [
    { edition: unknown, status: "not-admitted" },
  ]);
});

it("keeps disputed placements out of the Source Map and admits valid Course materials bootstrap", async (t) => {
  const f = await fixture(t);
  await f.publish([{ ...f.site, items: [issued] }]);
  const edition = key(issued.body);
  const path = join(f.root, "review.json");
  const shared = {
    block: "Practice A",
    exercises: "Practice A",
    units: ["Handout 4", "Handout 5"],
    sources: [
      {
        role: "questions",
        file: "20 Tutorials/Practice Questions.txt",
        locator: "All",
      },
    ],
  };
  const original = { ...JSON.parse(empty), exercise_sets: [shared] };
  const originalMap = JSON.stringify(original);
  await writeFile(f.map, originalMap);

  const save = (units: string[]) =>
    writeFile(
      path,
      JSON.stringify([
        {
          decision: "curated",
          edition,
          evidence: "Issued hints checked.",
          placement: {
            destination,
            role: "hints",
            units,
            section: "tutorials",
            locator: "Whole file",
            block: shared.block,
          },
        },
      ]),
    );
  const file = (code: number, ...flags: string[]) =>
    f.file(code, "--site", "lecture", "--decisions", path, ...flags);

  for (const { units, reason } of [
    {
      units: ["Course materials", "Unknown unit"],
      reason: /Confirm which current Source Map units teach this material/u,
    },
    {
      units: ["Course materials", "Handout 4"],
      reason: /Exercise set Practice A spans additional units/u,
    },
  ]) {
    await save(units);
    for (const flags of [["--preview"], []]) {
      const result = await file(2, ...flags);
      assert.deepEqual(result.reviewed, [{ edition, status: "disputed" }]);
      assert.match(result.gaps.join(" "), reason);
      assert.equal(await read(f.map), originalMap);
      assert.equal(await read(f.register), "");
      await assert.rejects(lstat(f.copy), { code: "ENOENT" });
    }
  }

  await save(["Course materials", ...shared.units]);
  assert.deepEqual((await file(0, "--preview")).reviewed, [
    { edition, status: "planned" },
  ]);
  assert.equal(await read(f.map), originalMap);
  assert.deepEqual((await file(0)).reviewed, [{ edition, status: "applied" }]);
  assert.equal(await read(f.copy), issued.body);
  const appliedMap = await read(f.map);
  const appliedRegister = await read(f.register);
  const map = JSON.parse(appliedMap);
  assert.deepEqual(
    map.units.map(({ unit }: { unit: string }) => unit),
    [...shared.units, "Course materials"],
  );
  assert.deepEqual(map.exercise_sets, [
    {
      ...shared,
      units: [...shared.units, "Course materials"],
      sources: [
        ...shared.sources,
        { file: destination, role: "hints", locator: "Whole file" },
      ],
    },
  ]);
  assert.equal(moduleDecisions(appliedRegister).size, 1);
  assert.deepEqual((await file(0)).reviewed, [{ edition, status: "matched" }]);
  assert.equal(await read(f.map), appliedMap);
  assert.equal(await read(f.register), appliedRegister);
});

it("files unscoped standalone questions without mapping units or exposing worked text", async (t) => {
  const f = await fixture(t);
  const finals = "30 Assessments/40 Finals";
  await mkdir(join(f.moduleRoot, finals), { recursive: true });
  const exam = {
    id: "exam",
    path: "Final Exam Questions.txt",
    body: "Evaluate the integral.",
  };
  const worked = {
    id: "worked",
    path: "Final Exam Paper B.txt",
    body: "Worked solutions to the preceding exercises.",
  };
  const tutorial = {
    id: "tutorial",
    path: "Tutorial Unassigned.txt",
    body: "Solve the equation.",
  };
  const items = [exam, worked, tutorial];
  await f.publish([{ ...f.site, items }]);
  assert.ok(f.config.ntulearn);
  const reader = join(f.root, "synthetic-reader");
  f.config.ntulearn.codexPath = reader;
  await f.save();
  const answers = items.map(({ body, id }) => ({
    id: key(body, id),
    kind: id === "tutorial" ? "tutorial" : "final",
    stem: id === "exam" ? "Final_Exam_Questions" : "Other_Questions",
    role: "questions",
    units: [],
    block: "Issued questions",
    evidence: "Checked the issued document.",
    missing: "",
  }));
  await writeFile(
    reader,
    [
      "#!/bin/sh",
      "/bin/cat >/dev/null",
      "/bin/cat <<'RESULT'",
      JSON.stringify({
        type: "item.completed",
        item: {
          type: "agent_message",
          text: JSON.stringify({ items: answers }),
        },
      }),
      JSON.stringify({ type: "turn.completed" }),
      "RESULT",
      "",
    ].join("\n"),
    { mode: 0o700 },
  );

  const result = await f.file(2);
  const expected = `${finals}/MH2100_Final_Exam_Questions.txt`;
  assert.deepEqual(result.modules[0].placed, [expected]);
  assert.equal(await read(join(f.moduleRoot, expected)), exam.body);
  assert.equal(await read(f.map), empty);
  const decisions = moduleDecisions(await read(f.register));
  assert.deepEqual(
    decisions.get(key(exam.body, exam.id))?.placement?.units,
    [],
  );
  assert.equal(decisions.size, 1);
  assert.match(
    result.gaps.join(" "),
    /Final Exam Paper B.txt.*Possible worked material/u,
  );
  assert.match(
    result.gaps.join(" "),
    /Tutorial Unassigned.txt.*scope is confirmed/u,
  );
});

it("fences a scheduled publication when the schedule changes after staging the copy", async (t) => {
  const f = await fixture(t);
  const change = `import fs from "node:fs/promises";import {basename,dirname} from "node:path";
import {syncBuiltinESMExports} from "node:module";
const open=fs.open;fs.open=async (path,flags,...args)=>{
  const handle=await open(path,flags,...args);
  if(flags==="wx" && dirname(path)===${JSON.stringify(join(f.moduleRoot, "20 Tutorials"))} && basename(path).startsWith(".curation-")){
    const sync=handle.sync.bind(handle);handle.sync=async()=>{
      await sync();await fs.appendFile(${JSON.stringify(f.schedulePath)}," ");
    };
  }
  return handle;
};syncBuiltinESMExports();`;
  const result = await runCliWithEnvironment(
    {
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(change)}`,
    },
    "routine",
    "morning",
    "--config",
    f.configPath,
    "--json",
  );
  assert.equal(result.exitCode, 2, result.stdout + result.stderr);
  const outcome = JSON.parse(result.stdout);
  assert.equal(outcome.imports.outcome, "current");
  assert.match(outcome.gaps.join(" "), /Schedule changed during filing/u);
  assert.equal(await read(f.map), empty);
  assert.equal(await read(f.register), "");
  await assert.rejects(read(f.copy), { code: "ENOENT" });
  assert.equal((await f.file()).modules[0].changed, true);
  assert.equal(await read(f.copy), issued.body);
});

it("refiles a reviewed retained attachment with a recoverable copy and append-only decision", async (t) => {
  const f = await fixture(t);
  await f.file();
  const before = await read(f.register);
  const priorMap = await read(f.map);
  const edition = key(issued.body);
  const row = moduleDecisions(before).get(edition);
  assert.ok(row?.placement);
  const destination = row.placement.destination;
  const corrected = destination.replace("_Hints.txt", "_Hints_2026.txt");
  const newCopy = join(f.moduleRoot, corrected);
  const decisionFile = join(f.root, "rename-review.json");
  const save = async (replacement: string, role = "hints") =>
    writeFile(
      decisionFile,
      JSON.stringify([
        {
          edition,
          decision: "curated",
          replaces: destination,
          evidence: "The issued hints are dated 2026.",
          placement: { ...row.placement, destination: replacement, role },
        },
      ]),
    );
  const file = (code: number, ...flags: string[]) =>
    f.file(code, "--decisions", decisionFile, ...flags);
  await f.publish([{ ...f.site, items: [item] }]);
  await rm(join(f.dir, issued.path));
  await save(corrected, "questions");
  assert.match((await file(2)).gaps.join(" "), /protected role/u);
  await save(corrected);
  await writeFile(f.copy, "My annotated copy");
  assert.match((await file(2)).gaps.join(" "), /Preserve the local edit/u);
  assert.equal(await read(f.copy), "My annotated copy");
  await writeFile(f.copy, issued.body);
  await writeFile(newCopy, "Occupied destination");
  assert.match((await file(2)).gaps.join(" "), /different bytes/u);
  assert.equal(await read(newCopy), "Occupied destination");
  assert.equal(await read(f.map), priorMap);
  assert.equal(await read(f.register), before);
  await rm(newCopy);
  const preview = await file(0, "--preview");
  assert.deepEqual(preview.reviewed, [{ edition, status: "planned" }]);
  assert.deepEqual(preview.modules[0].refiled, [
    { edition, from: destination, to: corrected },
  ]);
  await assert.rejects(lstat(newCopy), { code: "ENOENT" });

  const capture = join(
    f.moduleRoot,
    "00 Module Admin",
    `.swap-${sha256("20 Curation Register.jsonl")}`,
  );
  await writeFile(capture, "intervening exchange");
  assert.deepEqual((await file(2)).reviewed, [
    { edition, status: "interrupted" },
  ]);
  assert.equal(await read(f.copy), issued.body);
  assert.equal(await read(newCopy), issued.body);
  assert.equal(await read(f.register), before);
  assert.match(await read(f.map), /Hints_2026/u);
  await rm(capture);
  const resumed = await file(0);
  assert.deepEqual(resumed.reviewed, [{ edition, status: "matched" }]);
  assert.deepEqual(resumed.modules[0].refiled, [
    { edition, from: destination, to: corrected },
  ]);
  const after = await read(f.register);
  assert.ok(after.startsWith(before));
  assert.equal(
    after.trim().split("\n").length,
    before.trim().split("\n").length + 1,
  );
  assert.equal(
    moduleDecisions(after).get(edition)?.placement?.destination,
    corrected,
  );
  assert.equal(moduleDecisions(after).get(edition)?.attempt, row.attempt);
  assert.doesNotMatch(await read(f.map), /_Hints\.txt/u);
  assert.doesNotMatch(
    await read(join(f.moduleRoot, "NTULearn.html")),
    /_Hints\.txt/u,
  );
  assert.equal((await file(0)).modules[0].changed, false);
  assert.equal(await read(f.register), after);
  assert.equal(await read(f.copy), issued.body);
  const stale = corrected.replace("2026.txt", "2027.txt");
  await save(stale);
  assert.deepEqual((await file(2)).reviewed, [{ edition, status: "disputed" }]);
  assert.equal(await read(f.register), after);
  await assert.rejects(lstat(join(f.moduleRoot, stale)), { code: "ENOENT" });
});

it("reconsiders earlier Unclassified only with evidence and reuses an unchanged model decision", async (t) => {
  const f = await fixture(t);
  const materials = [
    {
      id: "instructions",
      path: "Computing Instructions.txt",
      body: "Issued MATLAB lab installation and environment settings.",
    },
    {
      id: "misc",
      path: "Handout.txt",
      body: "General notes of uncertain purpose that fit no known category.",
    },
  ];
  await f.publish([{ ...f.site, items: materials }]);
  const edition = (row: (typeof materials)[number]) => key(row.body, row.id);
  const fallback = "90 Resources/00 Unclassified";
  const home = "90 Resources/10 Computing Guides";
  await mkdir(join(f.moduleRoot, fallback), { recursive: true });
  const destination = (id: string) =>
    `${fallback}/MH2100_${id === "misc" ? "General_Notes" : "Computing_Instructions"}.txt`;
  const decisionFile = join(f.root, "manual-review.json");
  await writeFile(
    decisionFile,
    JSON.stringify(
      materials.map((row) => ({
        edition: edition(row),
        decision: "curated",
        evidence: "No category available on first filing.",
        placement: {
          destination: destination(row.id),
          units: ["Course materials"],
          section: "supplementary_materials",
          role: "resource",
          locator: "Whole file",
          block: "",
        },
      })),
    ),
  );
  await f.file(0, "--decisions", decisionFile);
  const register = await read(f.register);
  assert.ok(f.config.ntulearn);
  const reader = join(f.root, "reader-unclassified");
  f.config.ntulearn.codexPath = reader;
  await f.save();
  const response = materials.map((row) => ({
    id: edition(row),
    kind: "resource",
    role: "resource",
    stem: row.id === "misc" ? "General_Notes" : "Computing_Instructions",
    units: ["Course materials"],
    block: "",
    evidence: "Checked the issued material and current categories.",
    missing: "",
    resourceHome: row.id === "misc" ? "" : home,
  }));
  await writeFile(
    reader,
    [
      "#!/bin/sh",
      "/bin/cat >/dev/null",
      "/bin/cat <<'RESULT'",
      JSON.stringify({
        type: "item.completed",
        item: {
          type: "agent_message",
          text: JSON.stringify({ items: response }),
        },
      }),
      JSON.stringify({ type: "turn.completed" }),
      "RESULT",
      "",
    ].join("\n"),
    { mode: 0o700 },
  );
  assert.equal((await f.file(0, "--preview")).readerAttempts.length, 1);
  assert.equal(await read(f.register), register);
  const definition = join(f.moduleRoot, paths.definition);
  const data = JSON.parse(await read(definition));
  data.structure.resource_categories = [
    { name: "10 Computing Guides", evidence: ["course-site"] },
  ];
  await mkdir(join(f.moduleRoot, home));
  await writeFile(definition, JSON.stringify(data));
  const preview = await f.file(0, "--preview");
  assert.equal(preview.readerAttempts.length, 1);
  assert.equal(preview.modules[0].refiled.length, 1);
  assert.equal(await read(f.register), register);
  assert.deepEqual((await f.file()).readerAttempts, []);
  const after = await read(f.register);
  const categorized = `${home}/MH2100_Computing_Instructions.txt`;
  assert.equal(await read(join(f.moduleRoot, categorized)), materials[0]?.body);
  assert.equal(
    await read(join(f.moduleRoot, destination("instructions"))),
    materials[0]?.body,
  );
  assert.equal(
    await read(join(f.moduleRoot, destination("misc"))),
    materials[1]?.body,
  );
  assert.ok(after.startsWith(register));
  assert.match(await read(f.map), /10 Computing Guides/u);
  assert.doesNotMatch(
    await read(f.map),
    /00 Unclassified\/MH2100_Computing_Instructions/u,
  );
  const replay = await f.file();
  assert.deepEqual(replay.readerAttempts, []);
  assert.equal(replay.modules[0].changed, false);
  assert.equal(await read(f.register), after);
});
