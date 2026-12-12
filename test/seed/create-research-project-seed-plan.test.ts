import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse } from "yaml";
import type { ResolvedResearchProject } from "../../src/config/index.js";
import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";
import {
  researchProjectUniversalStructure,
  urecaResearchProjectStructure,
} from "../../src/contract/research-project-structure.js";
import { seedPlanDigest } from "../../src/mounted/seed-operation-journal.js";
import {
  createResearchProjectSeedPlan,
  type ResearchProjectContract,
} from "../../src/seed/index.js";
import {
  initialMeetingSchedule,
  initialSchedulePath,
} from "../support/research-meeting-intake.js";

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

const profile = "# URECA Y2\n\nOwner-supplied project identity.\n";

const contract: ResearchProjectContract = {
  version: 4,
  ruleIds: ["RP-UNIVERSAL-001", "RP-PROFILE-STRUCTURE-001"],
  universalStructure: researchProjectUniversalStructure,
  profiles: { generic: [], ureca: urecaResearchProjectStructure },
  seedFiles: Object.fromEntries(
    researchProjectUniversalStructure
      .filter(([, kind]) => kind === "file")
      .map(([path]) => [
        path,
        path.endsWith(".json")
          ? JSON.stringify({ seed: `Seed for {{PROJECT_NAME}} at ${path}.` })
          : `Seed for {{PROJECT_NAME}} at ${path}.\n`,
      ]),
  ),
};

describe("createResearchProjectSeedPlan", () => {
  it("builds a deterministic URECA plan without module or NTULearn structure", () => {
    const plan = createResearchProjectSeedPlan({
      target,
      definition,
      profile,
      contract,
    });

    assert.deepEqual(plan.target, {
      kind: "research-project",
      key: "ureca-y2",
      folder: "URECA Y2",
    });
    assert.equal(plan.contractVersion, 3);
    assert.deepEqual(plan.blockers, []);
    assert.ok(
      plan.operations.some(({ path }) => path === "30 Deliverables/30 Paper"),
    );
    assert.ok(plan.operations.every(({ path }) => !path.includes("NTULearn")));
    assert.equal(
      plan.operations.find(
        ({ path }) => path === "00 Project Admin/00 Project Profile.md",
      )?.contents,
      profile,
    );
    assert.match(
      plan.operations.find(({ path }) => path === "AGENTS.md")?.contents ?? "",
      /Seed for URECA Y2/u,
    );
  });

  it("overrides caller-owned controls and derives directories for additive intake", () => {
    const plan = createResearchProjectSeedPlan({
      target,
      definition,
      profile,
      contract,
      initialIntake: {
        policyVersion: 1,
        files: [
          {
            destination: "00 Project Admin/20 Source Register.yaml",
            encoding: "utf8",
            contents: "sources: []\n",
          },
          {
            destination: "00 Project Admin/50 Deliverable Register.yaml",
            encoding: "utf8",
            contents: "deliverables: []\n",
          },
          {
            destination: "10 Source Materials/references.bib",
            encoding: "utf8",
            contents: "% approved initial bibliography\n",
          },
          {
            destination:
              "10 Source Materials/20 Core Sources/representation-theory/book.pdf",
            encoding: "binary",
            contentsBase64: "AP8=",
          },
        ],
      },
    });

    assert.equal(
      plan.operations.find(
        ({ path }) => path === "00 Project Admin/20 Source Register.yaml",
      )?.contents,
      "sources: []\n",
    );
    assert.equal(
      plan.operations.find(
        ({ path }) => path === "00 Project Admin/50 Deliverable Register.yaml",
      )?.contents,
      "deliverables: []\n",
    );
    assert.equal(
      plan.operations.find(
        ({ path }) => path === "10 Source Materials/references.bib",
      )?.contents,
      "% approved initial bibliography\n",
    );
    assert.deepEqual(
      plan.operations.find(
        ({ path }) =>
          path ===
          "10 Source Materials/20 Core Sources/representation-theory/book.pdf",
      ),
      {
        kind: "file",
        path: "10 Source Materials/20 Core Sources/representation-theory/book.pdf",
        contentsBase64: "AP8=",
      },
    );
    assert.ok(
      plan.operations.some(
        ({ kind, path }) =>
          kind === "directory" &&
          path === "10 Source Materials/20 Core Sources/representation-theory",
      ),
    );
  });

  it("rejects duplicate, escaping, root, Admin, pinned, and type-conflicting destinations", () => {
    const cases: Array<{
      destinations: string[];
      message: RegExp;
    }> = [
      {
        destinations: [
          "10 Source Materials/20 Core Sources/a.md",
          "10 Source Materials/20 Core Sources/a.md",
        ],
        message: /duplicate/u,
      },
      { destinations: ["../outside.md"], message: /canonical relative path/u },
      { destinations: ["loose.md"], message: /open content interior/u },
      {
        destinations: ["00 Project Admin/private.md"],
        message: /Project Admin/u,
      },
      { destinations: ["AGENTS.md"], message: /pinned or fixed/u },
      {
        destinations: [
          "10 Source Materials/20 Core Sources/topic",
          "10 Source Materials/20 Core Sources/topic/note.md",
        ],
        message: /type conflict/u,
      },
      {
        destinations: [
          "10 Source Materials/20 Core Sources/Topic/a.md",
          "10 Source Materials/20 Core Sources/topic/b.md",
        ],
        message: /case-variant path conflict/u,
      },
    ];
    for (const [index, testCase] of cases.entries()) {
      assert.throws(
        () =>
          createResearchProjectSeedPlan({
            target,
            definition,
            profile,
            contract,
            initialIntake: {
              policyVersion: 1,
              files: testCase.destinations.map((destination) => ({
                destination,
                encoding: "utf8" as const,
                contents: `case ${index}\n`,
              })),
            },
          }),
        testCase.message,
      );
    }
  });

  it("keeps Profile and Definition under their dedicated flags", () => {
    for (const destination of [
      "00 Project Admin/00 Project Profile.md",
      "00 Project Admin/10 Project Definition.yaml",
    ]) {
      assert.throws(
        () =>
          createResearchProjectSeedPlan({
            target,
            definition,
            profile,
            contract,
            initialIntake: {
              policyVersion: 1,
              files: [
                { destination, encoding: "utf8", contents: "replacement\n" },
              ],
            },
          }),
        /dedicated --profile and --definition/u,
      );
    }
  });

  it("binds only explicit policy v2 while preserving legacy plan identity", () => {
    const input = { target, definition, profile, contract };
    const legacy = createResearchProjectSeedPlan(input);
    assert.equal(Object.hasOwn(legacy, "intakePolicyVersion"), false);
    assert.equal(
      JSON.stringify(
        createResearchProjectSeedPlan({
          ...input,
          initialIntake: { policyVersion: 1, files: [] },
        }),
      ),
      JSON.stringify(legacy),
    );
    const schedule = {
      destination: initialSchedulePath,
      encoding: "utf8" as const,
      contents: initialMeetingSchedule,
    };
    assert.throws(
      () =>
        createResearchProjectSeedPlan({
          ...input,
          initialIntake: { policyVersion: 1, files: [schedule] },
        }),
      /requires initial-intake policy v2/u,
    );
    const version2 = createResearchProjectSeedPlan({
      ...input,
      initialIntake: { policyVersion: 2, files: [schedule] },
    });
    assert.equal(version2.intakePolicyVersion, 2);
    assert.equal(
      version2.operations.find(({ path }) => path === initialSchedulePath)
        ?.contents,
      initialMeetingSchedule,
    );
  });

  it("requires UTF-8 for every caller-owned control in policy v2", () => {
    for (const destination of [
      "00 Project Admin/20 Source Register.yaml",
      "00 Project Admin/50 Deliverable Register.yaml",
      "10 Source Materials/references.bib",
      initialSchedulePath,
    ]) {
      assert.throws(
        () =>
          createResearchProjectSeedPlan({
            target,
            definition,
            profile,
            contract,
            initialIntake: {
              policyVersion: 2,
              files: [
                { destination, encoding: "binary", contentsBase64: "AP8=" },
              ],
            },
          }),
        /requires utf8 encoding/u,
      );
    }
  });
});

it("keeps a JSON-text v3 Definition on legacy YAML paths", () => {
  const plan = createResearchProjectSeedPlan({
    target,
    definition: JSON.stringify(parse(definition)),
    profile,
    contract,
  });
  assert.equal(plan.contractVersion, 3);
  assert.deepEqual(plan.blockers, []);
  assert.ok(
    plan.operations.some(
      ({ path }) => path === "00 Project Admin/10 Project Definition.yaml",
    ),
  );
  assert.ok(
    !plan.operations.some(
      ({ path }) => path === "00 Project Admin/10 Project Definition.json",
    ),
  );
});

it("preserves v3 seed operations from a47d12e0 outside the revised guidance", async () => {
  const contract = await loadResearchProjectContract();
  const plan = createResearchProjectSeedPlan({
    target,
    definition,
    profile,
    contract,
  });
  assert.equal(plan.contractVersion, 3);
  const guidance = [
    "60 Templates/preferences.md",
    "AGENTS.md",
    "docs/00 Structure and Naming.md",
  ];
  assert.deepEqual(
    plan.operations
      .filter(({ kind, path }) => kind === "file" && guidance.includes(path))
      .map(({ path }) => path),
    guidance,
  );
  const unchanged = plan.operations.filter(
    ({ path }) => !guidance.includes(path),
  );
  assert.equal(plan.operations.length, 51);
  assert.equal(
    seedPlanDigest({ ...plan, operations: unchanged }),
    "1f614a8119266bab5eaea54756f52e2f7d7a1c97bba4efcec0bda1f9c23813dd",
  );
});
