import assert from "node:assert/strict";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import { recordSelectorPath } from "../../src/controls/authority-paths.js";
import { generationPath, moduleCode, sha } from "../controls/fixtures.js";
import { contract9Fixture } from "../controls/module-data-fixtures.js";
import { learningWorkspacePaths } from "../fixtures/learning-workspace.js";
import { universalPaths } from "../fixtures/universal-structure.js";
import { writeWeeklyGhFixture } from "../fixtures/weekly-gh-provider.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

async function configFile(contents: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-routine-cli-"));
  temporaryRoots.push(root);
  const path = join(root, "config.json");
  await writeFile(path, JSON.stringify(contents));
  return path;
}

describe("academic-os routine morning", () => {
  it("uses the configured checkout for repository repair and skips it for Modules-only runs", async () => {
    const root = await mkdtemp(join(tmpdir(), "routine-configured-checkout-"));
    temporaryRoots.push(root);
    const driveMount = join(root, "drive");
    const stateRoot = join(root, "state");
    const repositoryCheckout = join(root, "missing-automation-checkout");
    const marker = join(root, "observed-checkout.txt");
    const hook = join(root, "observe-checkout.mjs");
    await Promise.all([mkdir(driveMount), mkdir(stateRoot, { mode: 0o700 })]);
    await writeFile(
      hook,
      `import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
const realpath=fs.realpath;
fs.realpath=async (path,...args)=>{
  if(path===${JSON.stringify(repositoryCheckout)}) await fs.writeFile(${JSON.stringify(marker)},path);
  if(path===${JSON.stringify(process.cwd())}) throw new Error('Fixture excludes the actual checkout');
  return realpath(path,...args);
};
syncBuiltinESMExports();
`,
    );
    const { ghPath } = await writeWeeklyGhFixture(root);
    const config = await configFile({
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: { Y2S1: { root: "Semester", status: "active", modules: [] } },
      routine: { codexPath: join(root, "unused"), ghPath, repositoryCheckout },
    });
    const args = [
      "routine",
      "morning",
      "--config",
      config,
      "--retain-artifacts",
      "--json",
    ];
    const environment = {
      NODE_OPTIONS: `--import=${pathToFileURL(hook).href}`,
    };
    const full = await runCliWithEnvironment(environment, ...args);
    assert.equal(full.exitCode, 0, full.stdout);
    const report = JSON.parse(full.stdout);
    assert.equal(report.repositoryRepair.code, "repository-repair-unavailable");
    assert.equal(await readFile(marker, "utf8"), repositoryCheckout);

    await rm(marker);
    const scoped = await runCliWithEnvironment(
      environment,
      ...args,
      "--modules-only",
    );
    assert.equal(scoped.exitCode, 0, scoped.stdout);
    assert.equal(JSON.parse(scoped.stdout).repositoryRepair, undefined);
    await assert.rejects(lstat(marker), { code: "ENOENT" });

    const manual = await runCliWithEnvironment(
      environment,
      "routine",
      "repository-repair",
      "--config",
      config,
      "--check-only",
      "--json",
    );
    assert.equal(await readFile(marker, "utf8"), repositoryCheckout);
    assert.equal(manual.exitCode, 2, manual.stdout);
    assert.equal(JSON.parse(manual.stdout).error.code, "operational-failure");
  });

  it("observes a generated Module without invoking writers and refuses changed authority", async () => {
    const root = await mkdtemp(join(tmpdir(), "routine-generated-contract-"));
    temporaryRoots.push(root);
    const driveMount = join(root, "Drive");
    const stateRoot = join(root, "State");
    const moduleRoot = join(driveMount, "Semester", moduleCode);
    const codexPath = join(root, "codex");
    const codexLog = join(root, "codex-was-invoked");
    await mkdir(stateRoot, { mode: 0o700 });
    await writeFile(
      codexPath,
      `#!${process.execPath}
require("node:fs").writeFileSync(${JSON.stringify(codexLog)}, "started");
process.exitCode=1;
`,
      { mode: 0o700 },
    );
    const { ghPath, providerPath } = await writeWeeklyGhFixture(root);
    const provider = await readFile(providerPath);
    for (const [path, kind] of new Map([
      ...universalPaths,
      ...learningWorkspacePaths,
    ])) {
      if (kind === "directory") {
        await mkdir(join(moduleRoot, path), { recursive: true });
      } else if (path !== "CONTEXT.md") {
        await mkdir(dirname(join(moduleRoot, path)), { recursive: true });
        await writeFile(join(moduleRoot, path), "Retained synthetic input.\n");
      }
    }
    const files = contract9Fixture();
    for (const { path, bytes } of files) {
      await mkdir(dirname(join(moduleRoot, path)), { recursive: true });
      await writeFile(join(moduleRoot, path), bytes);
    }
    const checkedAt = new Date().toISOString();
    await writeFile(
      join(moduleRoot, "NTULearn", "Sync status.json"),
      JSON.stringify({
        schemaVersion: 1,
        producer: "ntulearn",
        status: "complete",
        startedAt: checkedAt,
        finishedAt: checkedAt,
        lastSuccessfulAt: checkedAt,
        counts: {
          downloaded: 0,
          skipped: 0,
          markdown: 0,
          uncopied: 0,
          failures: 0,
        },
        unread: [],
      }),
    );
    const config = await configFile({
      driveMount,
      stateRoot,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { root: "Semester", status: "active", modules: [moduleCode] },
      },
      routine: { codexPath, ghPath },
    });
    const configBytes = await readFile(config);
    const args = [
      "routine",
      "morning",
      "--config",
      config,
      "--retain-artifacts",
      "--modules-only",
      "--json",
    ];
    const before = await snapshot(driveMount);
    const first = await runCli(...args);
    assert.equal(first.exitCode, 0, first.stdout + first.stderr);
    const pass = JSON.parse(first.stdout);
    assert.equal(pass.outcome, "quiet");
    assert.equal(pass.issue.actionable, false);
    assert.deepEqual(
      pass.prelude.map(({ outcome }: { outcome: string }) => outcome),
      ["current", "skipped", "refreshed"],
    );
    const [module] = pass.modules;
    assert.equal(module.canonicalStructuralOutcome, "conformant");
    assert.deepEqual(module.maintenance, []);
    assert.deepEqual(module.failures, []);
    assert.deepEqual(await readdir(module.artifacts), [
      "canonical-structural-audit.json",
    ]);
    const audit = JSON.parse(
      await readFile(
        join(module.artifacts, "canonical-structural-audit.json"),
        "utf8",
      ),
    );
    const [head] = files;
    assert.ok(head);
    assert.equal(audit.selectedHeadSha256, sha(head.bytes));
    assert.equal(audit.coverage, "canonical-structure");
    assert.equal(audit.access, "read-only");
    assert.deepEqual(await snapshot(driveMount), before);

    const importReceipt = join(moduleRoot, "NTULearn", "Sync status.json");
    const importerBytes = await readFile(importReceipt);
    await rm(importReceipt);
    const missing = await runCli(...args);
    assert.equal(missing.exitCode, 0, missing.stdout + missing.stderr);
    const missingReport = JSON.parse(missing.stdout);
    assert.equal(missingReport.issue.actionable, true);
    assert.equal(missingReport.prelude[0].outcome, "attention");
    assert.equal(
      missingReport.modules[0].canonicalStructuralOutcome,
      "conformant",
    );
    await writeFile(importReceipt, importerBytes);

    const requiredDirectory = join(
      moduleRoot,
      "70 Learning/20 Tutorials/records",
    );
    await rmdir(requiredDirectory);
    const deviation = await runCli(...args);
    assert.equal(deviation.exitCode, 0, deviation.stdout + deviation.stderr);
    const deviationReport = JSON.parse(deviation.stdout);
    assert.equal(deviationReport.prelude[0].outcome, "current");
    assert.equal(deviationReport.issue.actionable, true);
    assert.equal(
      deviationReport.modules[0].canonicalStructuralOutcome,
      "deviation",
    );
    assert.deepEqual(deviationReport.modules[0].failures, []);
    await mkdir(requiredDirectory);

    const manifest = files.find(({ path }) => path === generationPath);
    assert.ok(manifest);
    const manifestPath = join(moduleRoot, generationPath);
    const selectorPath = join(moduleRoot, recordSelectorPath);
    await writeFile(manifestPath, "Changed manifest.\n");
    for (const conflict of [false, true]) {
      if (conflict) {
        await writeFile(manifestPath, manifest.bytes);
        await writeFile(selectorPath, "{}\n");
      }
      const damaged = await snapshot(driveMount);
      const result = await runCli(...args);
      assert.equal(result.exitCode, 0, result.stdout + result.stderr);
      const report = JSON.parse(result.stdout);
      assert.equal(report.issue.actionable, true);
      assert.equal(report.modules[0].canonicalStructuralOutcome, undefined);
      assert.equal(report.modules[0].failures[0].code, "invalid-target");
      assert.deepEqual(await readdir(report.modules[0].artifacts), []);
      assert.deepEqual(await snapshot(driveMount), damaged);
    }
    assert.deepEqual(await readFile(config), configBytes);
    assert.deepEqual(await readFile(providerPath), provider);
    await assert.rejects(lstat(codexLog), { code: "ENOENT" });
  });

  it("states its usage when no config is named", async () => {
    const result = await runCli("routine", "morning", "--json");

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    assert.equal(JSON.parse(result.stdout).error.code, "invalid-arguments");
  });

  it("requires the cohort configuration", async () => {
    const path = await configFile({
      driveMount: "/drive",
      stateRoot: "/state",
      semester: "Y2S1",
      module: "AB1234",
      semesterRoots: { Y2S1: "Modules/Y2S1" },
    });

    const result = await runCli(
      "routine",
      "morning",
      "--config",
      path,
      "--json",
    );

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    const { error } = JSON.parse(result.stdout);
    assert.equal(error.code, "invalid-config");
    assert.match(error.message, /cohort configuration/u);
  });

  it("requires the paths of the tools it runs at 06:00", async () => {
    const path = await configFile({
      driveMount: "/drive",
      stateRoot: "/state",
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: { root: "Y2S1", status: "active", modules: ["AB1234"] },
      },
    });

    const result = await runCli(
      "routine",
      "morning",
      "--config",
      path,
      "--json",
    );

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    const { error } = JSON.parse(result.stdout);
    assert.equal(error.code, "invalid-config");
    assert.match(error.message, /routine configuration/u);
  });
});

for (const modules of [
  ["AB1234", "AB1234"],
  ["AB1234", "AB1234", "CD5678"],
]) {
  for (const scope of [[], ["--modules-only"]]) {
    it(`refuses unresolved ${modules.length === 2 ? "duplicate-only" : "mixed"} selection before effects in ${scope.length === 0 ? "monitoring-cohort" : "modules-only"} scope`, async (t) => {
      const root = await mkdtemp(join(tmpdir(), "academic-os-cohort-refusal-"));
      t.after(async () => {
        if (process.env.ACADEMIC_ROUTINE_EVIDENCE_ROOT === undefined)
          await rm(root, { recursive: true });
      });
      t.diagnostic(`Cohort refusal fixture ${root}`);
      const driveMount = join(root, "drive");
      const stateRoot = join(root, "state");
      for (const module of new Set(modules)) {
        const moduleRoot = join(driveMount, "Semester", module);
        await mkdir(moduleRoot, { recursive: true });
        await writeFile(
          join(moduleRoot, "Owner.txt"),
          "Owner academic bytes\n",
        );
      }
      await mkdir(join(driveMount, "Shelf"));
      await writeFile(
        join(driveMount, "Shelf", "Owner.txt"),
        "Owner shelf bytes\n",
      );
      const repairDirectoryRefusal = join(stateRoot, "repository-repair");
      await mkdir(repairDirectoryRefusal, { recursive: true });
      await chmod(repairDirectoryRefusal, 0o755);
      const { ghPath, providerPath } = await writeWeeklyGhFixture(root);
      const codexPath = join(root, "codex.cjs");
      const codexLog = join(root, "codex-invocations.txt");
      await writeFile(codexLog, "");
      await writeFile(
        codexPath,
        `#!${process.execPath}\nrequire('node:fs').appendFileSync(${JSON.stringify(codexLog)}, 'invoked\\n');\nprocess.exitCode = 1;\n`,
      );
      await chmod(codexPath, 0o700);
      const configPath = join(root, "config.json");
      await writeFile(
        configPath,
        JSON.stringify({
          driveMount,
          stateRoot,
          activeSemester: "Y2S1",
          semesters: { Y2S1: { root: "Semester", status: "active", modules } },
          routine: { codexPath, ghPath },
          textbooks: { shelfRoot: "Shelf" },
          tasks: {
            credentials: {
              scheduledRead: join(root, "absent-read-credentials"),
              interactiveWrite: join(root, "absent-write-credentials"),
            },
          },
        }),
      );
      const before = {
        academic: await snapshot(driveMount),
        state: await snapshot(stateRoot),
        provider: await readFile(providerPath, "utf8"),
        sessions: await readFile(codexLog, "utf8"),
      };
      const result = await runCli(
        "routine",
        "morning",
        "--config",
        configPath,
        "--retain-artifacts",
        ...scope,
        "--json",
      );
      const after = {
        academic: await snapshot(driveMount),
        state: await snapshot(stateRoot),
        provider: await readFile(providerPath, "utf8"),
        sessions: await readFile(codexLog, "utf8"),
      };
      await writeFile(
        join(root, "observations.json"),
        JSON.stringify({ result, before, after }, null, 2),
      );
      assert.deepEqual(
        {
          academicChanged:
            JSON.stringify(after.academic) !== JSON.stringify(before.academic),
          stateChanged:
            JSON.stringify(after.state) !== JSON.stringify(before.state),
          providerChanged: after.provider !== before.provider,
          sessionInvocations: after.sessions,
        },
        {
          academicChanged: false,
          stateChanged: false,
          providerChanged: false,
          sessionInvocations: "",
        },
      );
      assert.equal(result.exitCode, 2, result.stdout);
      const { error } = JSON.parse(result.stdout);
      assert.equal(error.code, "invalid-config");
      assert.match(error.message, /Y2S1\/AB1234.*duplicated-module/u);
      assert.match(error.message, /selection.*unresolved/u);
    });
  }
}

async function snapshot(root: string) {
  return Promise.all(
    (await readdir(root, { recursive: true })).sort().map(async (path) => {
      const fullPath = join(root, path);
      const metadata = await lstat(fullPath);
      return {
        path,
        mode: metadata.mode & 0o777,
        contents: metadata.isFile() ? await readFile(fullPath, "base64") : null,
      };
    }),
  );
}

it("rejects invalid or unpaired model overrides before reading configuration", async () => {
  for (const flags of [
    ["--model", "gpt-6.1-sol"],
    ["--reasoning-effort", "medium"],
    ["--model", "gpt-6-luna", "--reasoning-effort", "medium"],
    ["--model", "gpt-6.1-sol", "--reasoning-effort", "invalid"],
    ["--retain-artifacts", "--retain-artifacts"],
  ]) {
    const result = await runCli(
      "routine",
      "morning",
      "--config",
      "/missing/synthetic-config",
      ...flags,
      "--json",
    );
    assert.equal(result.exitCode, 2);
    assert.equal(JSON.parse(result.stdout).error.code, "invalid-arguments");
  }
});

it("retains modules-only CLI evidence without touching a historical weekly review", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "academic-os-retained-cli-"));
  t.after(async () => {
    if (process.env.ACADEMIC_ROUTINE_EVIDENCE_ROOT === undefined)
      await rm(root, { recursive: true });
  });
  t.diagnostic(`Modules-only follow-up fixture ${root}`);
  const driveMount = join(root, "drive");
  const stateRoot = join(root, "state");
  await mkdir(driveMount);
  await mkdir(join(stateRoot, "routine/sessions/2000-01-01"), {
    recursive: true,
  });
  await mkdir(join(stateRoot, "routine/reports"), { recursive: true });
  const oldReport = join(stateRoot, "routine/reports/2000-01-01.md");
  await writeFile(oldReport, "old preserved report\n");
  const { ghPath, providerPath } = await writeWeeklyGhFixture(root);
  const historical = JSON.parse(await readFile(providerPath, "utf8"));
  historical.issues.push({
    number: 630,
    title: "Weekly maintenance review 2026-11-30",
    body: "<!-- academic-os-weekly-issue:v2 week=2026-11-30 -->\nOwner notes\n",
    state: "open",
  });
  const before = JSON.stringify(historical);
  await writeFile(providerPath, before);
  const ghCalls = join(root, "gh-invoked");
  await writeFile(
    ghPath,
    `#!/usr/bin/env node\nimport("node:fs").then((fs) => { fs.writeFileSync(${JSON.stringify(ghCalls)}, "called"); process.exit(71); });\n`,
    { mode: 0o700 },
  );
  const journalDirectory = join(stateRoot, "weekly-publication");
  await mkdir(journalDirectory);
  const journal = join(journalDirectory, "publication.jsonl");
  await writeFile(journal, "retained historical evidence\n");
  const path = await configFile({
    driveMount,
    stateRoot,
    activeSemester: "Y2S1",
    semesters: { Y2S1: { root: "Semester", status: "active", modules: [] } },
    routine: { codexPath: join(root, "unused-codex"), ghPath },
    tasks: {
      credentials: {
        scheduledRead: join(root, "unused-read"),
        interactiveWrite: join(root, "unused-write"),
      },
    },
    research: {
      root: "../excluded",
      projects: { excluded: { folder: "Excluded", status: "active" } },
    },
  });
  const invoke = () =>
    runCli(
      "routine",
      "morning",
      "--config",
      path,
      "--retain-artifacts",
      "--modules-only",
      "--model",
      "gpt-6.1-sol",
      "--reasoning-effort",
      "medium",
      "--json",
    );
  const first = await invoke();
  const second = await invoke();
  assert.equal(first.exitCode, 0, first.stdout);
  assert.equal(second.exitCode, 0, second.stdout);
  const reports = [first, second].map(({ stdout }) => JSON.parse(stdout));
  assert.notEqual(reports[0].report, reports[1].report);
  for (const report of reports) {
    assert.equal(report.run.retention, "retained");
    assert.equal(report.run.scope, "modules-only");
    assert.equal(report.run.requestedModel, "gpt-6.1-sol");
    assert.equal(report.run.requestedReasoningEffort, "medium");
    assert.equal(report.run.modelAttestation, "unverified");
    assert.equal(report.prelude[1].outcome, "skipped");
    assert.deepEqual(report.purge, { sessions: [], reports: [] });
    const metadata = JSON.parse(
      await readFile(join(report.run.artifactStateRoot, "run.json"), "utf8"),
    );
    assert.deepEqual(metadata.run, report.run);
    await readFile(report.report, "utf8");
  }
  assert.equal(await readFile(providerPath, "utf8"), before);
  await assert.rejects(readFile(ghCalls), { code: "ENOENT" });
  assert.equal(
    await readFile(journal, "utf8"),
    "retained historical evidence\n",
  );
  for (const report of reports) {
    assert.deepEqual(report.issue, {
      outcome: "not-needed",
      number: null,
      actionable: false,
    });
    assert.equal(report.outcome, "quiet");
  }
  assert.equal(await readFile(oldReport, "utf8"), "old preserved report\n");
});
