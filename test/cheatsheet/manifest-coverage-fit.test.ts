import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import {
  parseCheatsheetCoverage,
  parseCheatsheetManifest,
  planCheatsheetFit,
} from "../../src/cheatsheet/index.js";
import { recordBehaviorEvidence } from "../support/rule-evidence.js";

const digest = "a".repeat(64);
const folder = "10 Learning Materials/30 Personal Notes";
const support = `${folder}/support/final-aid`;
function releaseRecord(pdf = digest, review = digest) {
  return JSON.stringify({
    schema_version: 1,
    artifact: {
      id: "final-aid",
      title: "Final aid",
      scope: "Current issued syllabus",
      release_tex: `${folder}/Final Aid.tex`,
      release_pdf: `${folder}/Final Aid.pdf`,
      support,
    },
    authoring: {
      kind: "self-contained",
      path: `${folder}/Final Aid.tex`,
      sha256: digest,
    },
    constraints: {
      paper: "A4",
      pages: { exact: 2 },
      color: "monochrome",
      columns: 4,
      body_pt: { preferred: 4.2, floor: 3.9 },
    },
    sources: [
      {
        id: "issued-1",
        path: "NTULearn/assessment.pdf",
        sha256: digest,
        authority: "issued-current",
        locators: ["questions 1-4"],
      },
    ],
    coverage: `${support}/coverage.csv`,
    release: {
      tex_sha256: digest,
      pdf_sha256: pdf,
      review: { status: "passed", reviewed_pdf_sha256: review },
    },
  });
}
const manifest = releaseRecord();

describe("cheatsheet manifest and coverage", () => {
  it("parses one portable release authority and exact reviewed PDF", () => {
    const parsed = parseCheatsheetManifest(manifest);
    assert.equal(parsed.authoring.kind, "self-contained");
    assert.equal(parsed.release.review.status, "passed");
    assert.equal(parsed.constraints.bodyPt.floor, 3.9);
    recordBehaviorEvidence("MF-CHEATSHEET-002", () => {
      assert.equal(parsed.artifact.support.endsWith("support/final-aid"), true);
    });
  });

  it("publishes a color example and reads historical monochrome manifests", async () => {
    const example = await readFile(
      "skills/cheatsheet/references/manifest-example.json",
      "utf8",
    );
    assert.equal(parseCheatsheetManifest(example).constraints.color, "color");
    assert.equal(
      parseCheatsheetManifest(manifest).constraints.color,
      "monochrome",
    );
    assert.throws(
      () => parseCheatsheetManifest(manifest.replace("monochrome", "unknown")),
      /constraints.color must be color or monochrome/u,
    );
  });

  it("accepts only the current PDF review across two distinct release revisions", () => {
    const revisions = [digest, "b".repeat(64)];
    for (const pdf of revisions) {
      for (const review of revisions) {
        const candidate = releaseRecord(pdf, review);
        if (pdf === review) {
          assert.deepEqual(parseCheatsheetManifest(candidate).release.review, {
            status: "passed",
            reviewedPdfSha256: pdf,
          });
        } else {
          assert.throws(
            () => parseCheatsheetManifest(candidate),
            /exact released PDF digest/u,
          );
        }
      }
    }
  });

  it("rejects source paths outside the module", () => {
    assert.throws(
      () =>
        parseCheatsheetManifest(
          manifest.replace("NTULearn/assessment.pdf", "../private.pdf"),
        ),
      /module-relative path/u,
    );
  });

  it("tracks every required part and explains exclusions", () => {
    const parsed = parseCheatsheetCoverage({
      csv: `item_id,source_id,locator,topic_id,priority,disposition,artifact_locator,note
q1a,issued-1,question 1(a),TOP-A,required,condensed,Q1a,
extra,issued-1,appendix,TOP-A,extension,excluded,,outside scope
`,
      sourceIds: new Set(["issued-1"]),
    });
    assert.equal(parsed.length, 2);
    recordBehaviorEvidence("MF-CHEATSHEET-003", () => {
      assert.equal(parsed[0]?.priority, "required");
    });
    assert.throws(
      () =>
        parseCheatsheetCoverage({
          csv: `item_id,source_id,locator,topic_id,priority,disposition,artifact_locator,note
q1a,issued-1,question 1(a),TOP-A,required,excluded,,space
`,
          sourceIds: new Set(["issued-1"]),
        }),
      /required coverage item/u,
    );
  });
});

const constraints = {
  paper: "A4" as const,
  pages: { exact: 2 },
  color: "monochrome" as const,
  columns: 4,
  bodyPt: { preferred: 4.2, floor: 3.9 },
};
const baseMeasurements = {
  pages: 2,
  bodyPt: 4.2,
  overfullBoxes: 0,
  missingGlyphs: 0,
  unidentifiedContinuations: 0,
  internalVoidBaselines: 0,
  initialColumnUnusedMm: 0,
  finalColumnUnusedMm: 0,
};
const item = (
  id: string,
  priority: "required" | "high" | "useful" | "extension",
  disposition: "verbatim" | "condensed" | "pending",
) => ({
  id,
  sourceId: "issued-1",
  locator: id,
  topicId: "TOP-A",
  priority,
  disposition,
  ...(disposition === "pending" ? {} : { artifactLocator: id }),
});

describe("cheatsheet fitting", () => {
  it("keeps the legacy tail limit on dense double-sided sheets", () => {
    const fit = (measurements: typeof baseMeasurements) =>
      planCheatsheetFit({
        constraints: { ...constraints, mode: "dense", color: "color" },
        coverage: [item("required", "required", "condensed")],
        measurements,
      }).kind;
    assert.equal(fit({ ...baseMeasurements, pages: 1 }), "blocked");
    assert.equal(
      fit({ ...baseMeasurements, finalColumnUnusedMm: 6.1 }),
      "blocked",
    );
    assert.equal(
      fit({ ...baseMeasurements, internalVoidBaselines: 4 }),
      "blocked",
    );
    assert.equal(
      fit({ ...baseMeasurements, finalColumnUnusedMm: 6 }),
      "accept",
    );
  });

  it("matches locked dense fill at both edges, including a single-sided sheet", () => {
    const fit = (measurements: typeof baseMeasurements) =>
      planCheatsheetFit({
        constraints: { ...constraints, mode: "dense", pages: { exact: 1 } },
        coverage: [],
        measurements: { ...measurements, pages: 1 },
        denseFinals: true,
      });
    assert.equal(
      fit({
        ...baseMeasurements,
        initialColumnUnusedMm: 2,
        finalColumnUnusedMm: 2,
      }).kind,
      "accept",
    );
    for (const edge of [
      "initialColumnUnusedMm",
      "finalColumnUnusedMm",
    ] as const) {
      assert.deepEqual(fit({ ...baseMeasurements, [edge]: 4 }), {
        kind: "blocked",
        reasons: [
          "Locked dense columns allow at most 2 mm unused at either edge and three empty baselines within the body.",
        ],
      });
    }
  });

  it("allows natural open-book flow and preserves complete content at an issued cap", () => {
    const openBook = {
      ...constraints,
      mode: "open-book",
      color: "color",
      columns: 2,
      bodyPt: { preferred: 8, floor: 8 },
    } as const;
    const measurements = {
      ...baseMeasurements,
      bodyPt: 8,
      pages: 7,
      finalColumnUnusedMm: 150,
    };
    const coverage = [item("required", "required", "verbatim")];
    assert.equal(
      planCheatsheetFit({
        constraints: { ...openBook, pages: { unlimited: true } },
        coverage,
        measurements,
      }).kind,
      "accept",
    );
    assert.equal(
      planCheatsheetFit({
        constraints: { ...openBook, pages: { maximum: 6 } },
        coverage,
        measurements,
      }).kind,
      "user-choice",
    );
  });

  it("expands the strongest pending source when sparse", () => {
    assert.deepEqual(
      planCheatsheetFit({
        constraints,
        coverage: [
          item("extension", "extension", "pending"),
          item("high", "high", "pending"),
        ],
        measurements: { ...baseMeasurements, pages: 1 },
      }),
      {
        kind: "expand",
        itemId: "high",
        reason:
          "Use the highest-priority unused sourced item before adding original material.",
      },
    );
  });

  it("cuts lowest-priority optional content first on overflow", () => {
    const decision = planCheatsheetFit({
      constraints,
      coverage: [
        item("required", "required", "verbatim"),
        item("extra", "extension", "condensed"),
      ],
      measurements: { ...baseMeasurements, pages: 3 },
    });
    assert.deepEqual(decision, {
      kind: "compress",
      itemId: "extra",
      operation: "remove",
      reason:
        "The page limit is exceeded; change the lowest-priority included item first.",
    });
  });

  it("surfaces incompatible hard constraints for a user choice", () => {
    const compression = planCheatsheetFit({
      constraints,
      coverage: [item("required", "required", "verbatim")],
      measurements: { ...baseMeasurements, pages: 3 },
    });
    assert.deepEqual(compression, {
      kind: "compress",
      itemId: "required",
      operation: "condense",
      reason:
        "The page limit is exceeded; shorten this required item while retaining its conditions and reasoning.",
    });
    const fontStep = planCheatsheetFit({
      constraints,
      coverage: [item("required", "required", "condensed")],
      measurements: { ...baseMeasurements, pages: 3 },
    });
    assert.deepEqual(fontStep, {
      kind: "adjust-font",
      bodyPt: 4.1,
      reason:
        "Content compression is exhausted; measure the next native body size before changing a hard constraint.",
    });
    const decision = planCheatsheetFit({
      constraints,
      coverage: [item("required", "required", "condensed")],
      measurements: { ...baseMeasurements, pages: 3, bodyPt: 3.9 },
    });
    assert.equal(decision.kind, "user-choice");
    const belowFloor = planCheatsheetFit({
      constraints,
      coverage: [item("required", "required", "verbatim")],
      measurements: { ...baseMeasurements, bodyPt: 3.8 },
    });
    assert.equal(belowFloor.kind, "blocked");
    recordBehaviorEvidence("MF-CHEATSHEET-004", () => {
      assert.equal(decision.kind, "user-choice");
    });
  });

  it("blocks an unmet exact page constraint when expansion is exhausted", () => {
    assert.deepEqual(
      planCheatsheetFit({
        constraints,
        coverage: [item("required", "required", "condensed")],
        measurements: { ...baseMeasurements, pages: 1 },
      }),
      {
        kind: "blocked",
        reasons: [
          "Release has 1 pages; exactly 2 are required and no sourced expansion remains.",
        ],
      },
    );
  });
});
