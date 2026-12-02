import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import {
  digest,
  encodeCanonicalJson,
} from "../../src/controls/canonical-json.js";
import type { ModuleRecordSelector } from "../../src/controls/generated/module-record-selector-1.js";
import { recordSelectorPath } from "../../src/controls/record-selection.js";
import type { ControlObservation } from "../../src/controls/types.js";
import type { ContextSpan } from "../../src/migration/context-preview-spans.js";
import type { ModuleContextReview } from "../../src/migration/context-review/generated/module-context-review-1.js";
import type { ModuleContextTransitionPlan } from "../../src/migration/context-review/generated/module-context-transition-plan-1.js";
import { compileContextRecordProposal } from "../../src/migration/context-review/propose-context-records.js";
import { OperationalError } from "../../src/operational-error.js";
import {
  moduleCode as canonicalModuleCode,
  generationPath,
  headPath,
} from "../controls/fixtures.js";
import {
  contract9Fixture,
  controlFor,
  moduleDataControls,
  moduleDataFixture,
  unknown,
} from "../controls/module-data-fixtures.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";
import { syntheticHistoricalArchive } from "./historical-archive-fixture.js";

const moduleCode = "AB1234";
const title = "Synthetic Module";
const template = `# ${moduleCode} — ${title}\n\nPurpose: organise learning and work for ${moduleCode}.\n\n## Language\n`;
const definition = `schema_version: 2\ncontract_version: 9\nmodule:\n  code: ${moduleCode}\n  title: ${title}\noffering:\n  academic_year: 2025-2026\n  semester: 1\n  status: past\n`;
const hash = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");

async function fixture(
  t: TestContext,
  source: string | Uint8Array = template,
  code = moduleCode,
) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "context-preview-")),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const moduleRoot = join(driveMount, "Semester", code);
  const admin = join(moduleRoot, "00 Module Admin");
  const config = join(root, "config.json");
  const context = join(moduleRoot, "CONTEXT.md");
  const selector = join(admin, "01 Module Records.json");
  await mkdir(admin, { recursive: true });
  await mkdir(stateRoot, { mode: 0o700 });
  await writeFile(context, source);
  await writeFile(
    join(admin, "10 Module Definition.yaml"),
    definition.replace(`code: ${moduleCode}`, `code: ${code}`),
  );
  await writeFile(
    config,
    JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { root: "Semester", status: "active", modules: [code] },
      },
    }),
  );
  const target = [
    "--config",
    config,
    "--semester",
    "Y1S1",
    "--module",
    code,
    "--json",
  ];
  const preview = ["migration", "preview-context", ...target];
  const select = async () => {
    const staged = await runCli("migration", "stage-records", ...target);
    assert.equal(staged.exitCode, 0, staged.stdout);
    const applied = await runCli(
      "migration",
      "apply-records",
      ...target,
      "--plan-sha256",
      JSON.parse(staged.stdout).planSha256,
    );
    assert.equal(applied.exitCode, 0, applied.stdout);
  };
  return {
    admin,
    context,
    moduleRoot,
    preview,
    root,
    select,
    selector,
    stateRoot,
  };
}

test("configured Context preview covers exact CRLF and multibyte bytes under legacy and selected authority", async (t) => {
  const prefix = template.replaceAll("\n", "\r\n");
  const chunks = [
    prefix,
    "\r\n",
    "- **Résumé** — Placement cue \u{1F4D6}\r\n",
    "\r\n",
    "**Local label**:\r\nA literal definition.\r\nIts second line.\r\n",
    "\r\n",
    "A local convention needs owner interpretation.",
  ];
  const source = chunks.join("");
  const f = await fixture(t, source);
  const initialRoot = await readdir(f.moduleRoot);
  const legacy = await runCli(...f.preview);
  assert.equal(legacy.exitCode, 0, legacy.stdout);
  const plan = JSON.parse(legacy.stdout);
  assert.equal(plan.outcome, "needs-review");
  assert.deepEqual(plan.target, {
    module: moduleCode,
    semester: "Y1S1",
    academicYear: "2025-2026",
    contractVersion: 9,
  });
  assert.deepEqual(plan.authority, {
    kind: "legacy",
    definitionSha256: hash(definition),
  });
  assert.deepEqual(plan.source, {
    path: "CONTEXT.md",
    byteLength: Buffer.byteLength(source),
    sha256: hash(source),
  });
  assert.deepEqual(
    plan.spans.map((span: { kind: string }) => span.kind),
    [
      "seed-scaffold",
      "whitespace",
      "term-candidate",
      "whitespace",
      "term-candidate",
      "whitespace",
      "unresolved",
    ],
  );
  assert.equal(plan.spans[2].term, "Résumé");
  assert.equal(plan.spans[2].meaning, "Placement cue \u{1F4D6}");
  assert.equal(plan.spans[4].term, "Local label");
  assert.equal(
    plan.spans[4].meaning,
    "A literal definition.\nIts second line.",
  );
  let cursor = 0;
  const bytes = Buffer.from(source);
  for (const [index, chunk] of chunks.entries()) {
    const end = cursor + Buffer.byteLength(chunk);
    assert.equal(plan.spans[index].startByte, cursor);
    assert.equal(plan.spans[index].endByte, end);
    assert.deepEqual(bytes.subarray(cursor, end), Buffer.from(chunk));
    cursor = end;
  }
  assert.equal(plan.spans[6].reason, "prose");
  assert.deepEqual(await readdir(f.stateRoot), []);
  assert.deepEqual(await readdir(f.moduleRoot), initialRoot);
  assert.equal(await readFile(f.context, "utf8"), source);

  await f.select();
  const selectedBytes = await readFile(f.selector);
  const stateBefore = await readdir(f.stateRoot, { recursive: true });
  const moduleBefore = await readdir(f.moduleRoot, { recursive: true });
  const selected = await runCli(...f.preview);
  assert.equal(selected.exitCode, 0, selected.stdout);
  const selectedPlan = JSON.parse(selected.stdout);
  assert.deepEqual(selectedPlan.authority, {
    kind: "selected",
    selectorSha256: hash(selectedBytes),
    definitionSha256: JSON.parse(selectedBytes.toString()).records.definition,
  });
  assert.notEqual(selectedPlan.planSha256, plan.planSha256);
  assert.deepEqual(selectedPlan.spans, plan.spans);
  assert.deepEqual(selectedPlan.source, plan.source);
  assert.equal((await runCli(...f.preview)).stdout, selected.stdout);
  assert.deepEqual(
    await readdir(f.stateRoot, { recursive: true }),
    stateBefore,
  );
  assert.deepEqual(
    await readdir(f.moduleRoot, { recursive: true }),
    moduleBefore,
  );
  assert.deepEqual(await readFile(f.selector), selectedBytes);
  assert.equal(await readFile(f.context, "utf8"), source);
});

test("configured Context preview resolves the seed and parks duplicate and unsupported text", async (t) => {
  const f = await fixture(t);
  const seeded = await runCli(...f.preview);
  assert.equal(seeded.exitCode, 0, seeded.stdout);
  assert.equal(JSON.parse(seeded.stdout).outcome, "previewed");
  await writeFile(
    f.context,
    `${template}\n**Café**: First meaning.\n**Cafe\u0301**: Second meaning.\n`,
  );
  const duplicate = JSON.parse((await runCli(...f.preview)).stdout);
  assert.equal(duplicate.outcome, "needs-review");
  assert.deepEqual(
    duplicate.spans.slice(2).map((span: { reason: string }) => span.reason),
    ["duplicate-term", "duplicate-term"],
  );
  await writeFile(
    f.context,
    `${template}\n~~~md\n**Fake term**: Example only.\n~~~\n`,
  );
  const fenced = JSON.parse((await runCli(...f.preview)).stdout);
  assert.equal(fenced.outcome, "needs-review");
  assert.equal(fenced.spans[0].reason, "layout");
  assert.equal(fenced.spans[0].endByte, fenced.source.byteLength);
});

test("configured Context preview keeps unsupported Markdown blocks unresolved", async (t) => {
  const f = await fixture(t);
  const label = "**Local label**:";
  const cases = {
    "tab-separated ordered list": `${label}\r\n1.\tFirst item.\r\n2.\tSecond item.`,
    "empty ordered item": `${label}\n1.\n`,
    "Setext heading": `${label}\nOther heading\n===\n`,
    "inline term in a Setext heading": `${label} Not a glossary entry.\n===\n`,
    "link reference definition": `${label}\n[link]: https://example.test/context\n`,
    "lazy blockquote continuation": `> Quoted example\n${label} Not a glossary entry.\n`,
    "HTML block across blank lines": `<div>\n\n${label} Not a glossary entry.\n\n</div>\n`,
    table: `${label}\nName | Example\n--- | ---\n`,
  };
  for (const [name, body] of Object.entries(cases)) {
    await t.test(name, async () => {
      const source = `${template}\n${body}`;
      await writeFile(f.context, source);
      const preview = await runCli(...f.preview);
      assert.equal(preview.exitCode, 0, preview.stdout);
      const plan = JSON.parse(preview.stdout);
      assert.equal(plan.outcome, "needs-review", preview.stdout);
      let cursor = 0;
      for (const span of plan.spans) {
        assert.notEqual(span.kind, "term-candidate", preview.stdout);
        assert.equal(span.startByte, cursor);
        assert.ok(span.endByte > span.startByte);
        cursor = span.endByte;
      }
      assert.equal(cursor, Buffer.byteLength(source));
      assert.equal(plan.source.sha256, hash(source));
      assert.equal(await readFile(f.context, "utf8"), source);
    });
  }
});

test("configured Context preview compares a legacy Definition with the offering and bounds the source", async (t) => {
  const f = await fixture(t);
  const definitionPath = join(f.admin, "10 Module Definition.yaml");
  await writeFile(
    definitionPath,
    definition.replace("contract_version: 9", "contract_version: 8"),
  );
  const old = await runCli(...f.preview);
  assert.equal(old.exitCode, 0, old.stdout);
  assert.equal(JSON.parse(old.stdout).target.contractVersion, 8);
  await writeFile(
    definitionPath,
    definition.replace("semester: 1", "semester: 2"),
  );
  const mismatch = await runCli(...f.preview);
  assert.equal(mismatch.exitCode, 2, mismatch.stdout);
  assert.equal(JSON.parse(mismatch.stdout).code, "definition-mismatch");
  await writeFile(definitionPath, definition);
  await writeFile(f.context, "x".repeat(256 * 1024 + 1));
  const tooLarge = await runCli(...f.preview);
  assert.equal(tooLarge.exitCode, 2, tooLarge.stdout);
  assert.equal(JSON.parse(tooLarge.stdout).code, "context-too-large");
});

test("configured Context preview refuses absent, unsafe, malformed or competing inputs", async (t) => {
  const f = await fixture(t, Uint8Array.of(0xff));
  const malformed = await runCli(...f.preview);
  assert.equal(malformed.exitCode, 2, malformed.stdout);
  assert.equal(JSON.parse(malformed.stdout).code, "invalid-context-utf8");
  await rm(f.context);
  const missing = await runCli(...f.preview);
  assert.equal(missing.exitCode, 2, missing.stdout);
  assert.equal(JSON.parse(missing.stdout).code, "missing-context");
  const outside = join(f.root, "other.md");
  await writeFile(outside, template);
  await symlink(outside, f.context);
  const unsafe = await runCli(...f.preview);
  assert.equal(unsafe.exitCode, 2, unsafe.stdout);
  assert.equal(JSON.parse(unsafe.stdout).error.code, "invalid-target");
  await rm(f.context);
  await writeFile(f.context, template);
  await f.select();
  await writeFile(join(f.admin, "00 Module.json"), "{}\n");
  const competing = await runCli(...f.preview);
  assert.equal(competing.exitCode, 2, competing.stdout);
  assert.match(
    JSON.parse(competing.stdout).error.message,
    /Two incompatible Module control selectors/u,
  );
});

async function changeInputHook(
  f: Awaited<ReturnType<typeof fixture>>,
  changed: "source" | "selector",
) {
  const destination = changed === "source" ? f.context : f.selector;
  const hook = join(f.root, "change-context-input.mjs");
  await writeFile(
    hook,
    `
      import fs from "node:fs/promises";
      import { syncBuiltinESMExports } from "node:module";
      const open = fs.open;
      let changed = false;
      fs.open = async (path, ...args) => {
        if (!changed && String(path).includes("/module-records/definition/")) {
          changed = true;
          const destination = ${JSON.stringify(destination)};
          const original = await fs.readFile(destination);
          const mode = (await fs.stat(destination)).mode & 0o777;
          const replacement = destination + ".replacement";
          await fs.writeFile(replacement, original, { mode });
          await fs.chmod(replacement, mode);
          await fs.rename(replacement, destination);
        }
        return open(path, ...args);
      };
      syncBuiltinESMExports();
    `,
  );
  return { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` };
}

for (const changed of ["source", "selector"] as const) {
  test(`configured Context preview refuses ${changed} drift after first observation`, async (t) => {
    const f = await fixture(t);
    await f.select();
    const result = await runCliWithEnvironment(
      await changeInputHook(f, changed),
      ...f.preview,
    );
    assert.equal(result.exitCode, 2, result.stdout + result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "refused",
      code: "preview-input-changed",
    });
  });
}

const literal = "- **Résumé** — Placement cue \u{1F4D6}\r\n";

async function reviewFixture(
  t: TestContext,
  unresolved = false,
  {
    code = moduleCode,
    legacyRecords = [],
  }: {
    code?: string;
    legacyRecords?: readonly (readonly [name: string, contents: string])[];
  } = {},
) {
  const source = `${template.replaceAll(moduleCode, code).replaceAll("\n", "\r\n")}\r\n${literal}${unresolved ? "\r\nUnsupported local convention." : ""}`;
  const f = await fixture(t, source, code);
  for (const [name, contents] of legacyRecords)
    await writeFile(join(f.admin, name), contents);
  await f.select();
  const result = await runCli(...f.preview);
  assert.equal(result.exitCode, 0, result.stdout + result.stderr);
  const preview: Pick<
    ModuleContextReview,
    "source" | "authority" | "target"
  > & {
    planSha256: string;
    spans: ContextSpan[];
  } = JSON.parse(result.stdout);
  const observed = preview.spans.find((span) => span.kind === "term-candidate");
  assert.ok(observed);
  const { startByte, endByte } = observed;
  assert.equal(
    Buffer.from(source).subarray(startByte, endByte).toString(),
    literal,
  );
  const termId = "term:local-record";
  const decisionId = "decision:recognize-local-record";
  const evidenceId = "evidence:legacy-term";
  const spans = preview.spans.map(({ startByte, endByte, kind }) =>
    kind === "term-candidate"
      ? { kind: "term" as const, startByte, endByte, termId }
      : { kind, startByte, endByte },
  );
  const [first, ...tail] = spans;
  assert.ok(first);
  const candidate: ModuleContextReview = {
    kind: "module-context-review",
    schemaVersion: 1,
    target: preview.target,
    authority: preview.authority,
    source: preview.source,
    previewSha256: preview.planSha256,
    spans: [first, ...tail],
    evidence: [{ id: evidenceId, startByte, endByte }],
    terms: [
      {
        id: termId,
        term: observed.term,
        meaning: observed.meaning,
        avoid: [],
        consequences: [
          { kind: "distinction", value: "Distinguish the local record." },
        ],
        decision: { kind: "decision", id: decisionId },
        evidence: [{ kind: "evidence", id: evidenceId }],
        supersedes: [],
      },
    ],
    decisions: [
      {
        id: decisionId,
        status: "proposed",
        rationale: "Consider carrying forward the literal local term.",
        scope: { domain: "terminology", subjects: [termId] },
        consequences: [
          { kind: "distinguish", subject: termId, value: observed.term },
        ],
        evidence: [{ kind: "evidence", id: evidenceId }],
        supersedes: [],
      },
    ],
  };
  const path = join(f.root, "context-review.json");
  const put = async (value: unknown) =>
    writeFile(path, JSON.stringify(value), { mode: 0o600 });
  await put(candidate);
  return {
    ...f,
    review: [...f.preview, "--candidate", path],
    candidate,
    path,
    put,
    source,
  };
}

async function snapshotTree(root: string) {
  const paths = (await readdir(root, { recursive: true })).sort();
  return Promise.all(
    paths.map(async (path) => {
      const absolute = join(root, path);
      const entry = await lstat(absolute);
      return {
        path,
        inode: entry.ino,
        mode: entry.mode,
        digest: entry.isFile() ? hash(await readFile(absolute)) : null,
      };
    }),
  );
}

test("compiled Context transition binds the exact offering, decisions and archived bytes", async (t) => {
  const f = await reviewFixture(t, false, {
    code: canonicalModuleCode,
    legacyRecords: [
      ["30 Task Register.yaml", "tasks: []\n"],
      [
        "40 Source Map.yaml",
        "units:\n  2:\n    topics: [Two]\n    lectures: []\n    textbook: []\n    tutorials: []\n",
      ],
      ["50 Textbook Register.yaml", "extractions: []\n"],
    ],
  });
  const proposed = await runCli(...f.review, "--records");
  assert.equal(proposed.exitCode, 0, proposed.stdout + proposed.stderr);
  const proposal: { proposalSha256: string } = JSON.parse(proposed.stdout);
  const selectorBytes = await readFile(f.selector);
  const selector: ModuleRecordSelector = JSON.parse(selectorBytes.toString());
  const context = await readFile(f.context);
  const [range] = f.candidate.evidence;
  const [term] = f.candidate.terms;
  const [decision] = f.candidate.decisions;
  assert.ok(range && term && decision);
  const accepted = { ...decision, status: "accepted" as const };

  const destination = join(f.root, "destination", canonicalModuleCode);
  await mkdir(destination, { recursive: true, mode: 0o700 });
  const controls = moduleDataControls();
  const graphEvidence = controlFor(controls, "evidence");
  const graphTerms = controlFor(controls, "terms");
  const graphDecisions = controlFor(controls, "decisions");
  graphTerms.entries.push(term);
  graphDecisions.entries.push(accepted);

  async function retain(id: string, bytes: Uint8Array) {
    const sha = hash(bytes);
    const path = `.academic-os/retained-inputs/${sha}`;
    graphEvidence.entries.push({
      id,
      citation: "Exact synthetic predecessor",
      locator: {
        kind: "retained-original",
        path,
        byteSha256: sha,
        byteLength: bytes.byteLength,
      },
      checked: unknown(),
      content: {
        kind: "known",
        value: sha,
        evidence: [{ kind: "evidence", id: "evidence:original" }],
      },
    });
    const absolute = join(destination, path);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, bytes);
    return absolute;
  }
  const wholeId = "evidence:original-context";
  const selectorId = "evidence:original-selector";
  const originalRecords = {
    definition: "evidence:original-definition",
    "source-map": "evidence:original-map",
    "task-register": "evidence:original-tasks",
    "textbook-register": "evidence:original-textbooks",
  };
  await retain(wholeId, context);
  await retain(selectorId, selectorBytes);
  const originalPaths = new Map<string, string>();
  const sourceFiles: ControlObservation[] = [
    { kind: "file", path: recordSelectorPath, bytes: selectorBytes },
    { kind: "file", path: "CONTEXT.md", bytes: context },
  ];
  for (const role of [
    "definition",
    "source-map",
    "task-register",
    "textbook-register",
  ] as const) {
    const sha = selector.records[role];
    assert.ok(sha);
    const path = `.academic-os/module-records/${role}/${sha}.json`;
    const bytes = await readFile(join(f.moduleRoot, path));
    assert.equal(hash(bytes), sha);
    sourceFiles.push({ kind: "file", path, bytes });
    originalPaths.set(role, await retain(originalRecords[role], bytes));
  }
  const sourceObservation = {
    target: {
      module: canonicalModuleCode,
      academicYear: selector.identity.academicYear,
      semester: "Y1S1",
    },
    files: sourceFiles,
    candidateBytes: await readFile(f.path),
  };
  const compile = compileContextRecordProposal;
  assert.deepEqual(compile(sourceObservation), proposal);
  assert.deepEqual(
    Reflect.apply(compile, undefined, [
      {
        ...sourceObservation,
        target: { module: canonicalModuleCode, semester: "Y1S1" },
      },
    ]),
    { schemaVersion: 1, outcome: "refused", code: "definition-mismatch" },
  );
  assert.deepEqual(
    compile({
      ...sourceObservation,
      target: { ...sourceObservation.target, academicYear: "2026-2027" },
    }),
    { schemaVersion: 1, outcome: "refused", code: "definition-mismatch" },
  );
  assert.deepEqual(
    compile({
      ...sourceObservation,
      files: sourceFiles.map((file) =>
        file.path === "CONTEXT.md"
          ? { ...file, bytes: Buffer.concat([context, Buffer.from("\n")]) }
          : file,
      ),
    }),
    { schemaVersion: 1, outcome: "refused", code: "stale-preview" },
  );
  assert.deepEqual(
    compile({
      ...sourceObservation,
      files: [
        ...sourceFiles,
        { kind: "file", path: recordSelectorPath, bytes: selectorBytes },
      ],
    }),
    {
      schemaVersion: 1,
      outcome: "refused",
      code: "ambiguous-context-observations",
    },
  );
  assert.throws(
    () =>
      compile({
        ...sourceObservation,
        files: sourceFiles.filter(
          ({ path }) => !path.includes("/task-register/"),
        ),
      }),
    (error: unknown) =>
      error instanceof OperationalError && error.code === "invalid-target",
  );
  const revisedCandidate = Buffer.from(
    JSON.stringify({
      ...f.candidate,
      decisions: [
        {
          ...decision,
          rationale: "A revised decision with the same exact source.",
        },
      ],
    }),
  );
  const revisedProposal = compile({
    ...sourceObservation,
    candidateBytes: revisedCandidate,
  });
  assert.equal(revisedProposal.outcome, "proposed");
  assert.equal(revisedProposal.candidateSha256, hash(revisedCandidate));
  assert.equal(
    revisedProposal.records.decisions.record.decisions[0]?.rationale,
    "A revised decision with the same exact source.",
  );
  assert.notEqual(revisedProposal.proposalSha256, proposal.proposalSha256);
  assert.deepEqual(
    compile({
      ...sourceObservation,
      files: [],
      candidateBytes: Buffer.from("{"),
    }),
    { schemaVersion: 1, outcome: "refused", code: "candidate-schema" },
  );
  const intervalBytes = context.subarray(range.startByte, range.endByte);
  const interval = await retain(range.id, intervalBytes);

  async function writeGraph(input = controls, contractVersion: 8 | 9 = 8) {
    const base = moduleDataFixture(input);
    const files = contractVersion === 9 ? contract9Fixture(base) : base;
    for (const file of files) {
      const path = join(destination, file.path);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, file.bytes);
    }
    const head = files.find(({ path }) => path === headPath);
    assert.ok(head);
    return hash(head.bytes);
  }
  const plan: ModuleContextTransitionPlan = {
    schemaVersion: 1,
    kind: "module-context-transition-plan",
    proposalSha256: proposal.proposalSha256,
    destinationHeadSha256: await writeGraph(),
    originals: {
      context: wholeId,
      selector: selectorId,
      records: originalRecords,
    },
    acceptedDecisions: [{ id: accepted.id, sha256: digest(accepted) }],
  };
  const planPath = join(f.root, "transition-plan.json");
  const args = [
    "migration",
    "check-context-transition",
    ...f.review.slice(2),
    "--plan",
    planPath,
    "--destination-root",
    destination,
  ];
  async function check(value: unknown, code?: string) {
    await writeFile(planPath, JSON.stringify(value));
    const before = await snapshotTree(f.root);
    const result = await runCli(...args);
    assert.deepEqual(await snapshotTree(f.root), before);
    const report = JSON.parse(result.stdout);
    if (code === undefined) {
      assert.equal(result.exitCode, 0, result.stdout + result.stderr);
      assert.ok(
        value && typeof value === "object" && "destinationHeadSha256" in value,
      );
      assert.deepEqual(report, {
        schemaVersion: 1,
        kind: "module-context-transition-check",
        outcome: "checked",
        authority: "unadmitted",
        planSha256: digest(value),
        proposalSha256: plan.proposalSha256,
        destinationHeadSha256: value.destinationHeadSha256,
      });
    } else {
      assert.equal(result.exitCode, 2, result.stdout + result.stderr);
      assert.equal(report.outcome, "refused");
      assert.equal(report.code, code, JSON.stringify(report));
    }
    return report;
  }

  assert.deepEqual(await check(plan), await check(plan));
  const contract9Plan = {
    ...plan,
    destinationHeadSha256: await writeGraph(controls, 9),
  };
  assert.notEqual(
    contract9Plan.destinationHeadSha256,
    plan.destinationHeadSha256,
  );
  assert.deepEqual(await check(contract9Plan), await check(contract9Plan));
  assert.equal(await writeGraph(), plan.destinationHeadSha256);
  await check({ ...plan, authority: "admitted" }, "transition-plan-invalid");
  await check(
    { ...plan, proposalSha256: "1".repeat(64) },
    "stale-context-proposal",
  );
  await check(
    { ...plan, destinationHeadSha256: "1".repeat(64) },
    "destination-head-mismatch",
  );
  await check({ ...plan, acceptedDecisions: [] }, "decision-plan-mismatch");
  await check(
    {
      ...plan,
      originals: {
        ...plan.originals,
        records: { ...originalRecords, "source-map": null },
      },
    },
    "record-archive-mismatch",
  );

  const taskArchive = originalPaths.get("task-register");
  assert.ok(taskArchive);
  const taskBytes = await readFile(taskArchive);
  await rm(taskArchive);
  await check(plan, "record-archive-mismatch");
  await writeFile(taskArchive, taskBytes);
  const changed = Buffer.from(intervalBytes);
  changed.writeUInt8(changed.readUInt8(0) ^ 1, 0);
  await writeFile(interval, changed);
  await check(plan, "context-range-mismatch");
  await rm(interval);
  await check(plan, "context-range-mismatch");
  await writeFile(interval, intervalBytes);

  const unrelatedHead = await writeGraph(moduleDataControls());
  await check(
    { ...plan, destinationHeadSha256: unrelatedHead },
    "destination-term-mismatch",
  );
  graphDecisions.entries[graphDecisions.entries.length - 1] = {
    ...accepted,
    rationale: "Another rationale",
  };
  const changedDecisionHead = await writeGraph();
  await check(
    { ...plan, destinationHeadSha256: changedDecisionHead },
    "destination-decision-mismatch",
  );
  graphDecisions.entries[graphDecisions.entries.length - 1] = accepted;

  const missingRoleHead = await writeGraph(
    controls.filter(({ role }) => role !== "glossary"),
  );
  const missingRole = await check(
    { ...plan, destinationHeadSha256: missingRoleHead },
    "destination-graph",
  );
  assert.ok(
    missingRole.diagnostics.some(
      ({ code }: { code: string }) => code === "missing-module-data-role",
    ),
  );
  assert.equal(await writeGraph(), plan.destinationHeadSha256);
  graphTerms.entries.push({
    ...term,
    id: "term:unreviewed-replacement",
    term: "Synthetic replacement",
    supersedes: [{ kind: "term", id: term.id }],
  });
  await check(
    { ...plan, destinationHeadSha256: await writeGraph() },
    "unreviewed-supersession",
  );
  graphTerms.entries.pop();

  const foreignDecision = {
    ...decision,
    scope: {
      ...decision.scope,
      subjects: [term.id, "module:foreign-offering"] satisfies [
        string,
        ...string[],
      ],
    },
  };
  await f.put({ ...f.candidate, decisions: [foreignDecision] });
  const foreignProposal = await runCli(...f.review, "--records");
  assert.equal(
    foreignProposal.exitCode,
    0,
    foreignProposal.stdout + foreignProposal.stderr,
  );
  const foreignAccepted = { ...foreignDecision, status: "accepted" as const };
  graphDecisions.entries[graphDecisions.entries.length - 1] = foreignAccepted;
  await check(
    {
      ...plan,
      proposalSha256: JSON.parse(foreignProposal.stdout).proposalSha256,
      destinationHeadSha256: await writeGraph(),
      acceptedDecisions: [
        { id: foreignAccepted.id, sha256: digest(foreignAccepted) },
      ],
    },
    "decision-scope-mismatch",
  );
  graphDecisions.entries[graphDecisions.entries.length - 1] = accepted;
  await f.put(f.candidate);
  assert.equal(await writeGraph(), plan.destinationHeadSha256);

  await chmod(destination, 0o755);
  await check(plan, "unsafe-transition-destination");
  await chmod(destination, 0o700);

  const hook = join(f.root, "replace-observed-context-slice.mjs");
  await writeFile(
    hook,
    `
    import fs from "node:fs/promises";
    import { syncBuiltinESMExports } from "node:module";
    const open = fs.open;
    let scans = 0;
    fs.open = async (path, ...args) => {
      if (path === ${JSON.stringify(join(destination, generationPath))} && ++scans === 2)
        await fs.writeFile(${JSON.stringify(interval)}, Buffer.from(${JSON.stringify(changed.toString("base64"))}, "base64"));
      return open(path, ...args);
    };
    syncBuiltinESMExports();
  `,
  );
  await writeFile(planPath, JSON.stringify(plan));
  const beforeReplacement = await snapshotTree(f.root);
  const replacement = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    ...args,
  );
  assert.equal(
    replacement.exitCode,
    2,
    replacement.stdout + replacement.stderr,
  );
  assert.equal(
    JSON.parse(replacement.stdout).code,
    "destination-input-changed",
  );
  assert.deepEqual(await readFile(interval), changed);
  const untouched = ({ path }: { path: string }) =>
    path !== relative(f.root, interval);
  assert.deepEqual(
    (await snapshotTree(f.root)).filter(untouched),
    beforeReplacement.filter(untouched),
  );
  await writeFile(interval, intervalBytes);

  await writeFile(
    join(destination, "00 Module Admin/01 Module Records.json"),
    selectorBytes,
  );
  await check(plan, "destination-head-mismatch");
  await rm(join(destination, "00 Module Admin/01 Module Records.json"));
  await writeFile(f.context, `${f.source}\r\n`);
  await check(plan, "stale-preview");
});

test("compiled Context review validates exact candidate bytes and preserves all inputs", async (t) => {
  for (const unresolved of [false, true]) {
    await t.test(
      unresolved
        ? "unsupported content remains unresolved"
        : "typed literal evidence",
      async (t) => {
        const f = await reviewFixture(t, unresolved);
        const before = await snapshotTree(f.root);
        const result = await runCli(...f.review);
        assert.equal(result.exitCode, 0, result.stdout + result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), {
          schemaVersion: 1,
          outcome: unresolved ? "needs-review" : "validated",
          authority: "unadmitted",
          previewSha256: f.candidate.previewSha256,
          candidateSha256: hash(await readFile(f.path)),
          counts: {
            terms: 1,
            decisions: 1,
            spans: f.candidate.spans.length,
            unresolved: Number(unresolved),
          },
        });
        assert.equal((await runCli(...f.review)).stdout, result.stdout);
        assert.deepEqual(await snapshotTree(f.root), before);
      },
    );
  }
});

test("compiled Context record proposal binds the exact selected authority and preserves it", async (t) => {
  const f = await reviewFixture(t);
  const before = await snapshotTree(f.root);
  const selected = await readFile(f.selector);
  const first = await runCli(...f.review, "--records");
  assert.equal(first.exitCode, 0, first.stdout + first.stderr);
  const { outcome, proposalSha256, ...proposal } = JSON.parse(first.stdout);
  assert.equal(outcome, "proposed");
  assert.equal(proposal.kind, "module-context-records-proposal");
  assert.equal(proposal.schemaVersion, 1);
  assert.equal(proposal.authority, "unadmitted");
  assert.equal(proposalSha256, digest(proposal));
  assert.equal(proposal.candidateSha256, hash(await readFile(f.path)));
  assert.equal(proposal.previewSha256, f.candidate.previewSha256);
  assert.deepEqual(proposal.target, f.candidate.target);
  assert.deepEqual(proposal.base, {
    selectorSha256: hash(selected),
    selector: JSON.parse(selected.toString()),
  });
  assert.deepEqual(proposal.source, f.candidate.source);
  assert.deepEqual(proposal.spans, f.candidate.spans);
  assert.deepEqual(proposal.evidence, f.candidate.evidence);
  const terms = proposal.records.terms;
  const decisions = proposal.records.decisions;
  assert.equal(terms.record.kind, "module-context-terms");
  assert.equal(decisions.record.kind, "module-context-decisions");
  assert.equal(terms.sha256, digest(terms.record));
  assert.equal(decisions.sha256, digest(decisions.record));
  assert.deepEqual(terms.record.terms, f.candidate.terms);
  assert.deepEqual(decisions.record.decisions, f.candidate.decisions);
  assert.ok(
    decisions.record.decisions.every(
      ({ status }: { status: string }) => status === "proposed",
    ),
  );
  for (const { record } of [terms, decisions]) {
    assert.deepEqual(record.identity, proposal.base.selector.identity);
    assert.deepEqual(record.source, f.candidate.source);
    assert.deepEqual(record.evidence, f.candidate.evidence);
  }
  const repeated = await runCli(...f.review, "--records");
  assert.equal(repeated.stdout, first.stdout);
  assert.equal((await runCli(...f.preview, "--records")).exitCode, 2);
  assert.deepEqual(await snapshotTree(f.root), before);
});

test("compiled Context record proposal refuses unresolved source without writing", async (t) => {
  const f = await reviewFixture(t, true);
  const before = await snapshotTree(f.root);
  const result = await runCli(...f.review, "--records");
  assert.equal(result.exitCode, 2, result.stdout + result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    schemaVersion: 1,
    outcome: "refused",
    code: "candidate-unresolved",
  });
  assert.deepEqual(await snapshotTree(f.root), before);
});

test("compiled Context review refuses invalid typed candidates without writing", async (t) => {
  const f = await reviewFixture(t, true);
  async function refused(code: string) {
    const before = await snapshotTree(f.root);
    for (const options of [[], ["--records"]]) {
      const result = await runCli(...f.review, ...options);
      assert.equal(result.exitCode, 2, result.stdout + result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), {
        schemaVersion: 1,
        outcome: "refused",
        code,
      });
    }
    assert.deepEqual(await snapshotTree(f.root), before);
  }
  const { candidate } = f;
  const [term] = candidate.terms;
  const [decision] = candidate.decisions;
  const [evidence] = candidate.evidence;
  assert.ok(term && decision && evidence);
  const [first, second, ...rest] = candidate.spans;
  assert.ok(second);
  for (const [name, value, code] of [
    [
      "dropped span",
      { spans: [first, second, ...rest.slice(0, -1)] },
      "candidate-spans",
    ],
    [
      "overlapping span",
      { spans: [first, { ...second, startByte: 0 }, ...rest] },
      "candidate-spans",
    ],
    [
      "unsupported text promoted",
      {
        spans: candidate.spans.map((span) =>
          span.kind === "unresolved"
            ? { ...span, kind: "term", termId: term.id }
            : span,
        ),
      },
      "candidate-spans",
    ],
    [
      "changed literal",
      { terms: [{ ...term, meaning: "Different meaning" }] },
      "candidate-spans",
    ],
    [
      "forged evidence range",
      { evidence: [{ ...evidence, startByte: 1 }] },
      "candidate-spans",
    ],
    ["dangling decision", { decisions: [] }, "candidate-graph"],
    ["dangling evidence", { evidence: [] }, "candidate-graph"],
    [
      "caller approval",
      { decisions: [{ ...decision, status: "accepted" }] },
      "candidate-graph",
    ],
    ["duplicate identity", { terms: [term, term] }, "candidate-graph"],
    [
      "supersession cycle",
      {
        decisions: [
          { ...decision, supersedes: [{ kind: "decision", id: decision.id }] },
        ],
      },
      "candidate-graph",
    ],
    [
      "alternate offering",
      { target: { ...candidate.target, academicYear: "2026-2027" } },
      "stale-preview",
    ],
    [
      "changed Definition digest",
      {
        authority: { ...candidate.authority, definitionSha256: "f".repeat(64) },
      },
      "stale-preview",
    ],
    [
      "changed preview digest",
      { previewSha256: "f".repeat(64) },
      "stale-preview",
    ],
    [
      "typed records from another schema",
      { schemaVersion: 2 },
      "candidate-schema",
    ],
  ] as const) {
    await t.test(name, async () => {
      await f.put({ ...candidate, ...value });
      await refused(code);
    });
  }
  await t.test("duplicate JSON key", async () => {
    await writeFile(f.path, '{"schemaVersion":1,"schemaVersion":1}');
    await refused("candidate-schema");
  });
});

test("compiled Context review refuses stale source and selection, leaving current authority unchanged", async (t) => {
  const f = await reviewFixture(t);
  const selector = await readFile(f.selector);
  const selected = JSON.parse(selector.toString());
  const sourceMap =
    '{"kind":"source-map","record":{"units":[]},"schemaVersion":1}\n';
  const sourceMapDigest = hash(sourceMap);
  const records = join(f.moduleRoot, ".academic-os/module-records/source-map");
  await mkdir(records, { recursive: true });
  await writeFile(join(records, `${sourceMapDigest}.json`), sourceMap);
  selected.records["source-map"] = sourceMapDigest;
  for (const [name, change, code] of [
    [
      "source changed",
      () =>
        writeFile(
          f.context,
          f.source.replace("Placement cue", "Placement act"),
        ),
      "stale-preview",
    ],
    [
      "selector changed",
      () => writeFile(f.selector, `${JSON.stringify(selected)}\n`),
      "stale-preview",
    ],
    [
      "legacy still previews",
      () => rm(f.selector),
      "requires-selected-contract-9",
    ],
  ] as const) {
    await t.test(name, async () => {
      await writeFile(f.context, f.source);
      await writeFile(f.selector, selector);
      await change();
      const before = await snapshotTree(f.root);
      for (const options of [[], ["--records"]]) {
        const result = await runCli(...f.review, ...options);
        assert.equal(result.exitCode, 2, result.stdout + result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), {
          schemaVersion: 1,
          outcome: "refused",
          code,
        });
      }
      assert.deepEqual(await snapshotTree(f.root), before);
      assert.equal((await runCli(...f.preview)).exitCode, 0);
    });
  }
});

for (const changed of ["source", "selector"] as const) {
  for (const records of [false, true]) {
    const route = records ? "record proposal" : "review";
    test(`compiled Context ${route} refuses same-byte ${changed} replacement during observation`, async (t) => {
      const f = await reviewFixture(t);
      const hook = await changeInputHook(f, changed);
      const before = await snapshotTree(f.root);
      const options = records ? ["--records"] : [];
      const result = await runCliWithEnvironment(hook, ...f.review, ...options);
      assert.equal(result.exitCode, 2, result.stdout + result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), {
        schemaVersion: 1,
        outcome: "refused",
        code: "preview-input-changed",
      });
      const after = await snapshotTree(f.root);
      const replaced =
        changed === "source" ? "CONTEXT.md" : "01 Module Records.json";
      assert.notEqual(
        after.find(({ path }) => path.endsWith(replaced))?.inode,
        before.find(({ path }) => path.endsWith(replaced))?.inode,
      );
      const ioEffects = (snapshot: typeof before) =>
        snapshot.map((entry) =>
          entry.path.endsWith(replaced) ? { ...entry, inode: 0 } : entry,
        );
      assert.deepEqual(ioEffects(after), ioEffects(before));
    });
  }
}

test("qualifies archived Context through the exact detached review and refuses borrowed custody", {
  skip: process.platform !== "darwin",
}, async (t) => {
  const f = await reviewFixture(t, false, { code: "MH2100" });
  const proposed = await runCli(...f.review, "--records");
  assert.equal(proposed.exitCode, 0, proposed.stdout + proposed.stderr);
  const expected = JSON.parse(proposed.stdout);
  const selectorBytes = await readFile(f.selector);
  const selector: ModuleRecordSelector = JSON.parse(selectorBytes.toString());
  const retainedDefinition = await readFile(
    join(
      f.moduleRoot,
      ".academic-os/module-records/definition",
      `${selector.records.definition}.json`,
    ),
  );
  const archivedDefinition = (
    await readFile(join(f.moduleRoot, writtenControlPaths.definition), "utf8")
  ).replace("contract_version: 9", "contract_version: 3");
  const archivedContext = await readFile(f.context, "utf8");
  const review = await readFile(f.path);
  const release = hash(
    await readFile(
      new URL("../../src/controls-publication/release.json", import.meta.url),
    ),
  );
  const packetPath = join(f.root, "archive-context.json");
  const b64 = (value: string | Uint8Array) =>
    Buffer.from(value).toString("base64");
  function archiveFor(definitionText: string) {
    return syntheticHistoricalArchive([
      {
        path: writtenControlPaths.context,
        text: archivedContext,
        reason: "reserved-control",
      },
      {
        path: writtenControlPaths.definition,
        text: definitionText,
        reason: "reserved-control",
      },
    ]);
  }
  const accepted = archiveFor(archivedDefinition);
  const acceptance = digest(accepted.acceptance);
  const packet = {
    ...accepted.packet,
    contextBase64: b64(archivedContext),
    definitionBase64: b64(archivedDefinition),
    detachedSelectorBase64: b64(selectorBytes),
    detachedDefinitionBase64: b64(retainedDefinition),
    reviewCandidateBase64: b64(review),
  };
  async function drive(
    value: unknown,
    acceptedDigest = acceptance,
    proposalDigest = expected.proposalSha256,
  ) {
    const bytes = Buffer.from(encodeCanonicalJson(value));
    await writeFile(packetPath, bytes);
    const before = await snapshotTree(f.root);
    const result = await runCli(
      "migration",
      "preview-context",
      "--archive-input",
      packetPath,
      "--input-sha256",
      hash(bytes),
      "--release-sha256",
      release,
      "--acceptance-sha256",
      acceptedDigest,
      "--context-proposal-sha256",
      proposalDigest,
      "--json",
    );
    assert.deepEqual(await snapshotTree(f.root), before);
    return result;
  }
  async function refuse(
    value: unknown,
    code: string,
    acceptedDigest = acceptance,
    proposalDigest = expected.proposalSha256,
  ) {
    const result = await drive(value, acceptedDigest, proposalDigest);
    assert.equal(result.exitCode, 2, result.stdout + result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "refused",
      authority: "unadmitted",
      effects: [],
      code,
    });
  }

  const qualified = await drive(packet);
  assert.equal(qualified.exitCode, 0, qualified.stdout + qualified.stderr);
  assert.equal((await drive(packet)).stdout, qualified.stdout);
  const result = JSON.parse(qualified.stdout);
  assert.equal(result.scope, "archived-context-and-detached-review-only");
  assert.equal(result.authority, "unadmitted");
  assert.deepEqual(result.effects, []);
  assert.equal(result.archive.acceptanceSha256, acceptance);
  assert.equal(result.archive.originalProvenance, "unknown");
  assert.equal(
    result.detachedReview.custody,
    "supplied-detached-record-snapshot",
  );
  assert.equal(result.detachedReview.proposalSha256, expected.proposalSha256);
  assert.equal(
    result.detachedReview.definitionSha256,
    hash(retainedDefinition),
  );
  assert.deepEqual(result.source.context, expected.source);
  assert.equal(result.source.definition.contractVersion, 3);
  assert.equal(result.detachedReview.contractVersion, 9);
  assert.deepEqual(
    result.controls[0].entries,
    expected.records.terms.record.terms,
  );
  assert.deepEqual(
    result.controls[1].entries,
    expected.records.decisions.record.decisions,
  );
  assert.deepEqual(
    result.controls[1].entries.map(({ status }: { status: string }) => status),
    ["proposed"],
  );

  await refuse(
    { ...packet, contextBase64: b64(`${archivedContext}\n`) },
    "context-archive-custody-mismatch",
  );
  await refuse(
    { ...packet, detachedDefinitionBase64: b64("{}\n") },
    "invalid-detached-context-selection",
  );
  await refuse(
    packet,
    "detached-context-proposal-mismatch",
    acceptance,
    "0".repeat(64),
  );
  const borrowedDefinition = archivedDefinition.replace(
    "title: Synthetic Module",
    "title: Other synthetic Module",
  );
  const borrowed = archiveFor(borrowedDefinition);
  await refuse(
    {
      ...packet,
      acceptanceRecordBase64: borrowed.packet.acceptanceRecordBase64,
    },
    "archive-acceptance-mismatch",
    digest(borrowed.acceptance),
  );
  await refuse(
    {
      ...packet,
      ...borrowed.packet,
      definitionBase64: b64(borrowedDefinition),
    },
    "detached-context-definition-mismatch",
    digest(borrowed.acceptance),
  );
  await refuse(
    {
      ...packet,
      identityBase64: b64(
        encodeCanonicalJson({ ...accepted.identity, module: "module:other" }),
      ),
    },
    "archive-identity-mismatch",
  );
  const otherOfferings = [
    ["academic_year: 2025-2026", "academic_year: 2026-2027"],
    ["semester: 1", "semester: 2"],
  ] as const;
  for (const [original, replacement] of otherOfferings) {
    assert.ok(archivedDefinition.includes(original));
    const otherDefinition = archivedDefinition.replace(original, replacement);
    const otherArchive = archiveFor(otherDefinition);
    assert.deepEqual(otherArchive.identity, accepted.identity);
    await refuse(
      {
        ...packet,
        ...otherArchive.packet,
        definitionBase64: b64(otherDefinition),
      },
      "detached-context-definition-mismatch",
      digest(otherArchive.acceptance),
    );
  }
  const alteredReview = {
    ...f.candidate,
    decisions: f.candidate.decisions.map((item) => ({
      ...item,
      rationale: "A different synthetic review.",
    })),
  };
  await refuse(
    {
      ...packet,
      reviewCandidateBase64: b64(encodeCanonicalJson(alteredReview)),
    },
    "detached-context-proposal-mismatch",
  );
});
