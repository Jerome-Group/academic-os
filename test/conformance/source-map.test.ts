import assert from "node:assert/strict";
import { it } from "node:test";

import { readSourceMap } from "../../src/conformance/source-map.js";
import {
  collidingSourceMaps,
  identityUnit,
  nativeObjectSourceMap,
  nativeObjectUnits,
  orderedSourceMap,
  orderedUnits,
} from "../fixtures/source-map-identity.js";

it("returns Source Map payloads in array order", () => {
  for (const [source, expected] of [
    [orderedSourceMap, orderedUnits],
    [nativeObjectSourceMap, nativeObjectUnits],
    [
      JSON.stringify({
        units: [
          { unit: "__proto__", source: identityUnit("first") },
          { unit: "constructor", source: identityUnit("second") },
        ],
      }),
      [
        ["__proto__", "first"],
        ["constructor", "second"],
      ],
    ],
  ] as const) {
    const read = readSourceMap(source);
    assert.ok(read.kind === "valid", read.finding.evidence);
    assert.deepEqual(
      read.units.map(({ unit, source }) => [unit, source.topics[0]]),
      expected,
    );
    assert.deepEqual(read.units, JSON.parse(source).units);
  }
});

it("returns no domain value for duplicate unit names, duplicate object keys or invalid units", () => {
  for (const source of [
    ...collidingSourceMaps,
    '{"units":[{"unit":"First","source":null}]}',
    '{"units":[{"unit":1,"source":{}}]}',
    '{"units":[{"unit":"First","extra":{}}]}',
    '{"units":{}}',
  ]) {
    const read = readSourceMap(source);
    assert.equal(read.kind, "invalid", source);
    assert.equal(read.finding.status, "fail");
    assert.ok(!("units" in read));
  }
});

const emptyUnit = { topics: [], lectures: [], textbook: [], tutorials: [] };
const exerciseSet = {
  block: "Review Part I",
  exercises: "Questions 1-10",
  units: ["One", "Two"],
  sources: [
    {
      file: "30 Assessments/40 Finals/Review.pdf",
      locator: "Questions 1-10",
      role: "questions",
    },
  ],
};

it("validates module exercise scope and allows absent exercise sets", () => {
  const units = ["One", "Two"].map((unit) => ({ unit, source: emptyUnit }));
  const read = readSourceMap(
    JSON.stringify({ units, exercise_sets: [exerciseSet] }),
  );
  assert.ok(read.kind === "valid");
  assert.deepEqual(read.exerciseSets, [exerciseSet]);
  for (const invalid of [
    { ...exerciseSet, units: ["One", "One"] },
    { ...exerciseSet, units: ["Other"] },
    { ...exerciseSet, units: undefined },
    { ...exerciseSet, block: "../escape" },
    { ...exerciseSet, block: "records" },
    {
      ...exerciseSet,
      sources: [{ ...exerciseSet.sources[0], file: "../outside.pdf" }],
    },
  ]) {
    assert.equal(
      readSourceMap(JSON.stringify({ units, exercise_sets: [invalid] })).kind,
      "invalid",
    );
  }
  const empty = readSourceMap('{"units":[]}');
  assert.ok(empty.kind === "valid");
  assert.deepEqual(empty.exerciseSets, []);
});

it("accepts dot-prefixed unit paths and requires canonical exercise source paths", () => {
  const units = ["One", "Two"].map((unit) => ({
    unit,
    source: { ...emptyUnit, lectures: ["./notes.pdf"] },
  }));
  assert.equal(readSourceMap(JSON.stringify({ units })).kind, "valid");
  assert.equal(
    readSourceMap(
      JSON.stringify({
        units,
        exercise_sets: [
          {
            ...exerciseSet,
            sources: [{ ...exerciseSet.sources[0], file: "./notes.pdf" }],
          },
        ],
      }),
    ).kind,
    "invalid",
  );
});
