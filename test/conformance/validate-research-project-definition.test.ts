import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ResolvedResearchProject } from "../../src/config/index.js";
import {
  readResearchProjectProfile,
  validateResearchProjectDefinition,
} from "../../src/conformance/index.js";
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
  taskListTitle: "URECA Y2",
};

const record = {
  contract_version: 4,
  project: {
    key: "ureca-y2",
    folder: "URECA Y2",
    title: "Example research project",
    status: "active",
  },
  profile: "ureca",
  evidence: { identity: "owner-supplied", confirmation: "unresolved" },
};
const definition = JSON.stringify(record);

describe("research-project Definition", () => {
  it("accepts the exact v4 contract shape and configured identity", () => {
    const findings = validateResearchProjectDefinition(definition, target);

    assert.deepEqual(
      findings.map(({ ruleId, status }) => [ruleId, status]),
      [
        ["RP-DEFINITION-001", "pass"],
        ["RP-DEFINITION-002", "pass"],
      ],
    );
    assert.equal(readResearchProjectProfile(definition), "ureca");
  });

  it("rejects outdated JSON versions", () => {
    for (const contract_version of [1, 2, 3]) {
      const findings = validateResearchProjectDefinition(
        JSON.stringify({ ...record, contract_version }),
        target,
      );
      assert.equal(findings[0]?.status, "fail");
      assert.match(findings[0]?.evidence ?? "", /requires contract_version 4/u);
      assert.equal(findings[1]?.status, "fail");
    }
  });

  it("rejects an open Definition shape and configured-identity drift", () => {
    const openShape = validateResearchProjectDefinition(
      JSON.stringify({ ...record, tasks: [] }),
      target,
    );
    const wrongIdentity = validateResearchProjectDefinition(
      JSON.stringify({
        ...record,
        project: { ...record.project, folder: "Other Project" },
      }),
      target,
    );

    recordResearchFindingEvidence(openShape, "RP-DEFINITION-001");
    recordResearchFindingEvidence(wrongIdentity, "RP-DEFINITION-002");
    recordResearchBehaviorEvidence("RP-DELIVERABLES-003", () => {
      assert.equal(openShape[0]?.status, "fail");
      assert.match(openShape[0]?.evidence ?? "", /unsupported fields tasks/u);
    });
  });
});

for (const profile of ["generic", "ureca"] as const) {
  it(`accepts a v4 Definition with or without a bound import for ${profile}`, () => {
    const configuredTarget = { ...target };
    if (profile === "generic") delete configuredTarget.profile;
    for (const imports of [undefined, { ntulearn: { course_id: "_123_1" } }]) {
      const candidate = JSON.stringify({ ...record, profile, imports });
      assert.ok(
        validateResearchProjectDefinition(candidate, configuredTarget).every(
          ({ status }) => status === "pass",
        ),
      );
      assert.equal(readResearchProjectProfile(candidate), profile);
    }
  });
}

it("rejects malformed or open importer declarations", () => {
  for (const imports of [
    {},
    null,
    [],
    { other: {} },
    { ntulearn: null },
    { ntulearn: { course_id: "_123_1", destination: "elsewhere" } },
    ...[
      "123",
      "_0_1",
      "_0123_1",
      "_123_0",
      "_123_01",
      "../_123_1",
      "_123_1/path",
      "https://example.com/_123_1",
      123,
    ].map((course_id) => ({ ntulearn: { course_id } })),
  ]) {
    const findings = validateResearchProjectDefinition(
      JSON.stringify({ ...record, imports }),
      target,
    );
    assert.equal(findings[0]?.status, "fail");
    assert.equal(findings[1]?.status, "fail");
  }
});

it("rejects YAML and duplicate JSON keys", () => {
  for (const source of [
    "contract_version: 4\nprofile: ureca\n",
    definition.replace(
      '{"contract_version":4,',
      '{"contract_version":4,"contract_version":3,',
    ),
  ]) {
    assert.equal(
      validateResearchProjectDefinition(source, target)[0]?.status,
      "fail",
    );
    assert.equal(readResearchProjectProfile(source), undefined);
  }
});
