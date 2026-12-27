export const finalAssessmentDirectory = "30 Assessments/40 Finals";
const finalPrefix = `${finalAssessmentDirectory}/`;
const course = "[A-Z]{2,}[0-9]{3,}[A-Z]?";
const filename = new RegExp(
  `^((?:${course}_)+)Final_(\\d{4})(?:([-_])(\\d{4}))?(?:_([A-Za-z0-9_-]+))?_Questions\\.pdf$`,
  "u",
);
const title = new RegExp(
  `^(${course}) (\\d{2}|\\d{4})/(\\d{2}|\\d{4})(?: (.+))?$`,
  "iu",
);
const legacyTitle = new RegExp(
  `^AY(\\d{2}|\\d{4})[-/](\\d{2}|\\d{4}) (${course})$`,
  "iu",
);

export function parseFinalQuestionsPath(path: string) {
  if (!path.startsWith(finalPrefix)) return undefined;
  const match = filename.exec(path.slice(finalPrefix.length));
  if (!match) return undefined;
  const [, codes = "", firstYear = "", separator, secondYear, suffix = ""] =
    match;
  return {
    codes: codes.slice(0, -1).split("_"),
    firstYear,
    secondYear,
    canonical: separator === "-",
    qualifier: suffix.replaceAll("_", " "),
  };
}

export function finalAcademicYears(
  paper: NonNullable<ReturnType<typeof parseFinalQuestionsPath>>,
  academicYear?: string,
) {
  const { firstYear, secondYear, canonical } = paper;
  const edition =
    academicYear ?? (canonical ? `${firstYear}-${secondYear}` : undefined);
  const years = edition && /^(\d{4})-(\d{4})$/u.exec(edition);
  if (!years) return undefined;
  const [, startYear = "", endYear = ""] = years;
  if (
    Number(endYear) !== Number(startYear) + 1 ||
    (secondYear
      ? firstYear !== startYear || secondYear !== endYear
      : firstYear !== startYear && firstYear !== endYear)
  )
    return undefined;
  return { startYear, endYear };
}

export type IssuedFinal = {
  codes: readonly string[];
  startYear: string;
  endYear: string;
  qualifier: string;
};

function parseFinalTitle(name: string) {
  const text = name.replace(/\s+/gu, " ");
  const current = title.exec(text);
  if (current) {
    const [, code = "", start = "", end = "", qualifier] = current;
    return { code: code.toUpperCase(), start, end, qualifier };
  }
  const legacy = legacyTitle.exec(text);
  if (legacy) {
    const [, start = "", end = "", code = ""] = legacy;
    return { code: code.toUpperCase(), start, end, qualifier: undefined };
  }
}

export function parseFinalStudyRequest(request: string): {
  name: string;
  mode: "review" | "attempt";
} {
  const input = request.trim();
  return {
    name: input
      .replace(/^review\s+/iu, "")
      .replace(/\s+Final(?:\s+Review)?$/iu, ""),
    mode: /^review\s|\sFinal\s+Review$/iu.test(input) ? "review" : "attempt",
  };
}

export function isNamedFinal(target: string): boolean {
  return (
    target.startsWith(finalPrefix) ||
    /\sFinal(?:\s+Review)?$/iu.test(target.trim()) ||
    parseFinalTitle(parseFinalStudyRequest(target).name) !== undefined
  );
}

export function matchesFinalTitle(
  name: string,
  paper: IssuedFinal,
  exactQualifier = false,
): boolean {
  const parsed = parseFinalTitle(name);
  if (!parsed) return false;
  const { code, start, end, qualifier } = parsed;
  return (
    paper.codes.includes(code) &&
    paper.startYear.endsWith(start) &&
    paper.endYear.endsWith(end) &&
    ((qualifier === undefined && !exactQualifier) ||
      paper.qualifier.toLowerCase() === (qualifier ?? "").toLowerCase())
  );
}
