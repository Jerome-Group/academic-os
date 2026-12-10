import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse } from "yaml";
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

describe("research-project Definition", () => {
  it("accepts the exact v3 contract shape and configured identity", () => {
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

  it("requires a reviewed version acknowledgement from v2 without structural migration", () => {
    const findings = validateResearchProjectDefinition(
      definition.replace("contract_version: 3", "contract_version: 2"),
      target,
    );
    assert.equal(findings[0]?.status, "fail");
    assert.match(findings[0]?.evidence ?? "", /folder structure is unchanged/u);
  });

  it("requires an explicit migration from v1", () => {
    const findings = validateResearchProjectDefinition(
      definition.replace("contract_version: 3", "contract_version: 1"),
      target,
    );

    assert.equal(findings[0]?.status, "fail");
    assert.match(findings[0]?.evidence ?? "", /explicit migration/u);
    assert.equal(findings[1]?.status, "fail");
  });

  it("rejects an open Definition shape and configured-identity drift", () => {
    const openShape = validateResearchProjectDefinition(
      definition.replace("profile: ureca", "profile: ureca\ntasks: []"),
      target,
    );
    const wrongIdentity = validateResearchProjectDefinition(
      definition.replace("folder: URECA Y2", "folder: Other Project"),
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
  it(`accepts the closed v4 optional import for ${profile}`, () => {
    const source = definition
      .replace("contract_version: 3", "contract_version: 4")
      .replace("profile: ureca", `profile: ${profile}`);
    const configuredTarget = { ...target };
    if (profile === "generic") delete configuredTarget.profile;
    const bound = `${source}imports:\n  ntulearn:\n    course_id: _123_1\n`;
    for (const candidate of [source, bound]) {
      assert.ok(
        validateResearchProjectDefinition(
          JSON.stringify(parse(candidate)),
          configuredTarget,
        ).every(({ status }) => status === "pass"),
      );
      assert.equal(
        readResearchProjectProfile(JSON.stringify(parse(candidate))),
        profile,
      );
    }
  });
}

for (const imports of [
  "imports: {}",
  "imports: null",
  "imports: []",
  "imports:\n  other: {}",
  "imports:\n  ntulearn: null",
  "imports:\n  ntulearn:\n    course_id: _123_1\n    destination: elsewhere",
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
  ].map((id) => `imports:\n  ntulearn:\n    course_id: ${JSON.stringify(id)}`),
]) {
  it(`rejects malformed or open import declaration ${JSON.stringify(imports)}`, () => {
    const findings = validateResearchProjectDefinition(
      JSON.stringify(
        parse(
          `${definition.replace("contract_version: 3", "contract_version: 4")}${imports}\n`,
        ),
      ),
      target,
    );
    assert.equal(findings[0]?.status, "fail");
    assert.equal(findings[1]?.status, "fail");
  });
}

it("requires v4 before binding an importer to a retained v3 project", () => {
  const findings = validateResearchProjectDefinition(
    `${definition}imports:\n  ntulearn:\n    course_id: _123_1\n`,
    target,
  );
  assert.equal(findings[0]?.status, "fail");
  assert.match(findings[0]?.evidence ?? "", /requires contract_version 4/u);
});

it("requires strict JSON for v4 and rejects duplicate keys", () => {
  const yaml = definition.replace("contract_version: 3", "contract_version: 4");
  assert.equal(
    validateResearchProjectDefinition(yaml, target)[0]?.status,
    "fail",
  );
  const json = JSON.stringify(parse(yaml));
  const duplicate = json.replace(
    '{"contract_version":4,',
    '{"contract_version":4,"contract_version":3,',
  );
  assert.equal(
    validateResearchProjectDefinition(duplicate, target)[0]?.status,
    "fail",
  );
});

it("validates selected authority and retains all v3 YAML representations", () => {
  const v4 = JSON.stringify({
    ...parse(definition),
    contract_version: 4,
    imports: { ntulearn: { course_id: "_123_1" } },
  });
  assert.equal(
    validateResearchProjectDefinition(v4, target, "legacy-yaml")[0]?.status,
    "fail",
  );
  assert.equal(
    validateResearchProjectDefinition(v4, target, "json")[0]?.status,
    "pass",
  );
  for (const source of [
    JSON.stringify(parse(definition)),
    "{contract_version: 3, project: {key: ureca-y2, folder: URECA Y2, title: Example research project, status: active}, profile: ureca, evidence: {identity: owner-supplied, confirmation: unresolved}}\n",
  ]) {
    assert.ok(
      validateResearchProjectDefinition(source, target, "legacy-yaml").every(
        ({ status }) => status === "pass",
      ),
    );
    assert.equal(
      validateResearchProjectDefinition(source, target, "json")[0]?.status,
      "fail",
    );
  }
});
