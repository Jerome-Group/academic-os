import { moduleControlPaths } from "../../src/conformance/control-paths.js";
import type { ModuleControls } from "../../src/conformance/index.js";
import {
  interpolateModuleCode,
  pinnedDocumentNames,
} from "../../src/contract/pinned-documents.js";
import { testModuleContract } from "./module-contract.js";
import { seededTextbookRegister } from "./textbook-register.js";

export function validModuleControls(): ModuleControls {
  return {
    profile: `# MH2100 — Calculus III

## Offering
| Field | Value | Evidence |
| --- | --- | --- |
| Academic year | 2026-2027 | Definition |
| Semester | 1 | Definition |

## Scope
Multivariable calculus.

## Teaching Structure
- Weekly lectures and tutorials.

## Assessment Structure
| Component | Weight | Timing | Evidence |
| --- | --- | --- | --- |
| Midterm | 30% | Week 7 | NTULearn |

## Source Authority
| Rank | Source | Role | Governs | Evidence |
| --- | --- | --- | --- | --- |
| 1 | NTULearn | Primary | Offering | Current course |

## Workspaces
| Workspace | Purpose | Pointer |
| --- | --- | --- |
| Learning | Study | \`70 Learning\` |

## Known Gaps
| Gap | Consequence | Next evidence |
| --- | --- | --- |
| None | None | None |
`,
    definition: editModuleDefinition(),
    curationRegister: "",
    taskRegister: JSON.stringify({ tasks: [] }),
    sourceMap: JSON.stringify({ units: [] }),
    textbookRegister: seededTextbookRegister,
    ...Object.fromEntries(
      pinnedDocumentNames.map((name) => [
        name,
        interpolateModuleCode(
          testModuleContract.pinnedDocuments[name],
          "MH2100",
        ),
      ]),
    ),
  };
}

function definitionFixture() {
  return {
    schema_version: 2,
    contract_version: 9,
    module: { code: "MH2100", title: "Calculus III" },
    offering: { academic_year: "2026-2027", semester: 1, status: "active" },
    structure: {
      tutorials: { layout: "flat" },
      assessments: {
        quizzes: { enabled: true, evidence: ["assessment-profile"] },
        tests: { enabled: false },
        assignments: { enabled: false },
      },
      projects: { enabled: false },
      labs: { enabled: false },
      resource_categories: [],
    },
    sources: {
      ntulearn: [
        { role: "primary", destination: "NTULearn", evidence: ["course-site"] },
      ],
    },
    evidence: {
      "assessment-profile": {
        source: "NTULearn assessment profile",
        checked_at: "2026-08-11",
      },
      "course-site": {
        source: "NTULearn course site",
        checked_at: "2026-08-11",
      },
    },
    exceptions: [],
  };
}

export function editModuleDefinition(
  edit?: (definition: ReturnType<typeof definitionFixture>) => unknown,
  source?: string,
): string {
  const definition: ReturnType<typeof definitionFixture> =
    source === undefined ? definitionFixture() : JSON.parse(source);
  return `${JSON.stringify(edit === undefined ? definition : edit(definition), null, 2)}\n`;
}

export const flatModuleDefinition = editModuleDefinition((definition) => ({
  ...definition,
  structure: {
    ...definition.structure,
    assessments: {
      ...definition.structure.assessments,
      quizzes: { enabled: false },
    },
  },
}));

export function contextualModuleDefinition(source?: string): string {
  const offeringEvidence = ["course-site"];
  const assessmentEvidence = ["assessment-profile"];
  return editModuleDefinition(
    (definition) => ({
      ...definition,
      structure: {
        tutorials: {
          layout: "grouped",
          groups: ["CC0001", "CC0002"],
          evidence: offeringEvidence,
        },
        assessments: {
          quizzes: { enabled: true, evidence: assessmentEvidence },
          tests: { enabled: true, evidence: assessmentEvidence },
          assignments: { enabled: true, evidence: assessmentEvidence },
        },
        projects: { enabled: true, evidence: offeringEvidence },
        labs: { enabled: true, evidence: offeringEvidence },
        resource_categories: [
          { name: "10 Formula Sheets", evidence: offeringEvidence },
        ],
      },
      sources: {
        ...definition.sources,
        ntulearn: [
          ...definition.sources.ntulearn,
          {
            role: "tutorials",
            destination: "NTULearn_Tutorial",
            evidence: offeringEvidence,
          },
        ],
      },
    }),
    source,
  );
}

export function moduleControlContents(
  controls: ModuleControls,
): Map<string, string> {
  return new Map(
    Object.entries(moduleControlPaths).flatMap(([name, path]) => {
      const contents = controls[name as keyof ModuleControls];
      return contents === undefined ? [] : [[path, contents]];
    }),
  );
}
