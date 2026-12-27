import { isAcademicYear, sittingYear } from "./academic-name.js";

export const finalAssessmentDirectory = "30 Assessments/40 Finals";
const finalPrefix = `${finalAssessmentDirectory}/`;
const course = "[A-Z]{2,}[0-9]{3,}[A-Z]?";
const filename = new RegExp(
  `^((?:${course}_)+)Final_(\\d{4})(?:([-_])(\\d{4}))?(?:_([A-Za-z0-9_-]+))?_Questions\\.pdf$`,
  "u",
);
const historicCode = new RegExp(`^${course}$`, "iu");
const title = new RegExp(
  `^(${course}) (\\d{2}|\\d{4})(?:[/–—-](\\d{2}|\\d{4}))?(?: (.+))?$`,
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
  const identifiers = codes.slice(0, -1).split("_");
  const qualifiers = suffix ? suffix.split("_") : [];
  const alias = qualifiers.at(-1);
  if (alias && historicCode.test(alias)) {
    identifiers.push(alias.toUpperCase());
    qualifiers.pop();
  }
  return {
    codes: identifiers,
    firstYear,
    secondYear,
    selfDescribing: separator === "-",
    qualifier: qualifiers.join(" "),
  };
}

export function finalAcademicYears(
  paper: NonNullable<ReturnType<typeof parseFinalQuestionsPath>>,
  academicYear?: string,
  semester?: number,
) {
  const { firstYear, secondYear, selfDescribing } = paper;
  const edition =
    academicYear ?? (selfDescribing ? `${firstYear}-${secondYear}` : undefined);
  if (!edition || !isAcademicYear(edition)) return undefined;
  const startYear = edition.slice(0, 4);
  const endYear = edition.slice(5);
  if (
    secondYear
      ? firstYear !== startYear || secondYear !== endYear
      : firstYear !== startYear && firstYear !== endYear
  )
    return undefined;
  const qualified = /(?:^| )Semester 0?([12])(?:$| )/iu.exec(paper.qualifier);
  const term = qualified ? Number(qualified[1]) : semester;
  if (semester !== undefined && semester !== term) return undefined;
  const year = term
    ? sittingYear({ academicYear: edition, semester: term })
    : undefined;
  if (year && !secondYear && firstYear !== year) return undefined;
  return { startYear, endYear, year: secondYear ? year : firstYear };
}

export type IssuedFinal = {
  codes: readonly string[];
  startYear: string;
  endYear: string;
  year?: string | undefined;
  qualifier: string;
};

function parseFinalTitle(name: string) {
  const text = name.replace(/\s+/gu, " ");
  const tag = /\s\(([^()]+)\)$/u.exec(text);
  const alias = tag?.[1]?.toUpperCase();
  if (alias && !historicCode.test(alias)) return undefined;
  const current = title.exec(tag ? text.slice(0, tag.index) : text);
  if (current) {
    const [, code = "", start = "", end, qualifier] = current;
    if (!end && start.length !== 4) return undefined;
    if (!tag && qualifier && historicCode.test(qualifier)) {
      return {
        code: code.toUpperCase(),
        start,
        end,
        qualifier: undefined,
        alias: qualifier.toUpperCase(),
      };
    }
    return { code: code.toUpperCase(), start, end, qualifier, alias };
  }
  const legacy = legacyTitle.exec(text);
  if (legacy) {
    const [, start = "", end = "", code = ""] = legacy;
    return {
      code: code.toUpperCase(),
      start,
      end,
      qualifier: undefined,
      alias: undefined,
    };
  }
}

const finalEnding =
  /\s+Final(?:\s+(Review))?(?:(\s+\([^()]+\))(?:\s+(Review))?)?$/iu;

export function hasFinalLabel(title: string) {
  return finalEnding.test(title.trim());
}

export function parseFinalStudyRequest(request: string): {
  name: string;
  mode: "review" | "attempt";
} {
  const input = request.trim();
  const ending = finalEnding.exec(input);
  return {
    name: input.replace(/^review\s+/iu, "").replace(finalEnding, "$2"),
    mode:
      /^review\s/iu.test(input) || ending?.[1] || ending?.[3]
        ? "review"
        : "attempt",
  };
}

export function isNamedFinal(target: string): boolean {
  if (target.startsWith(finalPrefix) || hasFinalLabel(target)) return true;
  const parsed = parseFinalTitle(parseFinalStudyRequest(target).name);
  return (
    parsed !== undefined &&
    (parsed.end !== undefined ||
      !/^(?:Test|Quiz|Midterm|Tutorial|Assignment)\b/iu.test(
        parsed.qualifier ?? "",
      ))
  );
}

export function matchesFinalTitle(
  name: string,
  paper: IssuedFinal,
  exactQualifier = false,
): boolean {
  const parsed = parseFinalTitle(name);
  if (!parsed) return false;
  const { code, start, end, qualifier, alias } = parsed;
  return (
    paper.codes.includes(code) &&
    (!alias ||
      (code === paper.codes[0] && paper.codes.slice(1).includes(alias))) &&
    (end
      ? paper.startYear.endsWith(start) && paper.endYear.endsWith(end)
      : paper.year === start) &&
    ((qualifier === undefined && !exactQualifier) ||
      paper.qualifier.toLowerCase() === (qualifier ?? "").toLowerCase())
  );
}
