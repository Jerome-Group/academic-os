import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rmdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { learningWorkspacePaths } from "../../src/contract/learning-workspace.js";
import { universalStructurePaths } from "../../src/contract/universal-structure.js";
import { thawBytes } from "../../src/controls-publication/codec.js";
import type { PlannedFile } from "../../src/controls-publication/generated/publication-contract-1.js";
import type { fixture } from "./native-policy-fixture.js";

export async function checkGeneratedContract9Audit(input: {
  f: Awaited<ReturnType<typeof fixture>>;
  driveMount: string;
  portable: string;
  moduleCode: string;
  selectedFiles: PlannedFile[];
  contextConformance: unknown;
}) {
  const {
    f,
    driveMount,
    portable,
    moduleCode,
    selectedFiles,
    contextConformance,
  } = input;
  const legacyDefinition = "00 Module Admin/10 Module Definition.yaml";
  const obsoleteForSelectedGraph = new Set<string>([
    legacyDefinition,
    "00 Module Admin/30 Task Register.yaml",
    "00 Module Admin/40 Source Map.yaml",
    "00 Module Admin/50 Textbook Register.yaml",
    "CONTEXT.md",
  ]);
  for (const [path, kind] of new Map([
    ...universalStructurePaths,
    ...learningWorkspacePaths,
  ])) {
    if (obsoleteForSelectedGraph.has(path)) continue;
    if (kind === "directory") {
      await mkdir(join(portable, path), { recursive: true });
    } else {
      await mkdir(dirname(join(portable, path)), { recursive: true });
      await writeFile(
        join(portable, path),
        "Synthetic structural fixture only.\n",
        { flag: "wx" },
      );
    }
  }
  const staleYaml = Buffer.from("archived: [\n");
  await writeFile(join(portable, legacyDefinition), staleYaml, {
    flag: "wx",
  });
  const auditState = join(f.root, "audit-state");
  await mkdir(auditState);
  const auditConfig = join(f.root, "audit-config.json");
  const activeModuleSet = {
    root: "Modules/Y1S1",
    status: "active",
    modules: [moduleCode],
  };
  await writeFile(
    auditConfig,
    JSON.stringify({
      driveMount,
      stateRoot: auditState,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: activeModuleSet,
      },
    }),
    { flag: "wx" },
  );
  const auditArgs = ["dist/src/cli.js", "audit", "--config", auditConfig];
  const configuredTarget = ["--semester", "Y1S1", "--module", moduleCode];
  const audited = f.command([...auditArgs, ...configuredTarget, "--json"]);
  assert.equal(audited.status, 2, audited.stdout + audited.stderr);
  const structural = JSON.parse(audited.stdout);
  assert.equal(structural.outcome, "partial");
  assert.equal(structural.structuralOutcome, "conformant");
  assert.equal(structural.coverage, "canonical-structure");
  assert.deepEqual(structural.contextConformance, contextConformance);
  assert.ok(
    !structural.findings.some(
      ({ path }: { path: string }) => path === legacyDefinition,
    ),
  );
  assert.deepEqual(structural.unavailable, [
    "domain-conformance",
    "history-comparison",
    "repair-planning",
  ]);
  const humanAudit = f.command([...auditArgs, ...configuredTarget]);
  assert.equal(humanAudit.status, 2, humanAudit.stdout + humanAudit.stderr);
  assert.match(
    humanAudit.stdout,
    /Outcome: partial; canonical structure: conformant/u,
  );
  const partialCohort = f.command([...auditArgs, "--json"]);
  assert.equal(
    partialCohort.status,
    2,
    partialCohort.stdout + partialCohort.stderr,
  );
  assert.equal(JSON.parse(partialCohort.stdout).outcome, "partial");
  const missingRecordsPath = "70 Learning/20 Tutorials/records";
  await rmdir(join(portable, missingRecordsPath));
  const cohort = f.command([...auditArgs, "--json"]);
  assert.equal(cohort.status, 1, cohort.stdout + cohort.stderr);
  const cohortReport = JSON.parse(cohort.stdout);
  assert.equal(cohortReport.outcome, "deviation");
  assert.equal(cohortReport.selection.unresolved.length, 0);
  const [moduleAudit] = cohortReport.modules;
  assert.equal(moduleAudit.outcome, "partial");
  assert.equal(moduleAudit.structuralOutcome, "deviation");
  assert.deepEqual(
    moduleAudit.findings
      .filter(({ status }: { status: string }) => status === "fail")
      .map(({ ruleId, path }: { ruleId: string; path: string }) => [
        ruleId,
        path,
      ]),
    [["MF-LEARNING-001", missingRecordsPath]],
  );
  const providerAudit = f.command([
    ...auditArgs,
    ...configuredTarget,
    "--inventory",
    "drive-api",
    "--json",
  ]);
  assert.equal(
    providerAudit.status,
    2,
    providerAudit.stdout + providerAudit.stderr,
  );
  assert.equal(
    JSON.parse(providerAudit.stdout).outcome,
    "unsupported-controls",
  );
  assert.deepEqual(await readdir(auditState), []);
  await mkdir(join(portable, missingRecordsPath));
  const legacyModule = "ABCD1235A";
  await mkdir(join(driveMount, activeModuleSet.root, legacyModule));
  const mixedState = join(f.root, "mixed-audit-state");
  await mkdir(mixedState);
  const mixedConfig = join(f.root, "mixed-audit-config.json");
  await writeFile(
    mixedConfig,
    JSON.stringify({
      driveMount,
      stateRoot: mixedState,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { ...activeModuleSet, modules: [moduleCode, legacyModule] },
      },
    }),
    { flag: "wx" },
  );
  const mixed = f.command([
    "dist/src/cli.js",
    "audit",
    "--config",
    mixedConfig,
    "--json",
  ]);
  assert.equal(mixed.status, 1, mixed.stdout + mixed.stderr);
  const mixedReport = JSON.parse(mixed.stdout);
  assert.equal(mixedReport.outcome, "deviation");
  assert.deepEqual(
    mixedReport.modules.map(
      ({ module, outcome }: { module: { code: string }; outcome: string }) => [
        module.code,
        outcome,
      ],
    ),
    [
      [moduleCode, "partial"],
      [legacyModule, "deviation"],
    ],
  );
  assert.equal(mixedReport.modules[0].structuralOutcome, "conformant");
  assert.deepEqual(await readFile(join(portable, legacyDefinition)), staleYaml);
  for (const file of selectedFiles)
    assert.deepEqual(
      await readFile(join(portable, file.path)),
      Buffer.from(thawBytes(file.bytes)),
    );
}
