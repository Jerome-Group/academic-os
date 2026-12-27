const fullYear = /^[1-9][0-9]{3}$/u;

export function isAcademicYear(value: string) {
  return (
    /^[1-9][0-9]{3}-[1-9][0-9]{3}$/u.test(value) &&
    Number(value.slice(5)) === Number(value.slice(0, 4)) + 1
  );
}

export function sittingYear(
  offering: { academicYear: string; semester: number | "unknown" },
  value?: string,
  semester = value === undefined ? offering.semester : undefined,
): string {
  const printed = (value ?? offering.academicYear)
    .trim()
    .replace(/^AY\s*/iu, "");
  if (fullYear.test(printed)) return printed;
  const pair = /^(\d{2}|\d{4})\s*[-/–—−_]\s*(\d{2}|\d{4})$/u.exec(printed);
  if (!pair || (semester !== 1 && semester !== 2))
    throw new Error(
      "Supply a printed year or consecutive academic years and S1 or S2.",
    );
  const [, first = "", second = ""] = pair;
  const anchor = Number(offering.academicYear.slice(0, 4));
  const start =
    first.length === 4
      ? Number(first)
      : second.length === 4
        ? Number(second) - 1
        : Math.round((anchor - Number(first)) / 100) * 100 + Number(first);
  const end = start + 1;
  if (
    !fullYear.test(String(start)) ||
    !fullYear.test(String(end)) ||
    !String(start).endsWith(first) ||
    !String(end).endsWith(second)
  )
    throw new Error("The printed academic years must be consecutive.");
  return String(semester === 1 ? start : end);
}

export function finalTitle(
  module: string,
  year: string,
  qualifier: string,
  alias?: string,
) {
  return [module, year, qualifier, "Final", alias ? `(${alias})` : ""]
    .filter(Boolean)
    .join(" ");
}

export function academicName(module: string, label: string, year: string) {
  const words = label.trim().split(/[\s_]+/u);
  const course = /^[A-Z]{2,4}\d{4}[A-Z]?$/iu;
  const code = course.test(words[0] ?? "")
    ? words.shift()?.toUpperCase()
    : undefined;
  if (
    !words.some((word) => /^[A-Z]/u.test(word)) ||
    words.some(
      (word) =>
        course.test(word) || !/^(?:[A-Z][A-Za-z0-9]*|\d{1,2})$/u.test(word),
    )
  )
    throw new Error(
      "Use the activity label without a year, e.g. Test 1 or Final.",
    );
  const alias = code && code !== module ? code : undefined;
  const final = words[0] === "Final";
  const review = final && words.at(-1) === "Review";
  if (review) words.pop();
  const tokens = words.map((word) => (/^\d$/u.test(word) ? `0${word}` : word));
  const parts = final ? ["Final", year, ...tokens.slice(1)] : [...tokens, year];
  const title = final
    ? finalTitle(module, year, words.slice(1).join(" "), alias)
    : [module, ...words, year].join(" ") + (alias ? ` (${alias})` : "");
  return {
    title: review ? `${title} Review` : title,
    stem: [module, ...parts, alias, review ? "Review" : ""]
      .filter(Boolean)
      .join("_"),
  };
}
