import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Finding, Inventory } from "../../src/conformance/index.js";
import {
  type AuditObservation,
  compareAuditObservations,
  createAuditObservation,
} from "../../src/observation/index.js";

const inventory: Inventory = {
  moduleCode: "MH2100",
  provenance: {
    source: "synthetic",
    target: "/synthetic/Modules/Y2S1/MH2100",
    completeness: "complete",
    diagnostics: [],
    excludedTrashedItems: 0,
  },
  entries: [
    {
      path: "10 Learning Materials",
      kind: "directory",
      modifiedAt: "2026-08-11T00:00:00.000Z",
    },
  ],
};

const missingFinals: Finding = {
  ruleId: "MF-UNIVERSAL-001",
  enforcement: "deterministic",
  status: "fail",
  severity: "error",
  path: "30 Assessments/40 Finals",
  evidence: "Required directory is absent.",
  explanation: "Create the universal directory.",
  applicability: "Universal structure applies to every module.",
};

const unknownRoot: Finding = {
  ruleId: "MF-ROOT-002",
  enforcement: "deterministic",
  status: "requires-decision",
  severity: "decision",
  path: "50 Field Work",
  evidence: "Unknown root directory exists.",
  explanation: "Classify the root directory.",
  applicability: "Every module root entry is governed.",
};

describe("audit observations", () => {
  it("classifies first, repeated, introduced, and resolved findings", () => {
    const first = observation([missingFinals], "2026-08-11T01:00:00.000Z");
    assert.deepEqual(compareAuditObservations(first), {
      basis: "no-prior-observation",
      new: [missingFinals],
      unchanged: [],
      resolved: [],
    });

    const repeated = observation([missingFinals], "2026-08-11T02:00:00.000Z");
    assert.deepEqual(compareAuditObservations(repeated, first), {
      basis: "compatible-observation",
      new: [],
      unchanged: [missingFinals],
      resolved: [],
    });

    const introduced = observation(
      [missingFinals, unknownRoot],
      "2026-08-11T03:00:00.000Z",
    );
    assert.deepEqual(compareAuditObservations(introduced, repeated), {
      basis: "compatible-observation",
      new: [unknownRoot],
      unchanged: [missingFinals],
      resolved: [],
    });

    const resolved = observation([], "2026-08-11T04:00:00.000Z");
    assert.deepEqual(compareAuditObservations(resolved, introduced), {
      basis: "compatible-observation",
      new: [],
      unchanged: [],
      resolved: [unknownRoot, missingFinals],
    });
  });

  it("partitions every pair of finding subsets without promoting non-actionable rows", () => {
    const universe = [missingFinals, unknownRoot];
    const subset = (mask: number) =>
      universe.filter((_, index) => mask & (1 << index));
    const current = (mask: number) =>
      observation(
        [
          ...subset(mask),
          { ...missingFinals, status: "pass" },
          { ...unknownRoot, status: "not-applicable" },
        ],
        "2026-08-11T01:00:00.000Z",
      );
    const keys = (rows: Finding[]) => rows.map(({ ruleId }) => ruleId).sort();
    for (let before = 0; before < 4; before++)
      for (let after = 0; after < 4; after++) {
        const result = compareAuditObservations(
          current(after),
          current(before),
        );
        assert.deepEqual(keys(result.new), keys(subset(after & ~before)));
        assert.deepEqual(keys(result.resolved), keys(subset(before & ~after)));
        assert.deepEqual(keys(result.unchanged), keys(subset(before & after)));
      }
  });

  it("rejects missing, partial and mismatched inventory provenance before comparison", () => {
    const previous = observation([missingFinals], "2026-08-11T01:00:00.000Z");
    const current = observation([], "2026-08-11T02:00:00.000Z", 3);
    const provenance = previous.inventory.provenance;
    assert.ok(provenance !== undefined);
    const noProvenance = {
      ...previous,
      inventory: {
        moduleCode: previous.inventory.moduleCode,
        entries: previous.inventory.entries,
      },
    };
    for (const incompatible of [
      noProvenance,
      {
        ...previous,
        inventory: {
          ...previous.inventory,
          provenance: { ...provenance, completeness: "partial" as const },
        },
      },
      {
        ...previous,
        inventory: {
          ...previous.inventory,
          provenance: { ...provenance, source: "mounted" as const },
        },
      },
      {
        ...previous,
        inventory: {
          ...previous.inventory,
          provenance: { ...provenance, target: "another-target" },
        },
      },
    ]) {
      assert.deepEqual(compareAuditObservations(current, incompatible), {
        basis: "no-prior-observation",
        new: [],
        unchanged: [],
        resolved: [],
      });
    }
    assert.equal(
      compareAuditObservations(noProvenance, noProvenance).basis,
      "no-prior-observation",
    );
  });

  it("identifies a contract change instead of ordinary drift", () => {
    const previous = observation([missingFinals], "2026-08-11T01:00:00.000Z");
    const current = observation([unknownRoot], "2026-08-11T02:00:00.000Z", 3);

    assert.deepEqual(compareAuditObservations(current, previous), {
      basis: "contract-version-changed",
      contractChange: { from: 2, to: 3 },
      new: [],
      unchanged: [],
      resolved: [],
    });
  });
});

function observation(
  findings: Finding[],
  observedAt: string,
  contractVersion: number | "unavailable" = 2,
): AuditObservation {
  return createAuditObservation({
    target: {
      moduleCode: "MH2100",
      semester: "Y2S1",
      identity: "/synthetic/Modules/Y2S1/MH2100",
    },
    inventory,
    findings,
    observedAt,
    contractVersion,
  });
}
