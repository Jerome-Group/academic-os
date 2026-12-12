export function identityUnit(label: string) {
  return {
    topics: [label],
    lectures: [`${label}.md`],
    textbook: [],
    tutorials: [
      {
        block: label,
        exercises: `${label}-exercises`,
        sources: [
          {
            file: `${label}-tutorial.md`,
            locator: `${label}-locator`,
            role: `${label}-role`,
            missing: [`${label}-missing`],
          },
        ],
      },
    ],
  };
}

export const collidingSourceMaps = [
  JSON.stringify({
    units: [
      { unit: "1", source: identityUnit("first") },
      { unit: "1", source: identityUnit("second") },
    ],
  }),
  '{"units":[],"units":[]}',
  '{"units":[{"unit":"first","unit":"second","source":{}}]}',
] as const;

export const orderedUnits = [
  ["Stage B", "first"],
  ["2", "second"],
  ["1", "third"],
  ["01", "fourth"],
  ["Stage C", "fifth"],
  ["first", "sixth"],
  ["Repeat", "first"],
] as const;

export const orderedSourceMap = JSON.stringify({
  units: orderedUnits.map(([unit, label]) => ({
    unit,
    source: identityUnit(label),
  })),
});

export const nativeObjectUnits = [
  ["Day One", "alpha"],
  ["Day Two", "beta"],
] as const;

export const nativeObjectSourceMap = JSON.stringify({
  units: nativeObjectUnits.map(([unit, label], index) => ({
    unit,
    source: {
      ...identityUnit(label),
      historical_reference: [`${label}-history.md`],
      teaching_weeks: [index + 1],
      tutorials: [
        { ...identityUnit(label).tutorials[0], block: `${label}-block` },
      ],
      supplementary_materials: [`${label}-supplement.md`],
      textbook: [`${label}-textbook.md`],
      practice_tests: [`${label}-practice.md`],
      past_papers: [`${label}-past.md`],
    },
  })),
});

export const completeCategories = [
  ["historical_reference", "history"],
  ["tutorials", "tutorial"],
  ["lectures", ""],
  ["supplementary_materials", "supplement"],
  ["textbook", "textbook"],
  ["practice_tests", "practice"],
  ["past_papers", "past"],
] as const;

export const nativeObjectPaths = nativeObjectUnits.flatMap(([, label]) =>
  completeCategories.map(([, suffix]) =>
    suffix === "" ? `${label}.md` : `${label}-${suffix}.md`,
  ),
);

export const nativeObjectCandidates = nativeObjectUnits.flatMap(
  ([unit, label]) =>
    completeCategories.map(([role, suffix]) => ({
      unit,
      topics: [label],
      path: suffix === "" ? `${label}.md` : `${label}-${suffix}.md`,
      locator: role === "tutorials" ? `${label}-locator` : "whole file",
      role: role === "tutorials" ? `${label}-role` : role,
      missing: role === "tutorials" ? [`${label}-missing`] : [],
    })),
);

export const nativeObjectLearningUnits = nativeObjectUnits.map(
  ([unit, label], index) => {
    const reference = (category: string, suffix: string) => [
      {
        category,
        file: suffix === "" ? `${label}.md` : `${label}-${suffix}.md`,
        availability: "available",
      },
    ];
    return {
      unit,
      topics: [label],
      teachingWeeks: [index + 1],
      lectures: reference("lectures", ""),
      textbook: reference("textbook", "textbook"),
      tutorials: [
        {
          kind: "block",
          block: `${label}-block`,
          exercises: `${label}-exercises`,
          sources: [
            {
              ...reference("tutorials", "tutorial")[0],
              locator: `${label}-locator`,
              role: `${label}-role`,
              declaredMissing: [`${label}-missing`],
            },
          ],
        },
      ],
      supplementaryMaterials: reference(
        "supplementary_materials",
        "supplement",
      ),
      pastPapers: reference("past_papers", "past"),
      practiceTests: reference("practice_tests", "practice"),
      historicalReference: reference("historical_reference", "history"),
      status: "gaps",
    };
  },
);
