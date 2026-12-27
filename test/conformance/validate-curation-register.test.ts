import assert from "node:assert/strict";
import { test } from "node:test";
import { sha256 } from "../../src/checksum.js";
import {
  moduleDecisions,
  validateCurationRegister,
} from "../../src/conformance/validate-curation-register.js";
import { editionKey } from "../../src/imports/records.js";
import {
  recordBehaviorEvidence,
  recordFindingEvidence,
} from "../support/rule-evidence.js";

const siteId = sha256("one");
function issue(content: string, copy = true) {
  const digest = sha256(content);
  const identity = {
    sourceIdentity: sha256("stable"),
    version: digest,
    sha256: digest,
  };
  return {
    schema_version: 4,
    siteId,
    ...identity,
    attempt: "00000000-0000-4000-8000-000000000001",
    edition: editionKey(siteId, identity),
    timestamp: "2026-08-11T12:00:00.000Z",
    kind: "attachment",
    relativePath: "03 Teaching/01 lecture.pdf",
    decision: copy ? "curated" : "source-only",
    evidence: "Issued course material.",
    ...(copy
      ? {
          placement: {
            destination:
              "10 Learning Materials/10 Lecture Materials/AB1234_Lecture_01_" +
              content +
              ".pdf",
            role: content === "Clean" ? "lecture" : "annotated",
            section: "lectures",
            units: ["Unit 1"],
            block: "",
            locator: "Full lecture",
          },
        }
      : {}),
  };
}
function lines(...items: unknown[]) {
  return items.map((row) => JSON.stringify(row) + "\n").join("");
}
test("preserves checked history and verifies edition identities, including the last line", () => {
  const old = lines(
    { schema_version: 1, source_path: "Retained evaluation" },
    { schema_version: 3, decision: "source-only" },
  );
  const checkpoint = lines({ schema_version: 4, history_sha256: sha256(old) });
  const row = issue("Clean");
  const source = old + checkpoint + lines(row);
  const valid = validateCurationRegister(source);
  assert.equal(valid.status, "pass");
  recordFindingEvidence([valid], "pass", "MF-CURATION-001");
  for (const changed of [
    old,
    checkpoint,
    source.replace("Retained", "Edited"),
    source.replace("2026-08", "2026-17"),
    source + lines(row),
    lines({ ...row, sha256: sha256("other") }),
    lines({ ...row, placement: undefined }),
    lines({ ...row, attempt: null }),
    lines({ ...row, decision: "notice" }),
    lines({
      ...row,
      placement: { ...row.placement, destination: "../escape.pdf" },
    }),
  ]) {
    assert.equal(validateCurationRegister(changed).status, "fail", changed);
  }
  assert.equal(
    moduleDecisions(source.trimEnd()).get(row.edition)?.sha256,
    row.sha256,
  );
});
test("retains distinct clean and marked copies, and permits one explicit promotion of a retained edition", () => {
  const clean = issue("Clean"),
    marked = issue("Annotated");
  const original = lines(issue("Clean", false));
  const promoted = original + lines(clean, marked);
  const rows = [...moduleDecisions(promoted).values()];
  recordBehaviorEvidence("MF-CURATION-003", () =>
    assert.deepEqual(
      rows.map((r) => r.placement?.role),
      ["lecture", "annotated"],
    ),
  );
  recordBehaviorEvidence("MF-CURATION-004", () =>
    assert.deepEqual(
      rows.map((r) => r.sha256),
      [clean.sha256, marked.sha256],
    ),
  );
  assert.throws(
    () => moduleDecisions(promoted + original),
    /Duplicate edition/u,
  );
  assert.throws(
    () => moduleDecisions(original + original),
    /Duplicate edition/u,
  );
});

test("a name correction replays at the same edition without rewriting its original receipt", () => {
  const row = issue("2025-2026");
  const from = row.placement?.destination;
  assert.ok(from);
  const to = from.replace("2025-2026", "2025");
  const event = {
    schema_version: 4,
    edition: row.edition,
    timestamp: "2026-10-12T03:04:05Z",
    rename: { from, to, sha256: row.sha256 },
  };
  const current = moduleDecisions(lines(row, event));
  assert.deepEqual(
    [...current.values()],
    [{ ...row, placement: { ...row.placement, destination: to } }],
  );
  for (const invalid of [
    { sha256: sha256("different") },
    { from: to },
    { to: to.replace("AB1234", "XY5678") },
    { to: `90 Resources/${to.split("/").at(-1)}` },
    { to: to.replace(".pdf", ".txt") },
    { block: { from: "Other", to: "Lecture 01" } },
  ]) {
    assert.throws(
      () =>
        moduleDecisions(
          lines(row, { ...event, rename: { ...event.rename, ...invalid } }),
        ),
      /Curation rename/u,
    );
  }
  assert.throws(
    () => moduleDecisions(lines(row, event, event)),
    /Curation rename/u,
  );
});
