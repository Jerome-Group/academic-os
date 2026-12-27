import {
  finalAcademicYears,
  type IssuedFinal,
  isNamedFinal,
  matchesFinalTitle,
  parseFinalQuestionsPath,
  parseFinalStudyRequest,
} from "./final-paper-identity.js";

export function numberedRecordId(name: string): string | undefined {
  return /^(\d+)-[^/]+\.md$/iu.exec(name)?.[1];
}

export function recordNumberKey(value: string): string {
  return value.replace(/^0+(?=\d)/u, "");
}

export type RecordIdentity = {
  target?: string | undefined;
  unit?: string | undefined;
  mode?: string | undefined;
  units?: readonly string[];
  questions?: string | undefined;
  citations?: readonly string[];
};

export type PaperBinding = IssuedFinal & { questions: string };

export function recordIdentity(
  fields: Record<string, unknown>,
  pastPapers: boolean,
  papers?: readonly PaperBinding[],
): RecordIdentity {
  const text = (value: unknown) =>
    typeof value === "string" && value.trim() !== "" ? value : undefined;
  const target = text(fields.target);
  const unit = text(fields.unit);
  const unitField = fields.units ?? fields.unit;
  const units = Array.isArray(unitField)
    ? [...new Set(unitField.flatMap((value) => text(value) ?? []))]
    : unit
      ? [unit]
      : [];
  const citations =
    pastPapers && Array.isArray(fields.sources)
      ? [
          ...new Set(
            fields.sources.flatMap((source) => {
              const file =
                source && typeof source === "object" && "file" in source
                  ? source.file
                  : undefined;
              return typeof file === "string" && /_Questions\.pdf$/u.test(file)
                ? [file]
                : [];
            }),
          ),
        ]
      : [];
  return bindRecordQuestions(
    {
      target,
      unit,
      units,
      mode: text(fields.mode),
      ...(pastPapers && { citations }),
    },
    papers,
  );
}

export function bindRecordQuestions(
  identity: RecordIdentity,
  papers?: readonly PaperBinding[],
): RecordIdentity {
  const { target, citations } = identity;
  if (!citations) return identity;
  const name = target && parseFinalStudyRequest(target).name;
  const matches = citations.filter((file) => {
    const parsed = parseFinalQuestionsPath(file);
    if (!parsed) return !name || file === name;
    const paper = papers
      ? papers.find(({ questions }) => questions === file)
      : canonicalFinal(parsed);
    return (
      paper !== undefined &&
      (!name || file === name || matchesFinalTitle(name, paper, true))
    );
  });
  return {
    ...identity,
    questions: matches.length === 1 ? matches[0] : undefined,
  };
}

function canonicalFinal(
  parsed: NonNullable<ReturnType<typeof parseFinalQuestionsPath>>,
) {
  const years = finalAcademicYears(parsed);
  return years && { ...parsed, ...years };
}

export function replacementNumbers(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === "none") return [];
  const numbers = Array.isArray(value) ? value : [value];
  if (
    !numbers.every(
      (id) =>
        (typeof id === "string" || Number.isSafeInteger(id)) &&
        /^\d+$/u.test(String(id)),
    )
  )
    return undefined;
  return numbers.map((number) => recordNumberKey(String(number)));
}

export type NumberedRecord = {
  path: string;
  number: string;
  sha256?: string | undefined;
  identity: RecordIdentity;
};

export function groupNumberedRecords<T extends NumberedRecord>(records: T[]) {
  const groups = new Map<string, T[]>();
  for (const record of records.sort((a, b) => {
    const aReplica = / \(\d+\)\.md$/iu.test(a.path);
    const bReplica = / \(\d+\)\.md$/iu.test(b.path);
    return (
      Number(aReplica) - Number(bReplica) ||
      (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
    );
  })) {
    const group = groups.get(record.number) ?? [];
    if (
      record.sha256 === undefined ||
      !group.some(({ sha256 }) => sha256 === record.sha256)
    ) {
      group.push(record);
      groups.set(record.number, group);
    }
  }
  return groups;
}

function compareIdentity(a: RecordIdentity, b: RecordIdentity) {
  if (a.mode && b.mode && a.mode !== b.mode) return "different";
  const aUnits = a.units ?? [];
  const bUnits = b.units ?? [];
  if (
    aUnits.length &&
    bUnits.length &&
    (aUnits.length !== bUnits.length ||
      aUnits.some((unit) => !bUnits.includes(unit)))
  )
    return "different";
  if (a.questions && b.questions) {
    if (a.questions !== b.questions) return "different";
  } else if (a.target && b.target) {
    if (a.target !== b.target) return "different";
    if (isNamedFinal(a.target) || isNamedFinal(b.target)) return "unbound";
    const exact = a.questions ?? b.questions;
    if (
      exact &&
      !(a.citations?.includes(exact) && b.citations?.includes(exact))
    )
      return "unbound";
    if (
      !exact &&
      a.citations?.length &&
      b.citations?.length &&
      !a.citations.some((file) => b.citations?.includes(file))
    )
      return "unbound";
  } else if (aUnits.length && bUnits.length) {
    if (a.target || b.target) return "unknown";
  } else {
    return "unknown";
  }
  return a.mode === b.mode ? "same" : "unknown";
}

export function resolveRecordReplacement<T extends NumberedRecord>(
  identity: RecordIdentity,
  candidates: readonly T[],
): { predecessor: T } | { unresolved: readonly T[] } | { unrelated: true } {
  const possible = candidates.flatMap((record) => {
    const relation = compareIdentity(identity, record.identity);
    if (relation === "different") return [];
    if (
      record.identity.mode === "final-review" &&
      record.identity.questions &&
      (identity.questions !== record.identity.questions ||
        identity.mode !== record.identity.mode)
    )
      return [{ record, relation: "unbound" }];
    return [{ record, relation }];
  });
  const [match] = possible;
  if (
    match &&
    possible.length === 1 &&
    (match.relation === "same" ||
      (candidates.length === 1 && match.relation === "unknown"))
  )
    return { predecessor: match.record };
  if (candidates.length > 0 && possible.length === 0)
    return { unrelated: true };
  return { unresolved: possible.map(({ record }) => record) };
}
