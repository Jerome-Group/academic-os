import assert from "node:assert/strict";
import { describe, it } from "node:test";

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
const definition = JSON.stringify({
  contract_version: 4,
  project: {
    key: "ureca-y2",
    folder: "URECA Y2",
    title: "Example research project",
    status: "active",
  },
  profile: "ureca",
  evidence: { identity: "owner-supplied", confirmation: "unresolved" },
});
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

  it("rejects duplicate mirrored Task identities and permits drafts without IDs", async () => {
    const input = await conformantInput();
    const task = { title: "Review a proof", status: "open" };
    const checks = (tasks: unknown[]) =>
      planResearchProjectConformance({
        ...input,
        controls: {
          ...input.controls,
          taskRegister: JSON.stringify({ list_id: "example-list", tasks }),
        },
      }).findings.filter(({ ruleId }) => ruleId === "RP-TASKS-001");

    assert.deepEqual(
      checks([task, task]).map(({ status }) => status),
      ["pass", "pass"],
    );
    for (const task_id of ["example-task", ""]) {
      assert.ok(
        checks([
          { ...task, task_id },
          { ...task, task_id },
        ]).some(
          ({ status, evidence }) =>
            status === "fail" && /Task IDs/u.test(evidence),
        ),
      );
    }
  });

  it("reports loose files independently of unknown root directories", async () => {
    const input = await conformantInput();
    const plan = planResearchProjectConformance({
      ...input,
      inventory: {
        ...input.inventory,
        entries: [
          ...input.inventory.entries,
          { path: "loose.md", kind: "file" },
          { path: "unknown directory", kind: "directory" },
        ],
      },
    });
    assert.equal(plan.outcome, "requires-decision");
    assert.deepEqual(
      plan.findings
        .filter(({ ruleId }) => ruleId === "RP-ROOT-002")
        .map(({ path, status }) => [path, status]),
      [
        ["loose.md", "fail"],
        ["unknown directory", "requires-decision"],
      ],
    );
  });

  it("reports the observed standing authorship boundary", async () => {
    const input = await conformantInput();
    const finding = (contributionAndAiUse: string) =>
      planResearchProjectConformance({
        ...input,
        controls: { ...input.controls, contributionAndAiUse },
      }).findings.find(({ ruleId }) => ruleId === "RP-INTEGRITY-001");
    assert.match(
      finding(input.controls.contributionAndAiUse ?? "")?.evidence ?? "",
      /is present/u,
    );
    const missing = finding("# Contribution and AI Use");
    assert.equal(missing?.status, "requires-decision");
    assert.match(missing?.evidence ?? "", /missing/u);
  });

  it("fails the deliverable authority boundary when a closed control fails", async () => {
    const input = await conformantInput();
    for (const [field, value] of [
      ["definition", definition.replace(/}$/, ', "tasks": []}')],
      ["taskRegister", '{"tasks": [], "deliverables": []}'],
      ["deliverableRegister", '{"deliverables": [], "tasks": []}'],
    ] as const) {
      const { findings } = planResearchProjectConformance({
        ...input,
        controls: { ...input.controls, [field]: value },
      });
      recordResearchFindingEvidence(findings, "RP-DELIVERABLES-003");
    }
  });

  it("requires evidence of the claimed deliverable event", async () => {
    const input = await conformantInput();
    const folder = "30 Deliverables/30 Paper";
    const acceptanceNote = `${folder}/Acceptance evidence.md`;
    const pdf = `${folder}/Paper.pdf`;
    const check = (
      status: string,
      authority: string,
      status_evidence?: unknown,
    ) =>
      planResearchProjectConformance({
        ...input,
        controls: {
          ...input.controls,
          deliverableRegister: JSON.stringify({
            deliverables: [
              { key: "paper", folder, status, authority, status_evidence },
            ],
          }),
        },
        inventory: {
          ...input.inventory,
          entries: [
            ...input.inventory.entries,
            { path: acceptanceNote, kind: "file" },
            { path: pdf, kind: "file" },
          ],
        },
      });
    const evidenceFinding = (plan: ReturnType<typeof check>) =>
      plan.findings.find(({ ruleId }) => ruleId === "RP-DELIVERABLES-003");
    for (const status of [
      "not-started",
      "working",
      "supervisor-review",
      "ready",
    ]) {
      assert.equal(
        evidenceFinding(check(status, "programme-rules"))?.status,
        "pass",
      );
    }
    for (const [status, kind] of [
      ["submitted", "submission"],
      ["accepted", "supervisor-acceptance"],
    ] as const) {
      for (const authority of ["programme-rules", pdf]) {
        const missing = check(status, authority);
        assert.equal(evidenceFinding(missing)?.status, "fail");
        assert.match(
          evidenceFinding(missing)?.evidence ?? "",
          new RegExp(kind, "u"),
        );
      }
      for (const invalid of [
        { kind, locator: "programme-rules" },
        { kind, locator: pdf },
        { kind, locator: "https://example.edu/Paper%2epdf?download=1" },
        { kind, locator: "https://example.edu/%ZZ" },
        { kind, locator: "https://synthetic-user@example.edu/receipt" },
        { kind, locator: `${folder}/Absent evidence.md` },
        { kind, locator: acceptanceNote, asserted_by: "Owner" },
        {
          kind: status === "submitted" ? "supervisor-acceptance" : "submission",
          locator: acceptanceNote,
        },
      ]) {
        assert.equal(
          evidenceFinding(check(status, "programme-rules", invalid))?.status,
          "fail",
        );
      }
      for (const locator of [
        acceptanceNote,
        "https://example.edu/receipt/23",
      ]) {
        const valid = check(status, "programme-rules", { kind, locator });
        assert.equal(evidenceFinding(valid)?.status, "pass");
        assert.equal(
          evidenceFinding(check(status, locator, { kind, locator }))?.status,
          "fail",
        );
        assert.equal(
          valid.findings.find(({ ruleId }) => ruleId === "RP-DELIVERABLES-002")
            ?.status,
          "manual-review",
        );
        assert.match(evidenceFinding(valid)?.evidence ?? "", /inspection/u);
      }
    }
    assert.equal(
      evidenceFinding(
        check("accepted", "programme-rules", {
          kind: "programme-acceptance",
          locator: "https://example.edu/decisions/42",
        }),
      )?.status,
      "pass",
    );
  });

  it("binds each Research-map activity to its exact meeting", async () => {
    const input = await conformantInput();
    const meetingA = "20 Supervisor Meetings/2026-09-01 Scope";
    const meetingB = "20 Supervisor Meetings/2026-09-02 Review";
    const paths = {
      learning_units: [`${meetingB}/10 Learning/01 Unit`],
      exercise_sets: [`${meetingB}/20 Exercises/01 Set`],
      session_records: [`${meetingB}/10 Learning/records/0001-session.md`],
    };
    const check = (meeting: string) =>
      planResearchProjectConformance({
        ...input,
        controls: {
          ...input.controls,
          questions:
            "# Questions\n\n## first-question — First question\n\n- Status: open\n",
          researchMap: JSON.stringify({
            threads: [
              {
                key: "first-thread",
                order: 1,
                title: "First thread",
                question: "first-question",
                status: "open",
                sources: [],
                meeting_work: [
                  {
                    meeting: `${meeting}/Meeting.md`,
                    status: "active",
                    ...paths,
                  },
                ],
                promoted: { concepts: [], research_notes: [] },
              },
            ],
          }),
        },
        inventory: {
          ...input.inventory,
          entries: [
            ...input.inventory.entries,
            { path: `${meetingA}/Meeting.md`, kind: "file" },
            { path: `${meetingB}/Meeting.md`, kind: "file" },
            { path: paths.learning_units[0] ?? "", kind: "directory" },
            { path: paths.exercise_sets[0] ?? "", kind: "directory" },
            { path: paths.session_records[0] ?? "", kind: "file" },
          ],
        },
      }).findings.find(({ ruleId }) => ruleId === "RP-RESEARCH-001");
    assert.equal(check(meetingB)?.status, "pass");
    const otherMeeting = check(meetingA);
    assert.equal(otherMeeting?.status, "fail");
    for (const field of Object.keys(paths)) {
      assert.match(
        otherMeeting?.evidence ?? "",
        new RegExp(`${field} pointer`, "u"),
      );
    }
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
      assert.equal(
        baseline.findings.find(({ ruleId }) => ruleId === "RP-AUDIT-001")
          ?.status,
        "pass",
      );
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
            { path: ".scratch/agents.md", kind: "file" },
          ],
        },
      });
      assert.equal(scratchInterior.outcome, "conformant");
      assert.equal(
        scratchInterior.findings.find(
          ({ ruleId, path }) =>
            ruleId === "RP-NAMING-003" && path === ".scratch",
        )?.status,
        "pass",
      );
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

describe("Research course collections", () => {
  it("keeps even a bound site outside the project", async () => {
    const input = await conformantInput();
    const controls = {
      ...input.controls,
      definition: JSON.stringify({
        ...JSON.parse(definition),
        imports: { ntulearn: { course_id: "_123_1" } },
      }),
    };
    for (const kind of ["directory", "file", "symlink", "other"] as const) {
      const plan = planResearchProjectConformance({
        ...input,
        controls,
        inventory: {
          ...input.inventory,
          entries: [...input.inventory.entries, { path: "NTULearn", kind }],
        },
      });
      assert.ok(
        plan.findings.some(
          (f) =>
            f.ruleId === "RP-ROOT-002" &&
            f.path === "NTULearn" &&
            f.status === (kind === "directory" ? "requires-decision" : "fail"),
        ),
      );
    }
  });
});
