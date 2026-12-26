import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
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

it("reports a failing selected CLI journey and a clean retry through the public command", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "academic-workflow-proof-"));
  const installation = join(fixture, "installation");
  try {
    await cp("dist/src", join(installation, "dist/src"), { recursive: true });
    await cp("dist/test/support", join(installation, "dist/test/support"), {
      recursive: true,
    });
    await writeFile(join(installation, "package.json"), '{"type":"module"}\n');
    await symlink(
      join(process.cwd(), "node_modules"),
      join(installation, "node_modules"),
      "junction",
    );
    for (const area of ["calendar", "tasks", "operations", "launchd", "cli"])
      await mkdir(join(installation, "dist/test", area), { recursive: true });
    await writeFile(
      join(installation, "dist/test/calendar/domain.test.js"),
      'import { test } from "node:test"; test("domain", () => console.log("probe-start", "x".repeat(20000)));\n',
    );
    const journey = join(
      installation,
      "dist/test/cli/calendar-refresh-cli.test.js",
    );
    const original = await readFile(
      "dist/test/cli/calendar-refresh-cli.test.js",
      "utf8",
    );
    const assertion = 'assert.equal(report.outcome, "refreshed");';
    assert.ok(original.includes(assertion));
    await writeFile(
      journey,
      original.replace(
        assertion,
        'assert.equal(report.outcome, "private-workflow-sentinel");',
      ),
    );
    const environment = { ...process.env };
    delete environment.NODE_TEST_CONTEXT;
    const run = (log: string) =>
      spawnSync(
        process.execPath,
        [
          join(installation, "dist/src/cli.js"),
          "capabilities",
          "verify",
          "--workflow",
          "services",
          "--json",
          "--log",
          join(fixture, log),
        ],
        {
          cwd: installation,
          env: environment,
          encoding: "utf8",
        },
      );
    const failed = run("failed.json");
    assert.equal(failed.status, 1, failed.stdout + failed.stderr);
    assert.equal(JSON.parse(failed.stdout).outcome, "failed");
    assert.ok(!failed.stdout.includes("private-workflow-sentinel"));
    const detail = JSON.parse(
      await readFile(join(fixture, "failed.json"), "utf8"),
    ).checks[0].privateDiagnostics;
    assert.equal(detail.truncated, false);
    assert.ok(detail.stdout.includes("probe-start"));
    assert.ok(detail.stdout.includes("private-workflow-sentinel"));
    await writeFile(journey, original);
    const retry = run("retry.json");
    assert.equal(retry.status, 0, retry.stdout + retry.stderr);
    assert.equal(JSON.parse(retry.stdout).outcome, "passed");
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

it("rejects absent or replaced teaching checks through the public command", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "academic-teaching-proof-"));
  const installation = join(fixture, "installation");
  try {
    await cp("dist/src", join(installation, "dist/src"), { recursive: true });
    await mkdir(join(installation, "bin"));
    await cp("bin/academic-os", join(installation, "bin/academic-os"));
    await writeFile(join(installation, "package.json"), '{"type":"module"}\n');
    await symlink(
      join(process.cwd(), "node_modules"),
      join(installation, "node_modules"),
      "junction",
    );

    const tests = join(installation, "dist/test");
    for (const area of [
      "learning-materials",
      "skills",
      "cheatsheet",
      "conformance",
      "seed-templates",
      "cli",
    ])
      await mkdir(join(tests, area), { recursive: true });

    const unrelated =
      'import { test } from "node:test"; test("unrelated passing assertion", () => {});\n';
    await writeFile(join(tests, "cheatsheet/other.test.js"), unrelated);
    const suites = [
      "cheatsheet/authoring-package",
      "cheatsheet/portable-release",
      "seed-templates/compilation-startup",
    ];
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ACADEMIC_OS_TOOL_PATH: fixture,
      TMPDIR: fixture,
      TMP: fixture,
      TEMP: fixture,
    };
    delete env.NODE_TEST_CONTEXT;
    for (const [variant, source] of [
      ["absent", undefined],
      ["empty", "// Empty compiled suite.\n"],
      ["unrelated", unrelated],
    ] as const) {
      if (source !== undefined)
        for (const suite of suites)
          await writeFile(join(tests, `${suite}.test.js`), source);

      const log = join(fixture, `${variant}.json`);
      const result = spawnSync(
        process.execPath,
        [
          "bin/academic-os",
          "capabilities",
          "verify",
          "--workflow",
          "teaching",
          "--json",
          "--log",
          log,
        ],
        { cwd: installation, env, encoding: "utf8", timeout: 10_000 },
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

it("keeps the full compiled rule check out of standalone Coverage", async () => {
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
  const manifest = z
    .object({
      scripts: z.object({
        "rule-coverage:check": z.string(),
        "prerule-coverage:check": z.literal("npm run build"),
        pretest: z.literal("npm run build"),
        test: z.literal(
          "node scripts/check-contract-rule-coverage.mjs --all-tests",
        ),
      }),
    })
    .parse(JSON.parse(await readFile("package.json", "utf8")));
  assert.equal(
    manifest.scripts["rule-coverage:check"],
    "node scripts/check-contract-rule-coverage.mjs",
  );
});
