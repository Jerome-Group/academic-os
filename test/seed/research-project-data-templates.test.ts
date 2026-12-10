import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse } from "yaml";

import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";

// Values from the previous YAML seed bind all scalar types and placeholders.
const originalControls = {
  "00 Project Admin/10 Project Definition.yaml": `contract_version: 4
project:
  key: example-project
  folder: "{{PROJECT_NAME}}"
  title: Example project title
  status: active
profile: generic
evidence:
  identity: owner-supplied
  confirmation: unresolved
`,
  "00 Project Admin/20 Source Register.yaml": "sources: []\n",
  "00 Project Admin/30 Task Register.yaml": "tasks: []\n",
  "00 Project Admin/40 Research Map.yaml": "threads: []\n",
  "00 Project Admin/50 Deliverable Register.yaml": "deliverables: []\n",
};

describe("Research-project JSON seed data", () => {
  it("publishes all five JSON controls with repeatable bytes", async () => {
    const first = await loadResearchProjectContract();
    const second = await loadResearchProjectContract();
    assert.deepEqual(second.seedFiles, first.seedFiles);
    for (const [path, expected] of Object.entries(originalControls)) {
      assert.equal(
        first.seedFiles[path.replace(/\.yaml$/u, ".json")],
        `${JSON.stringify(parse(expected), null, 2)}\n`,
        path,
      );
    }
    assert.ok(
      Object.keys(first.seedFiles).every((path) => !path.endsWith(".yaml")),
    );
  });
});
