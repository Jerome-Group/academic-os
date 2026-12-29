import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { auditModule, type Inventory } from "../../src/conformance/index.js";
import { learningWorkspacePaths } from "../fixtures/learning-workspace.js";
import { testModuleContract } from "../fixtures/module-contract.js";
import {
  contextualModuleDefinition,
  editModuleDefinition,
  flatModuleDefinition,
  validModuleControls,
} from "../fixtures/module-controls.js";
import { universalPaths } from "../fixtures/universal-structure.js";
import { recordFindingEvidence } from "../support/rule-evidence.js";

const modifiedAt = "2026-08-11T00:00:00.000Z";
function inventory(): Inventory {
  return {
    moduleCode: "MH2100",
    entries: [...universalPaths, ...learningWorkspacePaths].map(
      ([path, kind]) => ({
        path,
        kind,
        ...(kind === "file" ? { size: 0 } : {}),
        modifiedAt,
      }),
    ),
  };
}

function add(
  target: Inventory,
  path: string,
  kind: "directory" | "file" = "directory",
): void {
  target.entries.push({
    path,
    kind,
    ...(kind === "file" ? { size: 0 } : {}),
    modifiedAt,
  });
}

function audit(target: Inventory, definition = flatModuleDefinition) {
  const controls = validModuleControls();
  controls.definition = definition;
  return auditModule(
    {
      moduleCode: "MH2100",
      semester: "Y2S1",
      inventory: target,
      controls,
    },
    testModuleContract,
  );
}

describe("auditModule governed content", () => {
  it("keeps module-local skill metadata discoverable without classifying it as coursework", () => {
    const target = inventory();
    add(target, ".agents");
    add(target, ".agents/skills");
    add(target, ".agents/skills/verify");
    add(target, ".agents/skills/verify/SKILL.md", "file");
    const result = audit(target);
    assert.equal(result.outcome, "conformant");
    assert.equal(
      result.findings.some(
        ({ path, status }) => path === ".agents" && status !== "pass",
      ),
      false,
    );
  });

  it("refuses YAML as a Module Definition", () => {
    const result = audit(
      inventory(),
      "schema_version: 3\ncontract_version: 10\n",
    );
    assert.ok(
      result.findings.some(
        ({ ruleId, status }) =>
          ruleId === "MF-DEFINITION-001" && status === "fail",
      ),
    );
  });

  it("returns Definition findings for duplicate JSON fields", () => {
    const result = audit(
      inventory(),
      '{"schema_version":3,"contract_version":10,"contract_version":8}',
    );
    assert.ok(
      result.findings.some(
        ({ ruleId, status, evidence }) =>
          ruleId === "MF-DEFINITION-001" &&
          status === "fail" &&
          evidence.includes("Duplicate object key"),
      ),
    );
  });

  it("does not treat inherited object properties as declared evidence", () => {
    const definition = editModuleDefinition(
      (value) => ({
        ...value,
        structure: {
          ...value.structure,
          projects: { enabled: true, evidence: ["__proto__"] },
        },
        evidence: {},
      }),
      flatModuleDefinition,
    );
    const result = audit(inventory(), definition);
    assert.ok(
      result.findings.some(
        ({ ruleId, status, evidence }) =>
          ruleId === "MF-DEFINITION-002" &&
          status === "requires-decision" &&
          evidence.includes("undeclared evidence"),
      ),
    );
    assert.ok(
      !result.findings.some(
        ({ path }) => path === "40 Projects and Labs/10 Projects",
      ),
    );
  });

  it("rejects wrong fixed-path case, misplaced controls, and nesting in closed homes [MF-ADMIN-001] [MF-NAMING-001]", () => {
    const target = inventory();
    add(target, "10 Learning Materials/10 lecture materials");
    add(target, "00 Module Admin/Archive");
    add(target, "30 Assessments/30 Midterms/Archive");
    add(target, "70 Learning/10 lectures");
    add(target, "70 Learning/00 Module Profile.md", "file");

    const findings = audit(target).findings.filter(
      ({ status }) => status !== "pass",
    );

    assert.deepEqual(
      findings.map(({ ruleId, path }) => [ruleId, path]),
      [
        ["MF-NAMING-001", "10 Learning Materials/10 lecture materials"],
        ["MF-NAMING-001", "70 Learning/10 lectures"],
        ["MF-ADMIN-001", "00 Module Admin/Archive"],
        ["MF-ASSESSMENTS-001", "30 Assessments/30 Midterms/Archive"],
        ["MF-NAMING-001", "70 Learning/00 Module Profile.md"],
      ],
    );
    recordFindingEvidence(
      findings,
      "fail",
      "MF-ADMIN-001",
      "MF-NAMING-001",
      "MF-ASSESSMENTS-001",
    );
  });

  it("permits declared tutorial groups and nesting in every open interior [MF-OPEN-001]", () => {
    const target = inventory();
    const definition = contextualModuleDefinition();
    for (const path of [
      "20 Tutorials/CC0001",
      "20 Tutorials/CC0002",
      "30 Assessments/10 Quizzes",
      "30 Assessments/20 Tests",
      "30 Assessments/50 Assignments",
      "40 Projects and Labs/10 Projects",
      "40 Projects and Labs/20 Labs",
      "90 Resources/10 Formula Sheets",
    ]) {
      add(target, path);
    }
    for (const workspace of ["10 Projects", "20 Labs"]) {
      for (const child of [
        "10 Briefs",
        "20 References",
        "30 Working",
        "40 Data",
        "50 Submissions",
      ]) {
        add(target, `40 Projects and Labs/${workspace}/${child}`);
      }
    }
    for (const path of [
      "10 Learning Materials/10 Lecture Materials/Week 01",
      "40 Projects and Labs/10 Projects/30 Working/Poster/Sources",
      "40 Projects and Labs/20 Labs/40 Data/Raw/Run 01",
      "90 Resources/10 Formula Sheets/Archived/2025",
      "70 Learning/Anything/Nested",
      "docs/notes/decisions",
      ".scratch/arbitrary/work",
    ]) {
      add(target, path, path.endsWith(".PDF") ? "file" : "directory");
    }

    const result = audit(target, definition);

    assert.equal(result.outcome, "conformant");
    assert.ok(result.findings.every(({ status }) => status === "pass"));
    recordFindingEvidence(result.findings, "pass", "MF-OPEN-001");
  });

  it("uses declared module-specific tutorial groups without opening deeper structure", () => {
    const target = inventory();
    const definition = editModuleDefinition(
      (value) => ({
        ...value,
        structure: {
          ...value.structure,
          tutorials: {
            layout: "grouped",
            groups: ["provider-group_a"],
            evidence: ["course-site"],
          },
        },
      }),
      flatModuleDefinition,
    );
    add(target, "20 Tutorials/provider-group_a");
    add(target, "20 Tutorials/provider-group_a/Week 01");

    const findings = audit(target, definition).findings.filter(
      ({ status }) => status !== "pass",
    );

    assert.deepEqual(
      findings.map(({ ruleId, path }) => [ruleId, path]),
      [["MF-TUTORIALS-001", "20 Tutorials/provider-group_a/Week 01"]],
    );
  });

  it("holds every file in the chapter home to the cut-chapter name [MF-TEXTBOOK-004]", () => {
    const target = inventory();
    const chapters = "10 Learning Materials/20 Textbook Chapters";
    for (const name of [
      "MH2100_Rosen_Chapter_03_Algorithms.pdf",
      "MH2100_Tao_I_Chapter_05_The_Real_Numbers.pdf",
      "MH2100_Isaacs_FGT_Chapter_03_Algorithms.pdf",
      "MH2100_Rosen_Appendix_A_Axioms_For_The_Real_Numbers.pdf",
      "MH2100_Rosen_Algorithms.pdf",
      "MH2100_Chapter_03_Algorithms.pdf",
      "MH2100_Rosen_Chapter_3_Algorithms.pdf",
      "MH2100_Rosen_Chapter_003_Algorithms.pdf",
      "MH2100_Rosen_Chapter_03_Algorithms.docx",
    ]) {
      add(target, `${chapters}/${name}`, "file");
    }

    const findings = audit(target).findings.filter(
      ({ ruleId }) => ruleId === "MF-TEXTBOOK-004",
    );

    assert.deepEqual(
      findings.map(({ status, path }) => [status, path]),
      [
        ["fail", `${chapters}/MH2100_Rosen_Algorithms.pdf`],
        ["fail", `${chapters}/MH2100_Chapter_03_Algorithms.pdf`],
        ["fail", `${chapters}/MH2100_Rosen_Chapter_3_Algorithms.pdf`],
        ["fail", `${chapters}/MH2100_Rosen_Chapter_003_Algorithms.pdf`],
        ["fail", `${chapters}/MH2100_Rosen_Chapter_03_Algorithms.docx`],
      ],
    );
    assert.match(
      findings[0]?.evidence ?? "",
      /does not match MH2100_<Key>_<Division>_<NN>_<Title>\.pdf/u,
    );
    recordFindingEvidence(findings, "fail", "MF-TEXTBOOK-004");
  });

  it("leaves the chapter home to MF-TEXTBOOK-004 rather than reading it twice", () => {
    const target = inventory();
    const chapters = "10 Learning Materials/20 Textbook Chapters";
    for (const name of [
      "MH2100_Isaacs_FGT_Chapter_03_Algorithms.pdf",
      "MH2100_Rosen_Algorithms.pdf",
    ]) {
      add(target, `${chapters}/${name}`, "file");
    }

    const findings = audit(target).findings.filter(
      ({ ruleId, status }) => ruleId === "MF-NAMING-002" && status !== "pass",
    );

    assert.deepEqual(findings, []);
  });

  it("checks curated filenames only in governed academic homes [MF-NAMING-002]", () => {
    const target = inventory();
    for (const path of [
      "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_03_Graph_Theory.pdf",
      "20 Tutorials/MH2100_Tutorial_01_Solutions.pdf",
      "30 Assessments/30 Midterms/MH2100_Midterm_2025_Graded.pdf",
      "40 Projects and Labs/MH2100_Project_01_Outline.pdf",
      "90 Resources/00 Unclassified/MH2100_Formula_Sheet.pdf",
      "10 Learning Materials/30 Personal Notes/MH2100_Note_08_Derivatives_III_And_IV.pdf",
      "10 Learning Materials/10 Lecture Materials/lecture_1.PDF",
      "20 Tutorials/MH2100_tutorial_1.pdf",
      "30 Assessments/40 Finals/MH2100_Final_2026.PDF",
      "90 Resources/00 Unclassified/MH2100_01.pdf",
      "10 Learning Materials/30 Personal Notes/MH2100_Note_ABC.pdf",
      ".scratch/notes.tmp",
      "docs/reference.pdf",
      "70 Learning/free-form.pdf",
    ]) {
      add(target, path, "file");
    }

    const findings = audit(target).findings.filter(
      ({ ruleId, status }) => ruleId === "MF-NAMING-002" && status === "fail",
    );

    assert.deepEqual(
      findings.map(({ path }) => path),
      [
        "10 Learning Materials/10 Lecture Materials/lecture_1.PDF",
        "20 Tutorials/MH2100_tutorial_1.pdf",
        "30 Assessments/40 Finals/MH2100_Final_2026.PDF",
        "90 Resources/00 Unclassified/MH2100_01.pdf",
      ],
    );
    recordFindingEvidence(findings, "fail", "MF-NAMING-002");
  });

  it("preserves semantic filename tokens and scopes support ownership [MF-NAMING-002]", () => {
    const target = inventory();
    const valid = [
      "20 Tutorials/MH2100_Tutorial_01_TA_Annotated.pdf",
      "20 Tutorials/MH2100_Tutorial_01_University_Copy.pdf",
      "40 Projects and Labs/MH2100_Copyright_Notice.pdf",
      "20 Tutorials/MH2100_Career_LinkedIn_NTU.pdf",
      "30 Assessments/30 Midterms/MH2100_Test_2025_Practice_1.pdf",
      "30 Assessments/40 Finals/MH2100_Final_2025_XX1234_Questions.pdf",
      "10 Learning Materials/30 Personal Notes/support/aid/history/raw source.TEX",
      "40 Projects and Labs/10 Projects/30 Working/Outline/.support/review.md",
      "40 Projects and Labs/20 Labs/30 Working/.support/analysis/raw.csv",
    ];
    const invalid = [
      "30 Assessments/30 Midterms/MH2100_Test_2025-2026_Practice_1.pdf",
      "30 Assessments/40 Finals/MH2100_XX1234_Final_2025_Questions.pdf",
      "30 Assessments/40 Finals/MH2100_Final_XX1234_2025_Questions.pdf",
      "90 Resources/MH2100_Syllabus_2025_2026_Semester_1.pdf",
      "20 Tutorials/MH2100_Test_2025-2027.pdf",
      "20 Tutorials/MH2100_Test_123.pdf",
      "20 Tutorials/MH2100__Notes.pdf",
      "10 Learning Materials/30 Personal Notes/support-other/raw source.TEX",
      "10 Learning Materials/30 Personal Notes/raw source.TEX",
      "40 Projects and Labs/10 Projects/30 Working/Outline/.support-other/review.md",
      "40 Projects and Labs/20 Labs/50 Submissions/.support/results.csv",
      "30 Assessments/10 Quizzes/.support/review.md",
    ];
    for (const path of [...valid, ...invalid]) add(target, path, "file");
    assert.deepEqual(
      audit(target)
        .findings.filter(
          (f) => f.ruleId === "MF-NAMING-002" && f.status === "fail",
        )
        .map((f) => f.path),
      invalid,
    );
  });

  it("permits direct assessment compilation output without opening academic nesting [MF-ASSESSMENTS-001]", () => {
    const target = inventory();
    add(target, "30 Assessments/30 Midterms/MH2100_Test_01.tex", "file");
    for (const path of [
      "30 Assessments/30 Midterms/build",
      "30 Assessments/30 Midterms/build/cache",
      "30 Assessments/30 Midterms/Extra",
      "30 Assessments/30 Midterms/Extra/build",
    ])
      add(target, path);
    assert.deepEqual(
      audit(target)
        .findings.filter(
          (f) => f.ruleId === "MF-ASSESSMENTS-001" && f.status === "fail",
        )
        .map((f) => f.path),
      [
        "30 Assessments/30 Midterms/Extra",
        "30 Assessments/30 Midterms/Extra/build",
      ],
    );
  });

  it("accepts workspace and disposable scratch builds but rejects root and orphan builds [MF-LATEX-001]", () => {
    const target = inventory();
    for (const path of [
      "40 Projects and Labs/Poster",
      "40 Projects and Labs/Poster/MH2100_Poster_Source.tex",
      "40 Projects and Labs/Poster/build",
      "40 Projects and Labs/Orphan/build",
      "build",
      ".scratch/draft/build",
    ]) {
      add(target, path, path.endsWith(".tex") ? "file" : "directory");
    }

    const findings = audit(target).findings.filter(
      ({ ruleId, status }) => ruleId === "MF-LATEX-001" && status === "fail",
    );

    assert.deepEqual(
      findings.map(({ path }) => path),
      ["40 Projects and Labs/Orphan/build", "build"],
    );
    recordFindingEvidence(findings, "fail", "MF-LATEX-001");
  });

  it("returns findings only and does not mutate the inventory", () => {
    const target = inventory();
    add(target, "30 Assessments/30 Midterms/Archive");
    const before = structuredClone(target);

    const result = audit(target);

    assert.deepEqual(target, before);
    assert.equal("operations" in result, false);
  });
});
