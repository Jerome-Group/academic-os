import { lstat, readdir, realpath } from "node:fs/promises";
import { join, posix } from "node:path";
import { finalTitle } from "../contract/academic-name.js";
import { moduleControlPaths } from "../conformance/control-paths.js";
import {
  readSourceMap,
  type SourceMapDocument,
} from "../conformance/source-map.js";
import {
  finalAcademicYears,
  finalAssessmentDirectory,
  hasFinalLabel,
  type IssuedFinal,
  isNamedFinal,
  matchesFinalTitle,
  parseFinalQuestionsPath,
  parseFinalStudyRequest,
} from "../contract/final-paper-identity.js";
import { hashMaterializedSource } from "../mounted/hash-materialized-source.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { OperationalError } from "../operational-error.js";

export { finalAssessmentDirectory, parseFinalStudyRequest };

export interface FinalPaper extends IssuedFinal {
  title: string;
  questions: string;
  solutions: string | null;
}

export async function readFinalPapers(
  root: string,
  module: string,
  knownEditions?: NonNullable<SourceMapDocument["finals"]>,
): Promise<FinalPaper[]> {
  for (const folder of ["30 Assessments", finalAssessmentDirectory]) {
    const path = join(root, folder);
    if (!(await lstat(path)).isDirectory() || (await realpath(path)) !== path)
      throw new OperationalError(
        "invalid-target",
        "Finals must be an ordinary directory inside the Module.",
      );
  }
  const names = new Set(await readdir(join(root, finalAssessmentDirectory)));
  const files = [...names].sort().flatMap((name) => {
    const questions = `${finalAssessmentDirectory}/${name}`;
    const parsed = parseFinalQuestionsPath(questions);
    return parsed?.codes[0] === module ? [{ name, questions, parsed }] : [];
  });
  const editions = new Map(
    (knownEditions ?? (await readFinalEditions(root)))?.map((entry) => [
      entry.questions,
      entry,
    ]),
  );
  return files.flatMap(({ name, questions, parsed }) => {
    const source = editions.get(questions);
    const years = finalAcademicYears(
      parsed,
      source?.academic_year,
      source?.semester,
    );
    if (!years) return [];
    const { startYear, endYear } = years;
    const { codes, qualifier } = parsed;
    const dated = years.year ?? `${startYear.slice(-2)}/${endYear.slice(-2)}`;
    const title = finalTitle(
      module,
      dated,
      qualifier,
      years.year ? codes[1] : undefined,
    );
    const solutions = name.replace(/_Questions\.pdf$/u, "_Solutions.pdf");
    return [
      {
        title,
        codes,
        ...years,
        qualifier,
        questions,
        solutions: names.has(solutions)
          ? `${finalAssessmentDirectory}/${solutions}`
          : null,
      },
    ];
  });
}

async function readFinalEditions(root: string) {
  const path = moduleControlPaths.sourceMap;
  if (!(await optionalLstat(join(root, path)))) return undefined;
  const map = readSourceMap(
    await readSafeFile(root, path.split("/"), "Source Map"),
  );
  if (map.kind !== "valid")
    throw new OperationalError("invalid-target", map.finding.evidence);
  return map.document.finals;
}

function finalCandidates(
  papers: readonly FinalPaper[],
  name: string,
): FinalPaper[] {
  const path = papers.filter((paper) => paper.questions === name);
  if (path.length) return path;
  return papers.filter((paper) => matchesFinalTitle(name, paper));
}

export function matchFinalPapers(papers: readonly FinalPaper[], name: string) {
  const matches = finalCandidates(papers, name);
  const exact = matches.filter(
    (paper) =>
      paper.year &&
      parseFinalStudyRequest(paper.title).name.toUpperCase() ===
        name.toUpperCase(),
  );
  return exact.length > 0 &&
    matches.every((paper) => exact.includes(paper) || paper.codes.length > 1)
    ? exact
    : matches;
}

export function selectFinalPaper(
  finals: readonly FinalPaper[],
  target: string,
  citations: readonly string[],
) {
  const issued = finals.filter((paper) => citations.includes(paper.questions));
  const resolve = issued.length ? finalCandidates : matchFinalPapers;
  const named = resolve(finals, parseFinalStudyRequest(target).name);
  const candidates =
    issued.length > 0
      ? issued.filter(
          (paper) =>
            named.includes(paper) ||
            (named.length === 0 && !isNamedFinal(target)),
        )
      : named;
  const paper = candidates.length === 1 ? candidates[0] : undefined;
  return { issued, paper };
}

export function classifyFinalTask(
  papers: readonly FinalPaper[],
  paper: FinalPaper,
  title: string,
  assessment: string | undefined,
): {
  mode: ReturnType<typeof parseFinalStudyRequest>["mode"];
  match: "matched" | "ambiguous" | "unlabeled" | "conflict" | "unrelated";
} {
  const { name, mode } = parseFinalStudyRequest(title);
  const matches = hasFinalLabel(title) ? finalCandidates(papers, name) : [];
  if (matches.includes(paper)) {
    if (assessment === paper.questions) return { mode, match: "matched" };
    if (assessment !== undefined) return { mode, match: "conflict" };
    return { mode, match: matches.length === 1 ? "matched" : "ambiguous" };
  }
  if (assessment === paper.questions)
    return { mode, match: matches.length > 0 ? "conflict" : "unlabeled" };
  return { mode, match: "unrelated" };
}

export function acceptsFinalAttemptTask(
  selection: ReturnType<typeof classifyFinalTask>,
): boolean {
  return selection.mode === "attempt" && selection.match === "matched";
}

export function acceptsFinalReviewTask(
  selection: ReturnType<typeof classifyFinalTask>,
  exactPaper: boolean,
): boolean {
  return (
    selection.mode === "review" &&
    (selection.match === "matched" ||
      (selection.match === "ambiguous" && exactPaper))
  );
}

export function finalPaperWorkFolders(paper: FinalPaper): string[] {
  return [
    posix.basename(paper.questions, "_Questions.pdf"),
    paper.title.replace("/", "-"),
  ];
}

export async function verifyFinalSources(root: string, paper: FinalPaper) {
  return {
    questions: {
      file: paper.questions,
      ...(await hashMaterializedSource(root, paper.questions)),
    },
    solutions:
      paper.solutions === null
        ? null
        : {
            file: paper.solutions,
            ...(await hashMaterializedSource(root, paper.solutions)),
          },
  };
}
