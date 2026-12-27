import assert from "node:assert/strict";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, it } from "node:test";

import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";
import { createResearchProjectSeedPlan } from "../../src/seed/index.js";
import { learningWorkspacePaths } from "../fixtures/learning-workspace.js";
import {
  moduleControlContents,
  validModuleControls,
} from "../fixtures/module-controls.js";
import { universalPaths } from "../fixtures/universal-structure.js";
import {
  recordBehaviorEvidence,
  recordResearchBehaviorEvidence,
} from "../support/rule-evidence.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

async function writeConformantModule(
  driveMount: string,
  semester: string,
  module: string,
): Promise<string> {
  const moduleRoot = join(driveMount, "Modules", semester, module);
  await mkdir(moduleRoot, { recursive: true });
  const controls = validModuleControls();
  const forModule = (contents: string): string => {
    const selectedModule = contents.replaceAll("MH2100", module);
    return semester.endsWith("S2")
      ? selectedModule
          .replace("| Semester | 1 |", "| Semester | 2 |")
          .replace('"semester": 1', '"semester": 2')
      : selectedModule;
  };
  const controlContents = new Map(
    [...moduleControlContents(controls)].map(([path, contents]) => [
      path,
      forModule(contents),
    ]),
  );
  for (const [relativePath, kind] of [
    ...universalPaths,
    ...learningWorkspacePaths,
  ]) {
    const path = join(moduleRoot, relativePath);
    if (kind === "directory") {
      await mkdir(path, { recursive: true });
    } else {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, controlContents.get(relativePath) ?? "fixture\n");
    }
  }
  await mkdir(join(moduleRoot, "30 Assessments", "10 Quizzes"));
  return moduleRoot;
}

async function cohortFixture(): Promise<{
  configPath: string;
  driveMount: string;
}> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-cohort-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  await mkdir(stateRoot, { recursive: true });
  await writeConformantModule(driveMount, "Y2S1", "MH2100");
  await mkdir(join(driveMount, "Modules", "Y1S2", "MH1100"), {
    recursive: true,
  });
  await mkdir(join(driveMount, "Modules", "Y2S2", "MH2200"), {
    recursive: true,
  });
  const configPath = join(root, "academic-os.config.json");
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        driveMount,
        stateRoot,
        activeSemester: "Y2S1",
        semesters: {
          Y1S2: {
            root: "Modules/Y1S2",
            status: "past",
            modules: ["MH1100"],
          },
          Y2S1: {
            root: "Modules/Y2S1",
            status: "active",
            modules: ["MH2100"],
          },
          Y2S2: {
            root: "Modules/Y2S2",
            status: "future",
            modules: ["MH2200"],
          },
        },
      },
      null,
      2,
    )}\n`,
  );
  return { configPath, driveMount };
}

async function declareContractVersion(
  moduleRoot: string,
  version: number,
): Promise<void> {
  const definitionPath = join(
    moduleRoot,
    "00 Module Admin",
    "10 Module Definition.json",
  );
  await writeFile(
    definitionPath,
    (await readFile(definitionPath, "utf8")).replace(
      /"contract_version": \d+/u,
      `"contract_version": ${version}`,
    ),
  );
}

async function writeConformantResearchProject(
  driveMount: string,
  folder = "Example Project",
): Promise<string> {
  const projectRoot = join(driveMount, "Modules", "Research", folder);
  const contract = await loadResearchProjectContract();
  const plan = createResearchProjectSeedPlan({
    target: {
      key: "example-project",
      root: "Modules/Research",
      folder,
      status: "active",
      profile: "ureca",
    },
    profile: validResearchProfile(folder),
    definition: JSON.stringify({
      contract_version: 4,
      project: {
        key: "example-project",
        folder: `${folder}`,
        title: "Synthetic project",
        status: "active",
      },
      profile: "ureca",
      evidence: { identity: "owner-supplied", confirmation: "unresolved" },
    }),
    contract,
  });
  assert.deepEqual(plan.blockers, []);
  for (const operation of plan.operations) {
    const path = join(projectRoot, operation.path);
    if (operation.kind === "directory") {
      await mkdir(path, { recursive: true });
      continue;
    }
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, operation.contents ?? "");
  }
  return projectRoot;
}

async function configureResearchProjects(
  configPath: string,
  projects: Record<
    string,
    {
      folder: string;
      status: "active" | "inactive";
      profile?: "ureca";
    }
  >,
): Promise<void> {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  config.research = { root: "Modules/Research", projects };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
}

function validResearchProfile(folder: string): string {
  return `# ${folder} — Synthetic project

## Identity

| Field | Value | Evidence |
| --- | --- | --- |
| Project key | example-project | owner-supplied fixture |
| Folder | ${folder} | owner-supplied fixture |
| Title | Synthetic project | owner-supplied fixture |
| Status | active | owner-supplied fixture |
| Programme profile | ureca | owner-supplied fixture |

## Purpose and Questions

No research claim.

## Programme

Synthetic profile coverage.

## Supervision

| Field | Value | Evidence |
| --- | --- | --- |

## Deliverables

| Deliverable | Requirement | Evidence |
| --- | --- | --- |

## Source Authority

| Rank | Source | Role | Governs | Evidence |
| --- | --- | --- | --- | --- |

## Workspaces

| Workspace | Purpose | Pointer |
| --- | --- | --- |
| Research | Disposable fixture | 70 Research/ |

## Known Gaps

| Gap | Consequence | Next evidence |
| --- | --- | --- |
| Fixture content | Content accuracy is not tested | unresolved fixture |
`;
}

async function moduleMetadata(
  root: string,
  relativeRoot = "",
): Promise<Array<{ path: string; size: number; modifiedAt: string }>> {
  const directory = relativeRoot === "" ? root : join(root, relativeRoot);
  const entries = (await readdir(directory)).sort();
  const metadata: Array<{
    path: string;
    size: number;
    modifiedAt: string;
  }> = [];
  for (const entry of entries) {
    const relativePath =
      relativeRoot === "" ? entry : `${relativeRoot}/${entry}`;
    const item = await lstat(join(root, relativePath));
    metadata.push({
      path: relativePath,
      size: item.size,
      modifiedAt: item.mtime.toISOString(),
    });
    if (item.isDirectory()) {
      metadata.push(...(await moduleMetadata(root, relativePath)));
    }
  }
  return metadata;
}

it("audits only active-semester modules and reports past and future exclusions [MF-AUDIT-003]", async () => {
  const { configPath } = await cohortFixture();

  const result = await runCli("audit", "--config", configPath, "--json");

  assert.equal(result.exitCode, 0);
  const report = JSON.parse(result.stdout);
  assert.equal(report.mode, "cohort");
  assert.deepEqual(report.selection.included, [
    { semester: "Y2S1", module: "MH2100" },
  ]);
  assert.deepEqual(report.selection.excluded, [
    { semester: "Y1S2", module: "MH1100", reason: "past" },
    { semester: "Y2S2", module: "MH2200", reason: "future" },
  ]);
  assert.deepEqual(report.selection.unresolved, []);
  assert.deepEqual(
    report.modules.map(
      ({ module }: { module: { code: string } }) => module.code,
    ),
    ["MH2100"],
  );
  recordBehaviorEvidence("MF-AUDIT-003", () => {
    assert.deepEqual(report.selection.included, [
      { semester: "Y2S1", module: "MH2100" },
    ]);
  });
});

it("preserves the module-only cohort report when no research is configured", async () => {
  const { configPath } = await cohortFixture();

  const json = await runCli("audit", "--config", configPath, "--json");
  const human = await runCli("audit", "--config", configPath);
  const report = JSON.parse(json.stdout);

  assert.equal(Object.hasOwn(report, "researchSelection"), false);
  assert.equal(Object.hasOwn(report, "researchProjects"), false);
  assert.doesNotMatch(human.stdout, /Research project/u);
});

it("monitors only active research projects beside the active module cohort [RP-AUDIT-003]", async () => {
  const { configPath, driveMount } = await cohortFixture();
  await writeConformantResearchProject(driveMount);
  await configureResearchProjects(configPath, {
    "example-project": {
      folder: "Example Project",
      status: "active",
      profile: "ureca",
    },
    "past-project": {
      folder: "Past Project",
      status: "inactive",
      profile: "ureca",
    },
  });

  const json = await runCli("audit", "--config", configPath, "--json");
  const human = await runCli("audit", "--config", configPath);

  assert.equal(json.exitCode, 0, `${json.stderr}\n${json.stdout}`);
  assert.equal(human.exitCode, 0, human.stderr);
  const report = JSON.parse(json.stdout);
  assert.deepEqual(report.researchSelection, {
    included: [{ key: "example-project", folder: "Example Project" }],
    excluded: [
      { key: "past-project", folder: "Past Project", reason: "inactive" },
    ],
    unresolved: [],
  });
  assert.deepEqual(
    report.researchProjects.map(
      ({ project, outcome }: { project: { key: string }; outcome: string }) => [
        project.key,
        outcome,
      ],
    ),
    [["example-project", "conformant"]],
  );
  assert.equal(
    report.researchProjects[0].comparison.basis,
    "no-prior-observation",
  );
  assert.match(
    report.researchProjects[0].observation.path,
    /\/observations\/research-projects\/[a-f0-9]{64}\//u,
  );
  assert.match(human.stdout, /Research projects audited: 1/u);
  assert.match(
    human.stdout,
    /Research included: example-project \(Example Project\)/u,
  );
  assert.match(
    human.stdout,
    /Research excluded \[inactive\]: past-project \(Past Project\)/u,
  );
  assert.match(human.stdout, /Comparison: compatible-observation/u);
  recordResearchBehaviorEvidence("RP-AUDIT-003", () => {
    assert.deepEqual(report.researchSelection.excluded, [
      { key: "past-project", folder: "Past Project", reason: "inactive" },
    ]);
  });
});

it("isolates one research-project operational failure and preserves successful audits", async () => {
  const { configPath, driveMount } = await cohortFixture();
  await writeConformantResearchProject(driveMount);
  await configureResearchProjects(configPath, {
    "example-project": {
      folder: "Example Project",
      status: "active",
      profile: "ureca",
    },
    "missing-project": {
      folder: "Missing Project",
      status: "active",
      profile: "ureca",
    },
  });

  const result = await runCli("audit", "--config", configPath, "--json");

  assert.equal(result.exitCode, 2, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.outcome, "operational-failure");
  assert.deepEqual(
    report.researchProjects.map(
      ({ project, outcome }: { project: { key: string }; outcome: string }) => [
        project.key,
        outcome,
      ],
    ),
    [
      ["example-project", "conformant"],
      ["missing-project", "operational-failure"],
    ],
  );
  assert.deepEqual(report.researchSelection.unresolved, [
    {
      key: "missing-project",
      folder: "Missing Project",
      reason: "missing-target",
    },
  ]);
  assert.equal(report.modules[0].outcome, "conformant");
});

it("lifts a research decision into the aggregate cohort outcome", async () => {
  const { configPath, driveMount } = await cohortFixture();
  const projectRoot = await writeConformantResearchProject(driveMount);
  await mkdir(join(projectRoot, "Unclassified Area"));
  await configureResearchProjects(configPath, {
    "example-project": {
      folder: "Example Project",
      status: "active",
      profile: "ureca",
    },
  });

  const result = await runCli("audit", "--config", configPath, "--json");

  assert.equal(result.exitCode, 3, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.outcome, "requires-decision");
  assert.equal(report.modules[0].outcome, "conformant");
  assert.equal(report.researchProjects[0].outcome, "requires-decision");
});

it("rejects incompatible records and leaves them untouched [MF-TRANSITION-001]", async () => {
  const { configPath, driveMount } = await cohortFixture();
  const moduleRoot = join(driveMount, "Modules", "Y2S1", "MH2100");
  await declareContractVersion(moduleRoot, 3);
  const before = await moduleMetadata(moduleRoot);

  const result = await runCli("audit", "--config", configPath, "--json");

  const module = JSON.parse(result.stdout).modules[0];
  assert.match(
    module.findings.find(
      ({ ruleId }: { ruleId: string }) => ruleId === "MF-DEFINITION-001",
    )?.evidence ?? "",
    /contract_version 3 requires upgrade to requested version 10/u,
  );
  recordBehaviorEvidence("MF-TRANSITION-001", () => {
    assert.equal(module.outcome, "deviation");
    assert.equal(module.observation.contractVersion, 3);
  });
  assert.deepEqual(await moduleMetadata(moduleRoot), before);
});

it("reports a missing active module as unresolved", async () => {
  const { configPath, driveMount } = await cohortFixture();
  await rm(join(driveMount, "Modules", "Y2S1", "MH2100"), {
    recursive: true,
  });

  const result = await runCli("audit", "--config", configPath, "--json");

  assert.equal(result.exitCode, 2);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.selection.unresolved, [
    { semester: "Y2S1", module: "MH2100", reason: "missing-target" },
  ]);
  assert.deepEqual(report.modules, [
    {
      module: { code: "MH2100", semester: "Y2S1" },
      outcome: "operational-failure",
      error: {
        code: "missing-target",
        message: "Module MH2100 is not a direct child of Y2S1.",
      },
    },
  ]);
});

it("leaves a module mapped to multiple semesters unresolved", async () => {
  const { configPath } = await cohortFixture();
  const config = JSON.parse(await readFile(configPath, "utf8"));
  config.semesters.Y1S2.modules.push("MH2100");
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const result = await runCli("audit", "--config", configPath, "--json");

  assert.equal(result.exitCode, 2);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.selection.included, []);
  assert.deepEqual(report.selection.unresolved, [
    { semester: "Y1S2", module: "MH2100", reason: "duplicated-module" },
    { semester: "Y2S1", module: "MH2100", reason: "duplicated-module" },
  ]);
  assert.deepEqual(report.modules, []);
});

it("preserves successful module results when another module fails operationally", async () => {
  const { configPath, driveMount } = await cohortFixture();
  await writeConformantModule(driveMount, "Y2S1", "MH2101");
  const config = JSON.parse(await readFile(configPath, "utf8"));
  config.semesters.Y2S1.modules.push("MH2101");
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  await rm(join(driveMount, "Modules", "Y2S1", "MH2100"), {
    recursive: true,
  });

  const result = await runCli("audit", "--config", configPath, "--json");

  assert.equal(result.exitCode, 2);
  const report = JSON.parse(result.stdout);
  assert.equal(report.outcome, "operational-failure");
  assert.deepEqual(
    report.modules.map(
      ({ module, outcome }: { module: { code: string }; outcome: string }) => [
        module.code,
        outcome,
      ],
    ),
    [
      ["MH2100", "operational-failure"],
      ["MH2101", "conformant"],
    ],
  );
});

it("reports an empty active cohort explicitly", async () => {
  const { configPath } = await cohortFixture();
  const config = JSON.parse(await readFile(configPath, "utf8"));
  config.semesters.Y2S1.modules = [];
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const json = await runCli("audit", "--config", configPath, "--json");
  const human = await runCli("audit", "--config", configPath);

  assert.equal(json.exitCode, 0);
  assert.deepEqual(JSON.parse(json.stdout).modules, []);
  assert.match(human.stdout, /Included: none/u);
  assert.match(human.stdout, /Modules audited: 0/u);
});

it("audits past and future modules only through an explicit target", async () => {
  const { configPath, driveMount } = await cohortFixture();
  await writeConformantModule(driveMount, "Y1S2", "MH1100");
  await writeConformantModule(driveMount, "Y2S2", "MH2200");

  const past = await runCli(
    "audit",
    "--config",
    configPath,
    "--semester",
    "Y1S2",
    "--module",
    "MH1100",
    "--json",
  );
  const future = await runCli(
    "audit",
    "--config",
    configPath,
    "--semester",
    "Y2S2",
    "--module",
    "MH2200",
    "--json",
  );

  assert.equal(past.exitCode, 0);
  assert.equal(future.exitCode, 0);
  assert.equal(JSON.parse(past.stdout).mode, "target");
  assert.deepEqual(JSON.parse(past.stdout).module, {
    code: "MH1100",
    semester: "Y1S2",
  });
  assert.deepEqual(JSON.parse(future.stdout).module, {
    code: "MH2200",
    semester: "Y2S2",
  });
});

it("preserves each module's findings in mixed-result human and JSON reports", async () => {
  const { configPath, driveMount } = await cohortFixture();
  await writeConformantModule(driveMount, "Y2S1", "MH2101");
  const config = JSON.parse(await readFile(configPath, "utf8"));
  config.semesters.Y2S1.modules.push("MH2101");
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  await rm(
    join(
      driveMount,
      "Modules",
      "Y2S1",
      "MH2100",
      "30 Assessments",
      "40 Finals",
    ),
    { recursive: true },
  );

  const json = await runCli("audit", "--config", configPath, "--json");
  const human = await runCli("audit", "--config", configPath);

  assert.equal(json.exitCode, 1);
  assert.equal(human.exitCode, 1);
  const report = JSON.parse(json.stdout);
  assert.equal(report.outcome, "deviation");
  assert.deepEqual(
    report.modules.map(
      ({ module, outcome }: { module: { code: string }; outcome: string }) => [
        module.code,
        outcome,
      ],
    ),
    [
      ["MH2100", "deviation"],
      ["MH2101", "conformant"],
    ],
  );
  const [, first, second] = human.stdout.split(/\n(?=Audit [^\n]*\))/u);
  assert.match(first ?? "", /^Audit MH2100 \(Y2S1\)$/mu);
  assert.match(
    first ?? "",
    /^\[fail\] MF-UNIVERSAL-001 30 Assessments\/40 Finals$/mu,
  );
  assert.match(second ?? "", /^Audit MH2101 \(Y2S1\)$/mu);
  assert.match(
    second ?? "",
    /^\[pass\] MF-UNIVERSAL-001 30 Assessments\/40 Finals$/mu,
  );
});

it("audits Drive Research meeting metadata using the corresponding mounted note", async () => {
  const { configPath, driveMount } = await cohortFixture();
  await configureResearchProjects(configPath, {
    "example-project": {
      folder: "Example Project",
      status: "active",
      profile: "ureca",
    },
  });
  const config = JSON.parse(await readFile(configPath, "utf8"));
  config.driveApi = {
    moduleFolderIds: {},
    researchProjectFolderIds: { "example-project": "drive-research" },
  };
  await writeFile(configPath, JSON.stringify(config));
  const project = await writeConformantResearchProject(driveMount);
  const meeting = "2026-08-31 Synthetic discussion";
  const notePath = `20 Supervisor Meetings/${meeting}/Meeting.md`;
  await mkdir(dirname(join(project, notePath)), { recursive: true });
  await writeFile(
    join(project, notePath),
    "# Intentionally missing front matter\n",
  );
  const unrelated = join(
    project,
    "90 Resources/00 Unclassified/placeholder.txt",
  );
  await writeFile(unrelated, "synthetic placeholder");

  const preload = new URL(
    "../support/fake-audit-drive-preload.js",
    import.meta.url,
  );
  const folder = "application/vnd.google-apps.folder";
  const audit = (placeholder: string) =>
    runCliWithEnvironment(
      {
        NODE_OPTIONS: `--import=${preload.href}`,
        ACADEMIC_OS_FAKE_AUDIT_PLACEHOLDER: placeholder,
        ACADEMIC_OS_FAKE_AUDIT_DRIVE_FOLDERS: JSON.stringify({
          "drive-research": [
            {
              id: "meetings",
              name: "20 Supervisor Meetings",
              mimeType: folder,
            },
          ],
          meetings: [{ id: "meeting", name: meeting, mimeType: folder }],
          meeting: [
            { id: "note", name: "Meeting.md", mimeType: "text/markdown" },
          ],
        }),
      },
      "audit",
      "--config",
      configPath,
      "--research-project",
      "example-project",
      "--inventory",
      "drive-api",
      "--json",
    );
  if (process.platform === "darwin") {
    const parent = join(project, "70 Research");
    await rm(join(parent, "CLAIMS.md"));
    await rm(join(parent, "QUESTIONS.md"));
    const blocked = await audit(parent);
    assert.equal(blocked.exitCode, 2, blocked.stdout + blocked.stderr);
    assert.equal(
      JSON.parse(blocked.stdout).error.code,
      "unresolved-placeholder",
    );
    assert.deepEqual(await readdir(config.stateRoot), []);
  }
  const result = await audit(unrelated);
  assert.equal(result.exitCode, 1, result.stdout + result.stderr);
  assert.notEqual(result.stdout, "", result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.inventoryProvenance.target, "drive-research");
  const finding = report.findings.find(
    ({ ruleId }: { ruleId: string }) => ruleId === "RP-MEETINGS-001",
  );
  assert.ok(
    finding.evidence.includes(
      `Meeting note ${notePath} requires YAML front matter.`,
    ),
  );
  assert.doesNotMatch(finding.evidence, /No readable meeting note/u);
});
