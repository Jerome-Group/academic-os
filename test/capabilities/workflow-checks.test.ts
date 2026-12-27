import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { z } from "zod";

import {
  type Capability,
  capabilityIndex,
} from "../../src/capabilities/catalog.js";
import {
  verificationWorkflows,
  workflowTestFiles,
} from "../../src/capabilities/checks.js";
import {
  createJourneyEvidenceRoot,
  journeyReceiptName,
  verifyJourneyReceipt,
} from "../../src/capabilities/teaching-journey-evidence.js";
import { findCheatsheetExecutable } from "../../src/cheatsheet/toolchain.js";
import { sha256Bytes } from "../../src/checksum.js";
import { runCliWithEnvironment } from "../support/run-cli.js";

it("assigns every compiled suite once and includes every catalogued test", async () => {
  const selections = await Promise.all(
    verificationWorkflows.map((workflow) =>
      workflowTestFiles(process.cwd(), workflow),
    ),
  );
  const selected = selections.flat();
  const suites = (await readdir("dist/test", { recursive: true }))
    .filter((file) => file.endsWith(".test.js"))
    .map((file) => resolve("dist/test", file));
  assert.deepEqual(
    selected.sort(),
    suites.sort(),
    "Assign each suite to exactly one capability workflow",
  );
  const index = capabilityIndex() as { actions: Capability[] };
  for (const action of index.actions)
    for (const file of action.tests)
      assert.ok(
        selected.includes(resolve("dist", file.replace(/\.ts$/u, ".js"))),
        `${action.id}: ${file}`,
      );
});

it("maps every executable workflow to a feature journey", async () => {
  const map = z
    .object({
      features: z.record(
        z.string(),
        z.object({ workflows: z.array(z.string()), entryPoint: z.string() }),
      ),
    })
    .parse(
      JSON.parse(
        await readFile(".agents/skills/verify/feature-map.json", "utf8"),
      ),
    );
  const mapped = new Set(
    Object.values(map.features).flatMap(({ workflows }) => workflows),
  );
  assert.deepEqual(mapped, new Set(verificationWorkflows));
  const ids = new Set(
    capabilityIndex()
      .actions.filter(({ surface }) => surface === "cli")
      .map(({ id }) => id),
  );
  for (const { entryPoint, workflows } of Object.values(map.features)) {
    const action = entryPoint
      .split(" --")[0]
      ?.replace(/^bin\/academic-os /u, "");
    assert.ok(
      action && ids.has(action),
      `Use a registered CLI action in the feature map: ${entryPoint}`,
    );
    const workflow = / --workflow (\S+)/u.exec(entryPoint)?.[1];
    if (workflow)
      assert.ok(
        workflows.includes(workflow),
        `Map the workflow used by ${entryPoint}`,
      );
  }
});

it("exercises the printed cheatsheet interface in the teaching workflow", async () => {
  const selected = await workflowTestFiles(process.cwd(), "teaching");
  for (const file of [
    "cheatsheet/semantic-emphasis",
    "seed-templates/cheatsheet-navigation",
    "seed-templates/cheatsheet-semantic-rendering",
  ]) {
    assert.ok(selected.includes(resolve(`dist/test/${file}.test.js`)), file);
  }
});

async function stageWorkflow(fixture: string, areas: string[]) {
  const root = join(fixture, "installation");
  await cp("dist/src", join(root, "dist/src"), { recursive: true });
  await mkdir(join(root, "bin"));
  await cp("bin/academic-os", join(root, "bin/academic-os"));
  await writeFile(join(root, "package.json"), '{"type":"module"}\n');
  await symlink(
    join(process.cwd(), "node_modules"),
    join(root, "node_modules"),
    "junction",
  );
  const tests = join(root, "dist/test");
  for (const area of areas) await mkdir(join(tests, area), { recursive: true });
  return { root, tests };
}

const servicesAreas = [
  "calendar",
  "tasks",
  "operations",
  "launchd",
  "finish",
  "cli",
];

function verifyInstalledWorkflow(
  installation: string,
  workflow: string,
  log: string,
  overrides: NodeJS.ProcessEnv = {},
) {
  const env = { ...process.env, ...overrides };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(
    process.execPath,
    [
      "bin/academic-os",
      "capabilities",
      "verify",
      "--workflow",
      workflow,
      "--json",
      "--log",
      log,
    ],
    { cwd: installation, env, encoding: "utf8", timeout: 10_000 },
  );
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return result;
}

it("reports a failing selected CLI journey and a clean retry through the public command", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "academic-workflow-proof-"));
  try {
    const { root: installation, tests } = await stageWorkflow(
      fixture,
      servicesAreas,
    );
    await mkdir(join(tests, "support"));
    for (const file of [
      "calendar-refresh-fixture.js",
      "fake-calendar-preload.js",
      "run-cli.js",
    ])
      await cp(join("dist/test/support", file), join(tests, "support", file));
    await writeFile(
      join(tests, "calendar/domain.test.js"),
      'import { test } from "node:test"; test("domain", () => console.log("probe-start", "x".repeat(20000)));\n',
    );
    const calendarJourney = "cli/calendar-refresh-forward-cli.test.js";
    await cp(join("dist/test", calendarJourney), join(tests, calendarJourney));
    const commandRoot = join(installation, "dist/src/commands");
    const command = join(commandRoot, "calendar-refresh-command.js");
    const original = join(commandRoot, "calendar-refresh-original.js");
    await rename(command, original);
    await writeFile(
      command,
      `import {runCalendarRefreshCommand as refresh} from "./calendar-refresh-original.js";
export async function runCalendarRefreshCommand(...args) {
  await refresh(...args);
  process.stderr.write("private-workflow-sentinel");
  process.exitCode = 7;
}
`,
    );
    const run = (log: string) =>
      verifyInstalledWorkflow(installation, "services", join(fixture, log));
    const failed = run("failed.json");
    assert.equal(failed.status, 1, failed.stdout + failed.stderr);
    assert.equal(JSON.parse(failed.stdout).outcome, "failed");
    assert.doesNotMatch(
      failed.stdout + failed.stderr,
      /private-workflow-sentinel/u,
    );
    const detail = JSON.parse(
      await readFile(join(fixture, "failed.json"), "utf8"),
    ).checks[0].privateDiagnostics;
    assert.equal(detail.truncated, false);
    assert.ok(detail.stdout.includes("probe-start"));
    assert.ok(detail.stdout.includes("private-workflow-sentinel"));
    await rename(original, command);
    const retry = run("retry.json");
    assert.equal(retry.status, 0, retry.stdout + retry.stderr);
    assert.equal(JSON.parse(retry.stdout).outcome, "passed");
    const recovered = JSON.parse(
      await readFile(join(fixture, "retry.json"), "utf8"),
    ).checks[0].privateDiagnostics;
    assert.match(
      recovered.stdout,
      /mirrors the complete forward Live calendar without provider mutation/u,
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

it("fails Services when nothing runs, including when Node reports an empty file as passed", async (t) => {
  const fixture = await mkdtemp(join(tmpdir(), "academic-empty-workflow-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const { root: installation, tests } = await stageWorkflow(
    fixture,
    servicesAreas,
  );
  const suite = join(tests, "calendar/domain.test.js");
  for (const [variant, source] of [
    ["missing", undefined],
    ["empty", ""],
    [
      "skip",
      'import { test } from "node:test"; test("skipped", {skip:true}, () => {});',
    ],
    [
      "todo",
      'import { test } from "node:test"; test("todo", {todo:true}, () => {});',
    ],
    [
      "empty-reason",
      'import { test } from "node:test"; test("ignored", {skip:""}, () => {}); test("later", {todo:""}, () => {});',
    ],
    [
      "passed",
      'import { test } from "node:test"; test("ran", {skip:false, todo:false}, () => {});',
    ],
  ] as const) {
    if (source !== undefined) await writeFile(suite, source);
    const log = join(fixture, `${variant}.json`);
    const result = verifyInstalledWorkflow(installation, "services", log);
    const passed = variant === "passed";
    const report = JSON.parse(result.stdout);
    assert.equal(
      result.status,
      passed ? 0 : 1,
      `${variant}: ${result.stdout}${result.stderr}`,
    );
    assert.equal(report.outcome, passed ? "passed" : "failed", variant);
    const retained = JSON.parse(await readFile(log, "utf8"));
    if (variant === "missing") {
      assert.match(retained.failure, /No compiled test suites/u);
      assert.deepEqual(retained.checks, []);
    } else if (!passed) {
      assert.match(
        retained.checks[0].privateDiagnostics.stderr,
        /No verification tests completed successfully/u,
      );
    }
  }
});

it("rejects absent or replaced teaching checks through the public command", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "academic-teaching-proof-"));
  try {
    const { root: installation, tests } = await stageWorkflow(fixture, [
      "learning-materials",
      "skills",
      "cheatsheet",
      "conformance",
      "seed-templates",
      "cli",
    ]);
    const unrelated =
      'import { test } from "node:test"; test("unrelated passing assertion", () => {});\n';
    await writeFile(join(tests, "cheatsheet/other.test.js"), unrelated);
    const suites = [
      "skills/teaching-artifacts",
      "cheatsheet/authoring-package",
      "cheatsheet/portable-release",
      "seed-templates/compilation-startup",
    ];
    const env: NodeJS.ProcessEnv = {
      ACADEMIC_OS_TOOL_PATH: fixture,
      TMPDIR: fixture,
      TMP: fixture,
      TEMP: fixture,
    };
    for (const [variant, source] of [
      ["absent", undefined],
      ["empty", ""],
      ["unrelated", unrelated],
    ] as const) {
      if (source !== undefined)
        for (const suite of suites)
          await writeFile(join(tests, `${suite}.test.js`), source);

      const log = join(fixture, `${variant}.json`);
      const result = verifyInstalledWorkflow(
        installation,
        "teaching",
        log,
        env,
      );
      assert.equal(
        result.status,
        1,
        `${variant}\n${result.stdout}${result.stderr}`,
      );
      assert.equal(JSON.parse(result.stdout).outcome, "failed");
      const diagnostic = JSON.parse(await readFile(log, "utf8")).checks[0]
        .privateDiagnostics;
      assert.match(diagnostic.stdout, /unrelated passing assertion/u);
      assert.match(
        diagnostic.stderr,
        /Missing passing TeX assertion:.*copied teaching verifier publishes/u,
      );
      assert.match(
        diagnostic.stderr,
        /Missing passing TeX assertion:.*validates coupled evidence/u,
      );
      assert.match(
        diagnostic.stderr,
        /Missing passing TeX assertion:.*runs the synthetic cheatsheet journey/u,
      );
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

it("requires the current journey workspace and exact PDF bytes", async () => {
  const root = await createJourneyEvidenceRoot();
  const nextRun = await createJourneyEvidenceRoot();
  try {
    const workspace = join(root, "academic-os-synthetic-midterm-proof");
    const personal = join(
      workspace,
      "Modules/Y2S1/MH2100/10 Learning Materials/30 Personal Notes",
    );
    await mkdir(personal, { recursive: true });
    const preview = join(workspace, "preview.png");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+TJkAAAAASUVORK5CYII=",
      "base64",
    );
    await writeFile(preview, png);
    const pdf = await readFile("docs/examples/mathematics-cheatsheet.pdf");
    const openBook = join(personal, "Synthetic open-book layout.pdf");
    await writeFile(openBook, pdf);
    await writeFile(join(personal, "Synthetic dense layout.pdf"), pdf);

    const profile = { pdfSha256: sha256Bytes(pdf), pages: 2 };
    const evidence = {
      status: "passed",
      workspace,
      preview,
      previewSha256: sha256Bytes(png),
      layoutProfiles: { openBook: profile, dense: profile },
    };
    const receipt = JSON.stringify(evidence);
    for (const run of [root, nextRun])
      await writeFile(join(run, journeyReceiptName), receipt);

    if (findCheatsheetExecutable("pdfinfo") !== undefined) {
      await verifyJourneyReceipt(root);
      const wrongPageCount = {
        ...evidence,
        layoutProfiles: { openBook: { ...profile, pages: 1 }, dense: profile },
      };
      await writeFile(
        join(root, journeyReceiptName),
        JSON.stringify(wrongPageCount),
      );
      await assert.rejects(
        verifyJourneyReceipt(root),
        /Unexpected page count/u,
      );
      await writeFile(join(root, journeyReceiptName), receipt);
    }
    await assert.rejects(
      verifyJourneyReceipt(nextRun),
      /workspace must belong/u,
    );
    await writeFile(preview, png.subarray(0, 8));
    await assert.rejects(verifyJourneyReceipt(root), /Invalid PNG preview/u);
    const changedPng = Buffer.from(png);
    changedPng.writeUInt8(2, 24);
    await writeFile(preview, changedPng);
    await assert.rejects(
      verifyJourneyReceipt(root),
      /Unexpected PNG preview digest/u,
    );
    await writeFile(preview, png);
    await writeFile(openBook, pdf.subarray(0, -10));
    await assert.rejects(
      verifyJourneyReceipt(root),
      /Unexpected digest for the open-book PDF/u,
    );
  } finally {
    await Promise.all(
      [root, nextRun].map((run) => rm(run, { recursive: true, force: true })),
    );
  }
});

it("runs one compiled test stage for Full and standalone Coverage", async (t) => {
  const index = spawnSync(
    process.execPath,
    ["dist/src/cli.js", "capabilities", "index", "--json"],
    { encoding: "utf8" },
  );
  assert.equal(index.status, 0, index.stderr);
  const { profiles } = z
    .object({
      profiles: z.object({
        coverage: z.array(z.string()),
        full: z.array(z.string()),
      }),
    })
    .parse(JSON.parse(index.stdout));
  assert.deepEqual(profiles.coverage, ["rule-coverage:check"]);
  assert.ok(profiles.full.includes("test"));
  assert.ok(!profiles.full.includes("rule-coverage:check"));
  assert.ok(
    !profiles.full.includes("build"),
    "Full already builds for rule coverage",
  );
  const root = await mkdtemp(join(tmpdir(), "academic-profile-trace-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const trace = join(root, "trace");
  await writeFile(
    join(root, "npm"),
    '#!/bin/sh\nprintf "%s\t%s\n" "$ACADEMIC_OS_REQUIRE_TEST_TEX" "$*" >> "$ACADEMIC_OS_TEST_NPM_TRACE"\n',
    { mode: 0o700 },
  );
  for (const [profile, testStage] of [
    ["full", "test"],
    ["coverage", "rule-coverage:check"],
  ] as const) {
    await writeFile(trace, "");
    const result = await runCliWithEnvironment(
      { PATH: root, ACADEMIC_OS_TEST_NPM_TRACE: trace },
      "capabilities",
      "check",
      "--profile",
      profile,
      "--json",
    );
    assert.equal(result.exitCode, 0, result.stdout);
    const commands = (await readFile(trace, "utf8")).trimEnd().split("\n");
    assert.deepEqual(
      commands.filter((line) =>
        /\b(?:build|test|rule-coverage:check|privacy:check)$/u.test(line),
      ),
      [`1\trun --ignore-scripts ${testStage}`],
    );
  }

  const manifest = z
    .object({
      scripts: z.object({
        "rule-coverage:check": z.string(),
        "prerule-coverage:check": z.string(),
        pretest: z.string(),
        test: z.string(),
      }),
    })
    .parse(JSON.parse(await readFile("package.json", "utf8")));
  for (const prehook of ["pretest", "prerule-coverage:check"] as const)
    assert.deepEqual(manifest.scripts[prehook].trim().split(/\s+/u), [
      "npm",
      "run",
      "build",
    ]);
  const entry = "scripts/check-contract-rule-coverage.mjs";
  assert.deepEqual(
    manifest.scripts["rule-coverage:check"].trim().split(/\s+/u),
    ["node", entry],
  );
  assert.deepEqual(manifest.scripts.test.trim().split(/\s+/u), [
    "node",
    entry,
    "--all-tests",
  ]);
});
