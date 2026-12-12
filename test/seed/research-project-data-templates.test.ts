import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";

const expectedControls = {
  "00 Project Admin/10 Project Definition.json": {
    contract_version: 4,
    project: {
      key: "example-project",
      folder: "{{PROJECT_NAME}}",
      title: "Example project title",
      status: "active",
    },
    profile: "generic",
    evidence: { identity: "owner-supplied", confirmation: "unresolved" },
  },
  "00 Project Admin/20 Source Register.json": { sources: [] },
  "00 Project Admin/30 Task Register.json": { tasks: [] },
  "00 Project Admin/40 Research Map.json": { threads: [] },
  "00 Project Admin/50 Deliverable Register.json": { deliverables: [] },
};

describe("Research-project JSON seed data", () => {
  it("publishes all five JSON controls with repeatable bytes", async () => {
    const first = await loadResearchProjectContract();
    const second = await loadResearchProjectContract();
    assert.deepEqual(second.seedFiles, first.seedFiles);
    for (const [path, expected] of Object.entries(expectedControls)) {
      assert.equal(
        first.seedFiles[path],
        `${JSON.stringify(expected, null, 2)}\n`,
        path,
      );
    }
    assert.ok(
      Object.keys(first.seedFiles).every((path) => !path.endsWith(".yaml")),
    );
  });
});
