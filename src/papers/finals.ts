import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import type { ValidatedDefinition } from "../conformance/validate-definition.js";
import { sittingYear } from "../contract/academic-name.js";
import { artifactHomes } from "../contract/artifact-homes.js";
import { excerpt } from "../curation/evidence.js";
import { checkDestination, record } from "../curation/records.js";
import { studyMap } from "../curation/relationships.js";
import { editionKey } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { fileStamp, type MorningIndex } from "../routine/morning-index.js";
import { type Edition, objectPath, type Paper } from "./catalog.js";
import { verifyPaper } from "./mirror.js";

const asWords = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/gu, " ")
    .trim();
function otherPaperRole(cover: string, text: string) {
  if (
    /\b(?:for (?:practice|revision)(?: purposes)? only|not (?:an? |the )?(?:(?:issued|official|actual|final) )+(?:paper|exam(?:ination)?)|model answers|worked solutions|suggested solutions|marking scheme|answer key)\b/iu.test(
      text,
    )
  )
    return true;
  if (
    /\b(?:this(?: (?:document|paper|test|exam(?:ination)?))?|the (?:document|paper|test|exam(?:ination)?)) (?:is|was|serves as) (?:an? |the )?(?:mock|practice|sample|trial|specimen|revision|mid[ -]?term)\b/iu.test(
      text,
    )
  )
    return true;
  return cover
    .split(/\r?\n/u)
    .some(
      (line) =>
        /^(?:solutions?|answers?|practice|mock|specimen)(?: (?:sheet|copy))?$/iu.test(
          asWords(line),
        ) ||
        /^(?:mock|practice|sample|trial|specimen|revision|mid ?term) (?:final )?(?:examinations?|exams?|papers?|tests?|questions?)(?: \d+)?$/iu.test(
          asWords(line),
        ),
    );
}
export function confirmsCover(
  cover: string,
  course: ValidatedDefinition,
  paper: Paper,
) {
  const text = cover.replace(/\s+/gu, " ");
  const [header = "", instructions] = text.split(
    /\bINSTRUCTIONS TO CANDIDATES\b/iu,
  );
  if (!instructions || otherPaperRole(cover, text)) return false;
  const words = asWords(header);
  const codes = new Set(words.match(/\b[A-Z]{2,4}\d{4}[A-Z]?\b/gu));
  const term = paper.semester === 1 ? "I" : "II";
  const exam = `SEMESTER ${term} EXAMINATION ${asWords(paper.academicYear ?? "")}`;
  const title = `NANYANG TECHNOLOGICAL UNIVERSITY ${exam} ${course.code} ${asWords(course.title)} `;
  const suffix = words.split(title);
  const date = /^(?:[A-Z]+ (\d{4}) )?TIME ALLOWED\b/u.exec(suffix[1] ?? "");
  return (
    !!paper.academicYear &&
    !!paper.semester &&
    codes.size === 1 &&
    codes.has(course.code) &&
    suffix.length === 2 &&
    !!date &&
    (!date[1] ||
      date[1] === sittingYear(course, paper.academicYear, paper.semester)) &&
    !/\b(?:ANSWERS?|SOLUTIONS?|PRACTICE|SAMPLE|MOCK|MIDTERM|SPECIMEN|QUIZ|MARKING|ANNOTATION)\b/u.test(
      words,
    )
  );
}
type Controls = { register: string; map: string };
export async function planFinals(input: {
  course: ValidatedDefinition;
  definition: string;
  root: string;
  shelf: string;
  directory: string;
  edition: Edition;
  index: MorningIndex;
  before: Controls;
  date: string;
}) {
  const {
    course,
    definition,
    root,
    shelf,
    directory,
    edition,
    index,
    before,
    date,
  } = input;
  const code = course.code;
  const map = studyMap(before.map);
  const rows = moduleDecisions(before.register);
  const held: { path: string; reason: string }[] = [];
  const copies: { paper: Paper; destination: string }[] = [];
  const existing: string[] = [];
  const candidates = edition.index.papers.filter((p) =>
    p.courses.includes(code),
  );
  const finals = candidates.filter(
    (p) =>
      p.type === "exam" &&
      p.courses.length === 1 &&
      p.academicYear &&
      p.semester &&
      p.academicYear < course.academicYear,
  );
  const siteId = sha256(
    JSON.stringify(["academic-os", "papers", edition.index.source]),
  );
  const destination = (p: Paper) =>
    `${artifactHomes.final}/${code}_Final_${sittingYear(course, p.academicYear ?? "", p.semester ?? undefined)}_Questions.pdf`;
  let additions = "",
    mapChanged = false;
  for (const paper of candidates) {
    try {
      if (
        ["answers", "appendix", "practice", "answer-sheet"].includes(paper.type)
      )
        continue;
      if (!finals.includes(paper) || !paper.academicYear || !paper.semester)
        throw new Error(
          "Check the course, past offering, aliases and paper type.",
        );
      const questions = destination(paper);
      if (
        finals.some(
          (other) => other !== paper && destination(other) === questions,
        )
      )
        throw new Error("Two sittings have the same destination year.");
      checkDestination(questions, code, definition);
      const path = objectPath(shelf, paper.sha256);
      const stamp = () => fileStamp(shelf, `objects/${paper.sha256}.pdf`, true);
      const confirmed = await index.observe(
        `exam/3/${paper.sha256}/${sha256(JSON.stringify([course, paper.path]))}`,
        stamp,
        async () => {
          await verifyPaper(path, paper);
          return {
            digest: paper.sha256,
            value: confirmsCover(
              await excerpt(path, directory, "exam-cover"),
              course,
              paper,
            ),
          };
        },
      );
      if (!confirmed.value || confirmed.digest !== paper.sha256)
        throw new Error(
          "Confirm the issued title, course, examination, year and semester on page 1.",
        );
      const sourceIdentity = sha256(JSON.stringify([siteId, paper.path]));
      const attachment = {
        sourceIdentity,
        sha256: paper.sha256,
        version: paper.sha256,
      };
      const id = editionKey(siteId, attachment);
      const mapped = map.finals?.find((f) => f.questions === questions);
      const target = join(root, questions);
      const present = !!(await optionalLstat(target));
      if (present) await verifyPaper(target, paper);
      if (
        mapped &&
        (mapped.academic_year !== paper.academicYear ||
          mapped.semester !== paper.semester)
      )
        throw new Error("Check the existing Source Map edition.");
      const prior = rows.get(id);
      if (prior) {
        if (
          !present ||
          !mapped ||
          prior.placement?.destination !== questions ||
          prior.relativePath !== paper.path ||
          !prior.archive
        )
          throw new Error(
            "Previously filed paper or provenance changed. Check the existing edition.",
          );
        existing.push(questions);
        continue;
      }
      if (
        [...rows.values()].some(
          (row) =>
            row.placement?.destination === questions ||
            row.sourceIdentity === sourceIdentity ||
            row.sha256 === paper.sha256,
        )
      )
        throw new Error(
          "Review the existing source or revision before changing an edition.",
        );
      if (
        map.finals?.some(
          (f) =>
            f.academic_year === paper.academicYear &&
            (!f.semester || f.semester === paper.semester) &&
            f.questions !== questions,
        )
      )
        throw new Error("Check another paper for the same sitting.");
      const claim = record.parse({
        schema_version: 4,
        siteId,
        ...attachment,
        edition: id,
        attempt: null,
        kind: "attachment",
        relativePath: paper.path,
        timestamp: date,
        decision: "curated",
        archive: { siteId, sourceIdentity, receipt: edition.digest },
        evidence: `Issued exam cover, ${code}, ${paper.academicYear}, semester ${paper.semester}. Paper archive index ${edition.number}.`,
        placement: {
          section: "past_papers",
          destination: questions,
          role: "questions",
          block: "",
          units: [],
          locator: "p. 1",
        },
      });
      if (!mapped) {
        map.finals ??= [];
        map.finals.push({
          questions,
          academic_year: paper.academicYear,
          semester: paper.semester,
        });
        mapChanged = true;
      }
      rows.set(id, claim);
      additions += `${JSON.stringify(claim)}\n`;
      copies.push({ paper, destination: questions });
    } catch (error) {
      held.push({ path: paper.path, reason: reason(error) });
    }
  }
  const after = {
    map: mapChanged ? `${JSON.stringify(map, null, 2)}\n` : before.map,
    register:
      before.register +
      (additions && before.register && !before.register.endsWith("\n")
        ? "\n"
        : "") +
      additions,
  };
  moduleDecisions(after.register);
  studyMap(after.map);
  return { held, copies, after, existing, matched: candidates.length };
}
