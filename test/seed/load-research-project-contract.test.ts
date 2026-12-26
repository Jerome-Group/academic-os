import assert from "node:assert/strict";
import { it } from "node:test";

import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";

it("loads the shipped Research router, note template and references at their destination paths", async () => {
  const contract = await loadResearchProjectContract();

  assert.equal(contract.version, 4);
  assert.match(
    contract.seedFiles["AGENTS.md"] ?? "",
    /Owner authors mathematics/u,
  );
  assert.ok(contract.seedFiles["60 Templates/research-note.tex"]);
  assert.ok(contract.seedFiles["10 Source Materials/references.bib"]);
});
