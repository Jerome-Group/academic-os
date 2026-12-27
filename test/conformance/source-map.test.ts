import assert from "node:assert/strict";
import { it } from "node:test";

import { academicName, sittingYear } from "../../src/contract/academic-name.js";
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

it("preserves exact final editions and refuses inconsistent or duplicate bindings", () => {
  const prefix = "30 Assessments/40 Finals/";
  const bare = {
    questions: `${prefix}XX1234_XX4321_Final_2025_Questions.pdf`,
    academic_year: "2024-2025",
  };
  const range = {
    questions: `${prefix}XX1234_Final_2019_2020_Xx4321_Questions.pdf`,
    academic_year: "2019-2020",
  };
  const read = (finals: unknown) =>
    readSourceMap(JSON.stringify({ units: [], finals }));
  const valid = read([bare, range]);
  assert.ok(valid.kind === "valid", valid.finding.evidence);
  assert.deepEqual(valid.document.finals, [bare, range]);
  assert.deepEqual(valid.units, []);
  for (const [invalid, message] of [
    [{}, /finals must be a sequence/u],
    [[null], /must be a mapping/u],
    [[{ ...bare, role: "questions" }], /unknown field "role"/u],
    [[{ ...bare, academic_year: undefined }], /academic_year must be/u],
    [[{ ...bare, semester: 3 }], /Semester must be/u],
    [[{ ...bare, semester: 1 }], /academic_year must be/u],
    [[{ ...bare, academic_year: "24-25" }], /academic_year must be/u],
    [[{ ...bare, academic_year: "2023-2025" }], /academic_year must be/u],
    [[{ ...bare, academic_year: "2023-2024" }], /academic_year must be/u],
    [
      [{ ...bare, questions: `./${bare.questions}` }],
      /exact flat final questions path/u,
    ],
    [
      [{ ...bare, questions: `${prefix}../${bare.questions}` }],
      /exact flat final questions path/u,
    ],
    [
      [
        {
          ...bare,
          questions: bare.questions.replace("Questions", "Solutions"),
        },
      ],
      /exact flat final questions path/u,
    ],
    [[{ ...range, academic_year: "2020-2021" }], /academic_year must be/u],
    [
      [
        {
          ...range,
          questions: range.questions.replace("2019_2020", "2019-2020"),
          academic_year: "2020-2021",
        },
      ],
      /academic_year must be/u,
    ],
    [[bare, bare], /Duplicate final edition/u],
    [
      [bare, { ...bare, academic_year: "2025-2026" }],
      /Conflicting final edition/u,
    ],
  ] as const) {
    const result = read(invalid);
    assert.equal(result.kind, "invalid");
    assert.match(result.finding.evidence, message);
  }
});

it("name every activity by the printed year or the paper's own semester", () => {
  const offering = { academicYear: "2025-2026", semester: 2 };
  assert.deepEqual(
    academicName("XX1234", "XX4321 Final Review", sittingYear(offering)),
    {
      title: "XX1234 2026 Final (XX4321) Review",
      stem: "XX1234_Final_2026_XX4321_Review",
    },
  );
  for (const label of [
    "25/26",
    "AY2025/26",
    "2025 – 2026",
    "2025_2026",
    "AY 25—26",
  ]) {
    assert.equal(sittingYear(offering, label, 1), "2025");
    assert.equal(sittingYear(offering, label, 2), "2026");
  }
  assert.equal(sittingYear(offering, "2025"), "2025");
  assert.equal(sittingYear(offering, "AY2026", 1), "2026");
  assert.equal(sittingYear(offering, "99/00", 2), "2000");
  assert.throws(() => sittingYear(offering, "25/26"), /S1 or S2/u);
  for (const invalid of [
    "25/27",
    "2025/2024",
    "2025-2026-2027",
    "2025-01-10",
  ]) {
    assert.throws(() => sittingYear(offering, invalid, 1), /consecutive/u);
  }
});
