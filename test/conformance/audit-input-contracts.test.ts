import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  auditModule,
  type ModuleControls,
} from "../../src/conformance/index.js";
import { learningWorkspacePaths } from "../fixtures/learning-workspace.js";
import { testModuleContract } from "../fixtures/module-contract.js";
import {
  editModuleDefinition,
  flatModuleDefinition,
  validModuleControls,
} from "../fixtures/module-controls.js";
import { universalPaths } from "../fixtures/universal-structure.js";

function controls(): ModuleControls {
  return { ...validModuleControls(), definition: flatModuleDefinition };
}

function audit(
  controls: ModuleControls,
  extraPaths: string[] = [],
  otherRoots: string[] = [],
) {
  return auditModule(
    {
      moduleCode: "MH2100",
      semester: "Y2S1",
      controls,
      inventory: {
        moduleCode: "MH2100",
        entries: [
          ...[...universalPaths, ...learningWorkspacePaths].map(
            ([path, kind]) => ({ path, kind }),
          ),
          ...extraPaths.map((path) => ({ path, kind: "file" as const })),
          ...otherRoots.map((path) => ({
            path,
            kind: "directory" as const,
          })),
        ],
      },
    },
    testModuleContract,
  );
}

describe("Module audit input contracts", () => {
  it("classifies old mirror directories as unexpected and preserves misplaced control findings", () => {
    const misplaced = "70 Learning/00 Module Profile.md";
    const report = audit(
      controls(),
      [misplaced],
      ["NTULearn", "NTULearn_Tutorial"],
    );
    for (const path of ["NTULearn", "NTULearn_Tutorial"]) {
      assert.ok(
        report.findings.some(
          (f) =>
            f.path === path &&
            f.ruleId === "MF-ROOT-002" &&
            f.status === "requires-decision",
        ),
      );
    }
    assert.ok(
      report.findings.some((f) => f.path === misplaced && f.status === "fail"),
    );
  });

  it("rejects non-scalar Definition enums before deriving Tutorial context", () => {
    for (const layout of [["flat"], ["grouped"], { value: "grouped" }]) {
      const input = controls();
      input.definition = editModuleDefinition(
        (value) => ({
          ...value,
          structure: { ...value.structure, tutorials: { layout } },
        }),
        input.definition,
      );
      const result = audit(input);
      assert.ok(
        result.findings.some(
          ({ ruleId, status, evidence }) =>
            ruleId === "MF-DEFINITION-001" &&
            status === "fail" &&
            evidence.includes("structure.tutorials.layout"),
        ),
        JSON.stringify(layout),
      );
    }
    for (const status of [
      ["active"],
      ["past"],
      ["future"],
      { value: "active" },
    ]) {
      const input = controls();
      input.definition = editModuleDefinition(
        (value) => ({
          ...value,
          offering: { ...value.offering, status },
        }),
        input.definition,
      );
      assert.ok(
        audit(input).findings.some(
          ({ ruleId, status, evidence }) =>
            ruleId === "MF-DEFINITION-001" &&
            status === "fail" &&
            evidence.includes("offering.status"),
        ),
        JSON.stringify(status),
      );
    }
  });

  it("retains scalar offering states and requires grouped Tutorial evidence", () => {
    for (const status of ["active", "past", "future"]) {
      const input = controls();
      input.definition = editModuleDefinition(
        (value) => ({
          ...value,
          offering: { ...value.offering, status },
        }),
        input.definition,
      );
      assert.equal(audit(input).outcome, "conformant", status);
    }
    const input = controls();
    input.definition = editModuleDefinition(
      (value) => ({
        ...value,
        structure: { ...value.structure, tutorials: { layout: "grouped" } },
      }),
      input.definition,
    );
    const finding = audit(input).findings.find(
      ({ ruleId, status }) =>
        ruleId === "MF-DEFINITION-001" && status === "fail",
    );
    assert.match(finding?.evidence ?? "", /groups.*evidence/u);
  });
});
