import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse } from "yaml";

import type { ResolvedResearchProject } from "../../src/config/index.js";
import {
  planResearchProjectConformance,
  type ResearchProjectControls,
  type ResearchProjectInventory,
  researchProjectControlPaths,
} from "../../src/conformance/index.js";
import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";
import { createResearchProjectSeedPlan } from "../../src/seed/index.js";
import {
  recordResearchBehaviorEvidence,
  recordResearchFindingEvidence,
} from "../support/rule-evidence.js";

const target: ResolvedResearchProject = {
  key: "ureca-y2",
  root: "Modules/Research",
  folder: "URECA Y2",
  status: "active",
  profile: "ureca",
};
const definition = `contract_version: 3
project:
  key: ureca-y2
  folder: URECA Y2
  title: Example research project
  status: active
profile: ureca
evidence:
  identity: owner-supplied
  confirmation: unresolved
`;
const profile = `# URECA Y2 — Example research project

## Identity

| Field | Value | Evidence |
| --- | --- | --- |
| Project key | ureca-y2 | owner-supplied |
| Folder | URECA Y2 | owner-supplied |
| Title | Example research project | owner-supplied |
| Status | active | owner-supplied |
| Programme profile | ureca | official-source |

## Purpose and Questions

Unknown until project evidence is supplied.

## Programme

Unknown until programme evidence is supplied.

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
| Research | Owner research | \`70 Research/\` |

## Known Gaps

| Gap | Consequence | Next evidence |
| --- | --- | --- |
| Project brief | Scope remains unresolved | official-source |
`;

describe("planResearchProjectConformance", () => {
  it("accepts the complete projected URECA seed through every applicable rule", async () => {
    const input = await conformantInput();
    const result = planResearchProjectConformance(input);

    assert.equal(result.outcome, "conformant");
    assert.deepEqual(result.proposedOperations, []);
    assert.doesNotMatch(
      input.controls.agents ?? "",
      /(?:CLAUDE|CONTEXT)\.md|docs\/adr/iu,
    );
    for (const path of [
      "AGENTS.override.md",
      "Agents.OVERRIDE.md",
      "CLAUDE.md",
      "CONTEXT.md",
      "docs/adr",
    ]) {
      assert.ok(
        !input.inventory.entries.some((entry) => entry.path === path),
        path,
      );
      const { findings, proposedOperations } = planResearchProjectConformance({
        ...input,
        inventory: {
          ...input.inventory,
          entries: [
            ...input.inventory.entries,
            { path, kind: path.includes("/") ? "directory" : "file" },
          ],
        },
      });
      assert.ok(
        findings.some(
          (item) =>
            item.path === path &&
            item.ruleId === "RP-AGENTS-002" &&
            item.status === "fail",
        ),
        path,
      );
      assert.deepEqual(proposedOperations, []);
      recordResearchFindingEvidence(findings, "RP-AGENTS-002");
    }
    assert.deepEqual(
      [...new Set(result.findings.map(({ ruleId }) => ruleId))].sort(),
      [...input.contract.ruleIds].sort(),
    );
  });

  it("records deterministic structural rules only from alternate behaviour", async () => {
    const input = await conformantInput();
    const withEntries = (entries: ResearchProjectInventory["entries"]) =>
      planResearchProjectConformance({
        ...input,
        inventory: { ...input.inventory, entries },
      }).findings;
    const withoutPath = (path: string) =>
      input.inventory.entries.filter((entry) => entry.path !== path);

    recordResearchFindingEvidence(
      planResearchProjectConformance({
        ...input,
        inventory: { ...input.inventory, projectKey: "other-project" },
      }).findings,
      "RP-ROOT-001",
    );
    recordResearchFindingEvidence(
      withEntries(withoutPath("AGENTS.md")),
      "RP-UNIVERSAL-001",
    );
    recordResearchFindingEvidence(
      withEntries(withoutPath("30 Deliverables/10 Abstract")),
      "RP-PROFILE-STRUCTURE-001",
    );
    recordResearchFindingEvidence(
      withEntries([
        ...input.inventory.entries,
        { path: "loose.md", kind: "file" },
      ]),
      "RP-ROOT-002",
    );
    recordResearchFindingEvidence(
      withEntries([
        ...input.inventory.entries,
        { path: ".mount-state", kind: "file" },
      ]),
      "RP-ROOT-003",
    );
    recordResearchFindingEvidence(
      planResearchProjectConformance({
        ...input,
        controls: {
          ...input.controls,
          agents: "# Broken router\n",
          sharedControls: {
            ...input.controls.sharedControls,
            "AGENTS.md": "# Broken router\n",
          },
        },
      }).findings,
      "RP-AGENTS-001",
      "RP-AGENTS-004",
    );
    recordResearchFindingEvidence(
      withEntries([
        ...input.inventory.entries,
        { path: "00 Project Admin/extra.md", kind: "file" },
      ]),
      "RP-ADMIN-001",
    );
    recordResearchFindingEvidence(
      withEntries([
        ...input.inventory.entries,
        { path: "docs/extra.md", kind: "file" },
      ]),
      "RP-DOCS-001",
    );
    recordResearchFindingEvidence(
      withEntries([
        ...input.inventory.entries,
        { path: "agents.md", kind: "file" },
      ]),
      "RP-NAMING-001",
    );
    recordResearchFindingEvidence(
      withEntries([
        ...input.inventory.entries,
        { path: "build", kind: "directory" },
      ]),
      "RP-LATEX-001",
    );

    const baseline = planResearchProjectConformance(input);
    recordResearchBehaviorEvidence("RP-AUDIT-001", () => {
      assert.ok(
        baseline.findings.every(
          ({ enforcement, evidence, applicability }) =>
            (enforcement === "deterministic" || enforcement === "judgment") &&
            evidence.length > 0 &&
            applicability.length > 0,
        ),
      );
    });
    recordResearchBehaviorEvidence("RP-AUDIT-002", () => {
      const candidateMathematics = planResearchProjectConformance({
        ...input,
        inventory: {
          ...input.inventory,
          entries: [
            ...input.inventory.entries,
            {
              path: "70 Research/10 Concepts/candidate.tex",
              kind: "file",
            },
          ],
        },
      });
      assert.equal(candidateMathematics.outcome, "conformant");
    });
    recordResearchBehaviorEvidence("RP-NAMING-003", () => {
      const scratchInterior = planResearchProjectConformance({
        ...input,
        inventory: {
          ...input.inventory,
          entries: [
            ...input.inventory.entries,
            { path: ".scratch/FREE FORM Draft.tex", kind: "file" },
          ],
        },
      });
      assert.equal(
        scratchInterior.findings.find(
          ({ ruleId }) => ruleId === "RP-NAMING-001",
        )?.status,
        "pass",
      );
    });
  });
});

async function conformantInput(): Promise<{
  contract: Awaited<ReturnType<typeof loadResearchProjectContract>>;
  target: ResolvedResearchProject;
  inventory: ResearchProjectInventory;
  controls: ResearchProjectControls;
}> {
  const contract = await loadResearchProjectContract();
  const seed = createResearchProjectSeedPlan({
    target,
    definition,
    profile,
    contract,
  });
  const files = new Map(
    seed.operations.map(({ path, contents }) => [path, contents]),
  );
  const controls = {
    ...Object.fromEntries(
      Object.entries(researchProjectControlPaths).map(([name, path]) => [
        name,
        files.get(path),
      ]),
    ),
    sharedControls: Object.fromEntries(
      Object.entries(contract.seedFiles)
        .filter(([path]) =>
          [
            "AGENTS.md",
            "docs/00 Structure and Naming.md",
            "docs/10 Sources and Provenance.md",
            "docs/20 Research Procedure.md",
            "docs/30 Deliverables Procedure.md",
            "60 Templates/deliverable-check.md",
            "60 Templates/meeting-note.md",
            "60 Templates/promotion-record.md",
            "60 Templates/session-record.md",
          ].includes(path),
        )
        .map(([path, body]) => [
          path,
          files.get(path) ?? body.replaceAll("{{PROJECT_NAME}}", target.folder),
        ]),
    ),
  } as ResearchProjectControls;
  const inventory: ResearchProjectInventory = {
    projectKey: target.key,
    entries: seed.operations.map(({ path, kind, contents }) => ({
      path,
      kind,
      ...(kind === "file" ? { size: (contents ?? "").length } : {}),
    })),
  };
  return { contract, target, inventory, controls };
}

describe("Research-project importer ownership", () => {
  for (const profile of ["generic", "ureca"] as const) {
    it(`admits an optional ordinary mirror for a valid ${profile} v4 project`, async () => {
      const input = await conformantInput();
      const controls = {
        ...input.controls,
        definition: JSON.stringify(
          parse(
            `${definition.replace("contract_version: 3", "contract_version: 4").replace("profile: ureca", `profile: ${profile}`)}imports:\n  ntulearn:\n    course_id: _123_1\n`,
          ),
        ),
      };
      const configuredTarget = { ...target };
      if (profile === "generic") delete configuredTarget.profile;
      for (const extra of [
        [],
        [
          { path: "NTULearn", kind: "directory" as const },
          { path: "NTULearn/Imported.pdf", kind: "file" as const },
        ],
      ]) {
        const result = planResearchProjectConformance({
          ...input,
          target: configuredTarget,
          controls,
          inventory: {
            ...input.inventory,
            entries: [...input.inventory.entries, ...extra],
          },
        });
        assert.equal(
          result.findings.find(({ ruleId }) => ruleId === "RP-IMPORTS-001")
            ?.status,
          "pass",
        );
        assert.equal(
          result.findings.find(
            ({ ruleId, path }) =>
              ruleId === "RP-ROOT-002" && path === "NTULearn",
          )?.status,
          undefined,
        );
      }
    });
  }

  for (const kind of ["file", "symlink", "other"] as const) {
    it(`rejects a declared mirror replaced by ${kind}`, async () => {
      const input = await conformantInput();
      const result = planResearchProjectConformance({
        ...input,
        controls: {
          ...input.controls,
          definition: JSON.stringify(
            parse(
              `${definition.replace("contract_version: 3", "contract_version: 4")}imports:\n  ntulearn:\n    course_id: _123_1\n`,
            ),
          ),
        },
        inventory: {
          ...input.inventory,
          entries: [...input.inventory.entries, { path: "NTULearn", kind }],
        },
      });
      assert.equal(result.outcome, "deviation");
      recordResearchFindingEvidence(result.findings, "RP-IMPORTS-001");
    });
  }

  for (const source of [
    definition,
    definition.replace("contract_version: 3", "contract_version: 4"),
    `${definition.replace("contract_version: 3", "contract_version: 4")}imports:\n  ntulearn:\n    course_id: invalid\n`,
    `${definition.replace("contract_version: 3", "contract_version: 4").replace("folder: URECA Y2", "folder: Other")}imports:\n  ntulearn:\n    course_id: _123_1\n`,
  ]) {
    it(`rejects an unowned mirror for ${JSON.stringify(source)}`, async () => {
      const input = await conformantInput();
      const result = planResearchProjectConformance({
        ...input,
        controls: {
          ...input.controls,
          definition: source.includes("contract_version: 4")
            ? JSON.stringify(parse(source))
            : source,
        },
        inventory: {
          ...input.inventory,
          entries: [
            ...input.inventory.entries,
            { path: "NTULearn", kind: "directory" },
          ],
        },
      });
      assert.equal(
        result.findings.find(({ ruleId }) => ruleId === "RP-IMPORTS-001")
          ?.status,
        "fail",
      );
    });
  }
});

it("does not admit a v4 binding stored under selected legacy authority", async () => {
  const input = await conformantInput();
  const definition = JSON.stringify({
    ...parse(input.controls.definition ?? ""),
    contract_version: 4,
    imports: { ntulearn: { course_id: "_123_1" } },
  });
  const result = planResearchProjectConformance({
    ...input,
    controls: { ...input.controls, recordFormat: "legacy-yaml", definition },
    inventory: {
      ...input.inventory,
      entries: [
        ...input.inventory.entries,
        { path: "NTULearn", kind: "directory" },
      ],
    },
  });
  assert.equal(
    result.findings.find(({ ruleId }) => ruleId === "RP-DEFINITION-001")
      ?.status,
    "fail",
  );
  assert.equal(
    result.findings.find(({ ruleId }) => ruleId === "RP-IMPORTS-001")?.status,
    "fail",
  );
});
