import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { auditModuleControls } from "../../src/conformance/index.js";
import { validateAgents } from "../../src/conformance/validate-agents.js";
import { validModuleControls } from "../fixtures/module-controls.js";
import { recordFindingEvidence } from "../support/rule-evidence.js";
import { testModuleContract } from "../fixtures/module-contract.js";

describe("auditModuleControls", () => {
  it("recognizes the historical router and requires the new Module identity and verification section", () => {
    const { agents } = validModuleControls();
    assert.ok(agents);
    const legacy = agents
      .replace("# MH2100", "# What this folder is")
      .replace(
        /## Verify the result\n[\s\S]*?(?=## Updating these instructions)/u,
        "",
      );
    assert.equal(validateAgents(legacy, "MH2100").status, "pass");
    assert.equal(validateAgents(agents, "MH2100").status, "pass");
    assert.equal(validateAgents(agents, "MH2101").status, "fail");
    assert.equal(
      validateAgents(agents.replace("## Verify the result", ""), "MH2100")
        .status,
      "fail",
    );
  });

  it("accepts valid controls [MF-AGENTS-001] [MF-AGENTS-002] [MF-AGENTS-004] [MF-CONTEXT-001] [MF-CURATION-001] [MF-DEFINITION-001] [MF-DEFINITION-002] [MF-PROFILE-001] [MF-PROFILE-003]", () => {
    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls: validModuleControls(),
      },
      testModuleContract,
    );

    assert.equal(result.outcome, "conformant");
    assert.ok(result.findings.every(({ status }) => status === "pass"));
    assert.deepEqual(
      new Set(result.findings.map(({ ruleId }) => ruleId)),
      new Set([
        "MF-DEFINITION-001",
        "MF-DEFINITION-002",
        "MF-PROFILE-001",
        "MF-PROFILE-002",
        "MF-PROFILE-003",
        "MF-CURATION-001",
        "MF-TASKS-001",
        "MF-AGENTS-001",
        "MF-AGENTS-002",
        "MF-AGENTS-004",
        "MF-CONTEXT-001",
        "MF-LEARNING-002",
        "MF-TEXTBOOK-003",
      ]),
    );
    recordFindingEvidence(
      result.findings,
      "MF-AGENTS-001",
      "MF-AGENTS-002",
      "MF-AGENTS-004",
      "MF-CONTEXT-001",
      "MF-CURATION-001",
      "MF-DEFINITION-001",
      "MF-DEFINITION-002",
      "MF-PROFILE-001",
      "MF-PROFILE-002",
      "MF-PROFILE-003",
    );
  });

  it("reports a module that edited its teaching preferences [MF-AGENTS-004]", () => {
    const controls = validModuleControls();
    controls.teachingPreferences = `${controls.teachingPreferences ?? ""}\nSessions run to a timetable.\n`;

    const result = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );

    assert.deepEqual(
      result.findings
        .filter(({ status }) => status !== "pass")
        .map(({ ruleId, status, path }) => ({ ruleId, status, path })),
      [
        {
          ruleId: "MF-AGENTS-004",
          status: "fail",
          path: "70 Learning/templates/preferences.md",
        },
      ],
    );
  });

  it("reports every missing control with deterministic evidence", () => {
    const first = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls: {},
      },
      testModuleContract,
    );
    const second = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls: {},
      },
      testModuleContract,
    );

    assert.equal(first.outcome, "deviation");
    assert.deepEqual(first, second);
    assert.deepEqual(
      first.findings.map(({ path }) => path),
      [
        "00 Module Admin/10 Module Definition.yaml",
        "00 Module Admin/00 Module Profile.md",
        "00 Module Admin/20 Curation Register.jsonl",
        "00 Module Admin/30 Task Register.yaml",
        "00 Module Admin/40 Source Map.yaml",
        "00 Module Admin/50 Textbook Register.yaml",
        "AGENTS.md",
        "CLAUDE.md",
        "CONTEXT.md",
        "AGENTS.md",
        "docs/00 Structure and Naming.md",
        "docs/10 Curation Procedure.md",
        "docs/20 Teaching Procedure.md",
        "docs/30 Textbook Procedure.md",
        "docs/40 Cheatsheet Procedure.md",
        "70 Learning/templates/preferences.md",
      ],
    );
    assert.ok(
      first.findings.every(({ evidence }) =>
        evidence.includes("No readable control"),
      ),
    );
  });

  it("rejects malformed controls and malformed curation events", () => {
    const controls = validModuleControls();
    controls.definition = "schema_version: [\n";
    controls.profile = "# MH2100\n\n## Scope\n";
    controls.curationRegister =
      '{"schema_version":1,"decision":"curated"}\nnot-json\n';
    controls.agents = "# What this folder is\n";
    controls.claude = "Read AGENTS.md\n";
    controls.context = "# Bananas\n\nPurpose.\n\n## Language\n";

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.equal(result.outcome, "deviation");
    assert.ok(result.findings.every(({ evidence }) => evidence !== ""));
    assert.match(
      result.findings.find(({ ruleId }) => ruleId === "MF-CURATION-001")
        ?.evidence ?? "",
      /Line 1 requires non-empty source_id.*Line 2 is not JSON\.$/u,
    );
    assert.equal(
      result.findings.find(({ ruleId }) => ruleId === "MF-PROFILE-001")?.status,
      "fail",
    );
    assert.equal(
      result.findings.find(({ ruleId }) => ruleId === "MF-CONTEXT-001")?.status,
      "fail",
    );
  });

  it("requires both domain-documentation pointers in AGENTS.md", () => {
    const controls = validModuleControls();
    controls.agents = (controls.agents ?? "").replace(
      "`docs/adr/`",
      "docs/adr/",
    );

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    const finding = result.findings.find(
      ({ ruleId }) => ruleId === "MF-AGENTS-001",
    );
    assert.equal(finding?.status, "fail");
    assert.match(finding?.evidence ?? "", /no `docs\/adr\/` pointer/u);
  });

  it("requires all eight routes in AGENTS.md", () => {
    const controls = validModuleControls();
    controls.agents = (controls.agents ?? "").replace(
      "- **Textbooks**",
      "- Textbooks",
    );

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    const finding = result.findings.find(
      ({ ruleId }) => ruleId === "MF-AGENTS-001",
    );
    assert.equal(finding?.status, "fail");
    assert.match(finding?.evidence ?? "", /Textbooks has no route bullet/u);
  });

  it("rejects repository workflow reaching AGENTS.md without flagging ordinary words", () => {
    const controls = validModuleControls();
    const clean = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );
    controls.agents = `${controls.agents ?? ""}\nDigits are legitimate; open a gitlab issue.\n`;
    const dirty = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );

    assert.equal(
      clean.findings.find(({ ruleId }) => ruleId === "MF-AGENTS-001")?.status,
      "pass",
    );
    const finding = dirty.findings.find(
      ({ ruleId }) => ruleId === "MF-AGENTS-001",
    );
    assert.equal(finding?.status, "fail");
    assert.match(
      finding?.evidence ?? "",
      /prohibited repository-workflow term "git"/u,
    );
  });

  it("flags a pinned copy that drifts from its seed-source template [MF-AGENTS-004]", () => {
    const controls = validModuleControls();
    controls.agents = (controls.agents ?? "").replace(
      "## Safety",
      "## Safety\n\nMH2100 keeps its own rule here.",
    );
    delete controls.curationProcedure;

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    const pinned = result.findings.filter(
      ({ ruleId }) => ruleId === "MF-AGENTS-004",
    );
    assert.equal(result.outcome, "deviation");
    assert.deepEqual(
      pinned.filter(({ status }) => status === "fail").map(({ path }) => path),
      ["AGENTS.md", "docs/10 Curation Procedure.md"],
    );
    assert.match(
      pinned.find(({ path }) => path === "AGENTS.md")?.evidence ?? "",
      /differs from seed-templates\/AGENTS\.template\.md at line \d+/u,
    );
    recordFindingEvidence(result.findings, "MF-AGENTS-004");
  });

  it("flags a pinned copy interpolated for the wrong module [MF-AGENTS-004]", () => {
    const result = auditModuleControls(
      {
        moduleCode: "MH2101",
        semester: "Y2S1",
        controls: validModuleControls(),
      },
      testModuleContract,
    );

    assert.equal(
      result.findings.find(
        ({ ruleId, path }) =>
          ruleId === "MF-AGENTS-004" && path === "AGENTS.md",
      )?.status,
      "fail",
    );
    recordFindingEvidence(result.findings, "MF-AGENTS-004");
  });

  it("rejects short Profile rows and malformed optional destinations", () => {
    const controls = validModuleControls();
    controls.profile = (controls.profile ?? "").replace(
      "| --- | --- | --- |\n| Academic year | 2026-2027 | Definition |",
      "| --- |\n| Academic year |",
    );
    controls.curationRegister = `${JSON.stringify({
      schema_version: 1,
      source_id: "ntulearn:content-123",
      integration: "ntulearn",
      role: "primary",
      source_path: "Week 01/Slides.pdf",
      decision: "source-only",
      destination: 42,
      evidence: "course menu",
      timestamp: "2026-08-11T12:00:00+08:00",
    })}\n`;

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.equal(result.outcome, "deviation");
    assert.match(
      result.findings.find(({ ruleId }) => ruleId === "MF-PROFILE-001")
        ?.evidence ?? "",
      /full-width separator/u,
    );
    assert.match(
      result.findings.find(({ ruleId }) => ruleId === "MF-CURATION-001")
        ?.evidence ?? "",
      /destination is allowed only for curated decisions/u,
    );
  });

  it("requires a human decision for contradictory controls", () => {
    const controls = validModuleControls();
    controls.profile =
      controls.profile?.replace(
        "# MH2100 — Calculus III",
        "# MH2100 — A Different Title",
      ) ?? "";
    controls.definition =
      controls.definition?.replace(
        "quizzes: {enabled: true, evidence: [assessment-profile]}",
        "quizzes: {enabled: unknown}",
      ) ?? "";

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.equal(result.outcome, "requires-decision");
    assert.deepEqual(
      result.findings
        .filter(({ status }) => status === "requires-decision")
        .map(({ ruleId }) => ruleId),
      ["MF-DEFINITION-002", "MF-PROFILE-003"],
    );
  });

  it("requires a human decision when Profile facts lack evidence [MF-PROFILE-002]", () => {
    const controls = validModuleControls();
    controls.profile =
      controls.profile?.replace(
        "| Semester | 1 | Definition |",
        "| Semester | 1 |  |",
      ) ?? "";

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.deepEqual(
      result.findings
        .filter(({ status }) => status === "requires-decision")
        .map(({ ruleId }) => ruleId),
      ["MF-PROFILE-002"],
    );
  });

  it("requires explicit unknown instead of ambiguous Profile placeholders", () => {
    const controls = validModuleControls();
    controls.profile = controls.profile?.replace("| Week 7 |", "| TBD |") ?? "";

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.match(
      result.findings.find(({ ruleId }) => ruleId === "MF-PROFILE-002")
        ?.evidence ?? "",
      /write unknown explicitly/u,
    );
  });

  it("accepts unique Profile extensions while retaining the ordered anchors", () => {
    const controls = validModuleControls();
    controls.profile = (controls.profile ?? "")
      .replace(
        "## Scope",
        "## Requisites\nConfirmed prerequisite facts.\n\n## Scope",
      )
      .replace(
        "## Assessment Structure",
        "## Reading Material\nConfirmed reading facts.\n\n## Assessment Structure",
      );

    const result = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );

    assert.equal(result.outcome, "conformant");

    controls.profile = `${controls.profile ?? ""}\n## Requisites\nDuplicate.\n`;
    const duplicate = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );
    assert.equal(
      duplicate.findings.find(({ ruleId }) => ruleId === "MF-PROFILE-001")
        ?.status,
      "fail",
    );
  });

  it("isolates canonical Profile tables from nested topic tables", () => {
    const controls = validModuleControls();
    controls.profile = (controls.profile ?? "").replace(
      "\n## Scope",
      "\n### Offering note\n| Detail | Value |\n| --- | --- |\n| Unchecked | TBD |\n\n## Scope",
    );

    const result = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );

    assert.equal(result.outcome, "conformant");
  });

  it("accepts current assessment detail, provenance, and academic-year variants", () => {
    for (const assessmentColumn of ["Coverage", "Policy", "Permitted aid"]) {
      const controls = validModuleControls();
      controls.profile = (controls.profile ?? "")
        .replace("2026-2027", "2026–2027")
        .replace(
          "| Component | Weight | Timing | Evidence |\n| --- | --- | --- | --- |\n| Midterm | 30% | Week 7 | NTULearn |",
          `| Component | Weight | Timing and coverage | ${assessmentColumn} | Evidence |\n| --- | --- | --- | --- | --- |\n| Midterm | 30% | Week 7 | Confirmed detail | NTULearn |`,
        )
        .replace(
          "| Rank | Source | Role | Governs | Evidence |",
          "| Rank | Source | Role | Governs | Checked |",
        );

      const result = auditModuleControls(
        { moduleCode: "MH2100", semester: "Y2S1", controls },
        testModuleContract,
      );
      assert.equal(result.outcome, "conformant", assessmentColumn);
    }
  });

  it("does not treat Governs as Source Authority provenance", () => {
    const controls = validModuleControls();
    controls.profile = (controls.profile ?? "")
      .replace(" | Evidence |", " | Evidence |")
      .replace(
        "| Rank | Source | Role | Governs | Evidence |\n| --- | --- | --- | --- | --- |\n| 1 | NTULearn | Primary | Offering | Current course |",
        "| Rank | Source | Role | Governs |\n| --- | --- | --- | --- |\n| 1 | NTULearn | Primary | Offering |",
      );

    const result = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );
    assert.equal(
      result.findings.find(({ ruleId }) => ruleId === "MF-PROFILE-001")?.status,
      "fail",
    );
  });

  it("requires a version-7 module to transition to version 9", () => {
    const controls = validModuleControls();
    controls.definition =
      controls.definition?.replace(
        "contract_version: 8",
        "contract_version: 7",
      ) ?? "";

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.equal(result.outcome, "deviation");
    assert.match(
      result.findings.find(({ ruleId }) => ruleId === "MF-DEFINITION-001")
        ?.evidence ?? "",
      /contract_version 7 requires upgrade to requested version 9/u,
    );
  });

  it("fails unsupported schema and contract versions explicitly", () => {
    const controls = validModuleControls();
    controls.definition =
      controls.definition
        ?.replace("schema_version: 2", "schema_version: 3")
        .replace("contract_version: 8", "contract_version: 10") ?? "";

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );
    const versionFinding = result.findings[0];

    assert.equal(result.outcome, "deviation");
    assert.equal(versionFinding?.status, "fail");
    assert.match(
      versionFinding?.evidence ?? "",
      /Unsupported schema_version 3/u,
    );
    assert.match(
      versionFinding?.evidence ?? "",
      /Unsupported contract_version 10/u,
    );
    assert.equal(
      result.findings.filter(({ ruleId }) => ruleId === "MF-DEFINITION-001")
        .length,
      1,
    );
  });

  it("rejects absolute paths and undeclared private Definition fields [MF-DEFINITION-001]", () => {
    const controls = validModuleControls();
    controls.definition = `${controls.definition?.replace(
      "source: NTULearn course site",
      "source: /Users/student/private",
    )}credentials: secret\n`;

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );
    const finding = result.findings.find(
      ({ ruleId, status }) =>
        ruleId === "MF-DEFINITION-001" && status === "fail",
    );

    assert.match(finding?.evidence ?? "", /absolute personal path/u);
    assert.match(finding?.evidence ?? "", /undeclared field credentials/u);
  });

  it("rejects declared exceptions without evidence as malformed", () => {
    const controls = validModuleControls();
    controls.definition = (controls.definition ?? "").replace(
      "exceptions: []",
      "exceptions: [{rule: MF-NAMING-001, reason: Legacy name, evidence: []}]",
    );

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    const shapeFinding = result.findings.find(
      ({ ruleId, status }) =>
        ruleId === "MF-DEFINITION-001" && status === "fail",
    );
    assert.match(
      shapeFinding?.evidence ?? "",
      /non-empty evidence reference list/u,
    );
  });

  it("rejects importer roots without evidence as malformed", () => {
    const controls = validModuleControls();
    controls.definition = (controls.definition ?? "").replace(
      ", evidence: [course-site]",
      "",
    );

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    const shapeFinding = result.findings.find(
      ({ ruleId, status }) =>
        ruleId === "MF-DEFINITION-001" && status === "fail",
    );
    assert.match(
      shapeFinding?.evidence ?? "",
      /non-empty evidence reference list/u,
    );
  });

  it("rejects an evidence source that walks into the importer's interior [MF-DEFINITION-001]", () => {
    const controls = validModuleControls();
    controls.definition = (controls.definition ?? "").replace(
      "source: NTULearn course site",
      "source: NTULearn/11 Syllabus/01 Course syllabus.pdf",
    );

    const result = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );

    const finding = result.findings.find(
      ({ ruleId, status }) =>
        ruleId === "MF-DEFINITION-001" && status === "fail",
    );
    assert.match(
      finding?.evidence ?? "",
      /cite the file name 01 Course syllabus\.pdf/u,
    );
  });

  it("accepts a landmark, a bare file name, and the contract's own paths", () => {
    const controls = validModuleControls();
    controls.definition = (controls.definition ?? "")
      .replace("source: NTULearn course site", "source: NTULearn/Course.md")
      .replace(
        "source: NTULearn assessment profile",
        "source: 01 Course syllabus.pdf",
      );

    const result = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );

    assert.equal(
      result.findings.filter(
        ({ ruleId, status }) =>
          ruleId === "MF-DEFINITION-001" && status !== "pass",
      ).length,
      0,
    );
  });

  it("requires evidence-backed exact names for grouped tutorials and resources", () => {
    const controls = validModuleControls();
    controls.definition = (controls.definition ?? "")
      .replace(
        "tutorials: {layout: flat}",
        "tutorials: {layout: grouped, groups: [CC0001, CC0001]}",
      )
      .replace(
        "resource_categories: []",
        "resource_categories: [{name: 10 Formula Sheets, evidence: []}]",
      );

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.equal(result.outcome, "requires-decision");
    const evidence = result.findings
      .filter(({ status }) => status !== "pass")
      .map((finding) => finding.evidence)
      .join(" ");
    assert.match(evidence, /unique directory names/u);
    assert.match(evidence, /resource_categories\[0\].*evidence/u);
  });

  it("rejects contextual destinations that collide with universal paths", () => {
    const controls = validModuleControls();
    controls.definition = (controls.definition ?? "").replace(
      "- {role: primary, destination: NTULearn, evidence: [course-site]}",
      "- {role: primary, destination: NTULearn, evidence: [course-site]}\n    - {role: tutorials, destination: AGENTS.md, evidence: [course-site]}",
    );

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.match(
      result.findings
        .filter(({ status }) => status !== "pass")
        .map(({ evidence }) => evidence)
        .join(" "),
      /destination AGENTS\.md conflicts with universal structure/u,
    );
  });

  it("rejects a non-ISO curation timestamp", () => {
    const controls = validModuleControls();
    controls.curationRegister = `${JSON.stringify({
      schema_version: 1,
      source_id: "ntulearn:content-123",
      integration: "ntulearn",
      role: "primary",
      source_path: "Week 01/Slides.pdf",
      decision: "source-only",
      evidence: "course menu",
      timestamp: "August 11, 2026",
    })}\n`;

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.match(
      result.findings.find(({ ruleId }) => ruleId === "MF-CURATION-001")
        ?.evidence ?? "",
      /not an ISO 8601 instant/u,
    );
  });

  it("accepts a structurally valid curation event", () => {
    const controls = validModuleControls();
    controls.curationRegister = `${JSON.stringify({
      schema_version: 1,
      source_id: "ntulearn:content-123",
      integration: "ntulearn",
      role: "primary",
      source_path: "Week 01/Slides.pdf",
      checksum: "sha256:abc",
      decision: "curated",
      destination:
        "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_01.pdf",
      evidence: "classified from course menu",
      timestamp: "2026-08-11T12:00:00+08:00",
    })}\n`;

    const result = auditModuleControls(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
      },
      testModuleContract,
    );

    assert.equal(result.outcome, "conformant");
    assert.match(
      result.findings.find(({ ruleId }) => ruleId === "MF-CURATION-001")
        ?.evidence ?? "",
      /1 structurally valid event/u,
    );
  });
});

it("keeps contract-8 native controls compatible with the optional contract-9 extension", () => {
  for (const version of [8, 9]) {
    const controls = validModuleControls();
    controls.definition =
      controls.definition?.replace(
        "contract_version: 8",
        `contract_version: ${version}`,
      ) ?? "";
    const result = auditModuleControls(
      { moduleCode: "MH2100", semester: "Y2S1", controls },
      testModuleContract,
    );
    assert.equal(
      result.findings.find(({ ruleId }) => ruleId === "MF-DEFINITION-001")
        ?.status,
      "pass",
    );
  }
});
