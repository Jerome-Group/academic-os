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
  await writeFile(
    auditConfig,
    JSON.stringify({
      driveMount,
      stateRoot: auditState,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: {
          root: "Modules/Y1S1",
          status: "active",
          modules: [moduleCode],
        },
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
  const missingRecordsPath = "70 Learning/20 Tutorials/records";
  await rmdir(join(portable, missingRecordsPath));
  const cohort = f.command([...auditArgs, "--json"]);
  assert.equal(cohort.status, 2, cohort.stdout + cohort.stderr);
  const cohortReport = JSON.parse(cohort.stdout);
  assert.equal(cohortReport.outcome, "partial");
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
  assert.deepEqual(await readFile(join(portable, legacyDefinition)), staleYaml);
  for (const file of selectedFiles)
    assert.deepEqual(
      await readFile(join(portable, file.path)),
      Buffer.from(thawBytes(file.bytes)),
    );
}
