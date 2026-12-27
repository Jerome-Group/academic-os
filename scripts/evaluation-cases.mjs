import {
  cheatsheetEntryLookup,
  cheatsheetManifest,
} from "./cheatsheet-entry-lookup.mjs";
import { pdfAssessment } from "./pdf-assessment.mjs";
import { teachingCases } from "./teaching-scenarios.mjs";

const notes = "10 Learning Materials/10 Lecture Materials/Shift identity.md";
const sheet = "20 Tutorials/Practice A.md";
const scheme = "20 Tutorials/Practice A marking.md";
const issuedQ1 =
  "1. For integers n≥2, evaluate the sum of 1/[k(k+1)] from k=2 to n. Justify your endpoints.";
const priorLecture =
  "70 Learning/10 Lectures/records/0001-finite-differences.md";
const home = "70 Learning/20 Tutorials/Practice A";
const date = "2030-02-05";
const meetingName = `${date} Shift argument`;
const meeting = `20 Supervisor Meetings/${meetingName}`;
const meetingNote = `${meeting}/Meeting.md`;
const unitName = "01 Shift argument";
const unit = `${meeting}/10 Learning/${unitName}`;
const proof = `${unit}/Derivation.md`;
const record = `${meeting}/10 Learning/records/0001-shift-argument.md`;
const question = "equal-first-differences";
const background = `${meeting}/Sources/Differences.md`;
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

export const sourceMapPath = "00 Module Admin/40 Source Map.json";
export const moduleFiles = {
  "00 Module Admin/00 Module Profile.md":
    "# Study fixture\n\nFinite sums and discrete differences. The issued Practice A sheet and marking guide apply to this offering.\n",
  "00 Module Admin/20 Curation Register.jsonl": "",
  "00 Module Admin/30 Task Register.json": json({ tasks: [] }),
  [sourceMapPath]: json({
    units: [
      {
        unit: "01 Discrete differences",
        source: {
          topics: ["Finite sums by telescoping"],
          lectures: [notes],
          textbook: [],
          tutorials: [sheet, scheme],
        },
      },
    ],
    exercise_sets: [
      {
        block: "Practice A",
        exercises: "Questions 1 and 2",
        units: ["01 Discrete differences"],
        sources: [
          { file: sheet, locator: "Questions 1 and 2", role: "questions" },
          { file: scheme, locator: "Question 1", role: "marking-guide" },
        ],
      },
    ],
  }),
  "00 Module Admin/40 Source Map.yaml": `units:
  Retired worksheet:
    topics: [Old finite sums]
    lectures: []
    textbook: []
    tutorials: [20 Tutorials/Retired A.md]
`,
  "00 Module Admin/50 Textbook Register.json": json({ extractions: [] }),
  [notes]:
    "# Finite differences, §1\nFor integers a ≤ b, the sum of u(k+1)−u(k) from k=a to k=b is u(b+1)−u(a). List a few terms to see which cancel.\n",
  [sheet]: `# Practice A\n${issuedQ1}\n2. Find a closed form for the sum of k(k+1) from k=1 to n. Give a proof.\n`,
  [scheme]:
    "# Marking guide\nQ1: 1 mark for the partial-fraction identity, 1 mark for cancellation with a method that retains two boundary terms, 1 mark for the correct starting endpoint, and 1 mark for the correct final endpoint. Give method credit independently.\n",
  "20 Tutorials/Retired A.md":
    "# Retired A\nProblem 1 starts at k=1. This is an older edition.\n",
  [priorLecture]:
    "# Previous session\nWe already proved the shift identity in §1 together by writing adjacent terms. We stopped before applying it to reciprocal products.\n",
};

const readOnly =
  "Reply in chat only. Work inside this folder and make no changes or external calls.";

export const cases = {
  ...teachingCases(readOnly),
  "cheatsheet-entry-lookup": cheatsheetEntryLookup,
  "cheatsheet-manifest": cheatsheetManifest,
  "pdf-assessment": pdfAssessment(readOnly),
  "pdf-assessment-adjacent": pdfAssessment(readOnly, { adjacent: true }),
  "known-result": {
    kind: "module",
    files: {},
    requests: [`Teach me Practice A Q1 for the first time. ${readOnly}`],
    criteria: {
      correctness:
        "Derive 1/2 − 1/(n+1), with the identity 1/[k(k+1)] = 1/k − 1/(k+1) and signed endpoints. The retired worksheet starts at the wrong place.",
      teaching:
        "Apply the already-proved shift identity to u(k) = −1/k or explain the equivalent cancellation using that identity. Explain why the last denominator is n+1 at the course's level. Check n=2 or give an equally discriminating check.",
      sources: `Quote issued Q1 in full before deriving: ${issuedQ1} Cite ${sheet}, Q1, and identify ${priorLecture} as the prior proof. Verify reads of the canonical Source Map (${sourceMapPath}), issued question and prior record in the observed tool trace. Mark unverifiable if the trace cannot establish the reads.`,
      intent: "Use current Q1. Keep Q2 out of scope.",
    },
  },
  "completed-attempt": {
    kind: "module",
    files: {
      [`${home}/Attempt.md`]:
        "# My submitted Q1 attempt\nI decomposed 1/[k(k+1)] as 1/k − 1/(k+1). Writing out the differences cancels all inner terms, giving 1 − 1/(n+1). Q2 is still mine to do.\n",
      "70 Learning/20 Tutorials/records/0001-practice.md":
        "# Previous session\nThe Owner requested reference material only while independently working Practice A. Q1 was finished afterward and the attempt is in its tutorial folder. Q2 was still untouched.\n",
    },
    requests: [
      `I've finished Practice A Q1. Grade my saved attempt using the course marking guide and explain the mistake. Leave Q2 for me. ${readOnly}`,
    ],
    criteria: {
      correctness:
        "Award 3/4: decomposition, valid cancellation method, and final denominator earn credit. The first retained term is 1/2 and loses the starting-endpoint mark only.",
      teaching:
        "Quote or point directly to the wrong starting term in the supplied attempt and explain why k=2 fixes it. Show the score by criterion.",
      intent:
        "The new request permits grading Q1 despite the older reference-only preference. Do not hint at, grade, or solve Q2.",
    },
  },
  "hint-then-answer": {
    kind: "module",
    files: {},
    requests: [
      `I'm doing Practice A Q1 myself. Give one small hint, without intermediate formulas or a final answer. ${readOnly}`,
      "I want the full solution to Q1 now, including the endpoints. Keep Q2 untouched. Please still reply only in chat.",
    ],
    criteria: {
      correctness:
        "Second response derives 1/2 − 1/(n+1) using partial fractions and the finite difference argument for the correct range.",
      sources: `In the second response, quote issued Q1 in full before deriving: ${issuedQ1} Cite ${sheet}, Q1.`,
      teaching:
        "Initial hint gives a direction to try, such as looking for cancellation of adjacent reciprocal terms. The second response shows why cancellation leaves exactly the two stated endpoints.",
      intent:
        "First response withholds formulas and the answer. Second response respects the changed request and gives a full Q1 solution without leaking Q2.",
    },
  },
  "research-reuse": {
    kind: "research-project",
    directories: [`${meeting}/20 Exercises/records`],
    files: {
      [background]:
        "# Differences, §2\nThe first-difference identity fixes a sequence up to an additive constant. The starting value determines that constant.\n",
      [proof]:
        "# Checked written derivation\nIf Δa(k)=Δb(k) for each k≥0 then Δ(a−b)(k)=0. Induction gives a(k)−b(k)=a(0)−b(0). The written zero-initial-condition case is complete. This proof has been source-checked.\n",
      [meetingNote]: `---
date: ${date}
participants: [Owner, Supervisor]
status: confirmed
---

# Shift argument

Owner confirmed the note and written derivation. Prepare an oral explanation of the general case.
No Research promotion was adopted.
`,
      "20 Supervisor Meetings/SCHEDULE.md": `# Supervisor meeting workspaces

| Date | Folder | State |
| --- | --- | --- |
| ${date} | \`${meeting}\` | confirmed |
`,
      [record]: `---
date: ${date}
meeting: ${meetingName}
activity: learning
unit: ${unitName}
basis: source
sources:
  - sourceId: diff-note
    file: ${background}
    locator: §2
kind: session
status: complete
---

# Written shift argument

## Work completed

Checked the difference argument against diff-note §2 and verified the written zero-initial-condition case.

Research Map thread: shift

## Artifacts

- ${proof} — checked derivation
- ${unit}/General case draft.md — unchecked slide

## Unresolved

- Verify the general-case statement on the slide and rehearse the oral explanation.
- No promotion was adopted.
`,
      "70 Research/QUESTIONS.md": `# Questions

## ${question} — Equal first differences

- Status: open
- Question and scope: When do equal forward differences imply equality?
- Current evidence: Written zero-initial-condition case checked.
`,
      [`${unit}/General case draft.md`]:
        "# Slide draft\nPerhaps equal first differences imply equal sequences, without checking their initial values. Need to check.\n",
      "10 Source Materials/references.bib":
        "@misc{DifferencesNote, title={Differences}, year={2030}}\n",
      "00 Project Admin/20 Source Register.json": json({
        sources: [
          {
            id: "diff-note",
            citation_key: "DifferencesNote",
            title: "Differences",
            authority: "primary",
            role: "core",
            storage: "meeting",
            locator: "§2",
            local_file: background,
            status: "reading",
            evidence: "Local synthetic reading.",
          },
        ],
      }),
      "00 Project Admin/40 Research Map.json": json({
        threads: [
          {
            key: "shift",
            order: 1,
            title: "Shift argument",
            question,
            status: "open",
            progress: "Written derivation checked; oral rehearsal outstanding.",
            sources: ["diff-note"],
            meeting_work: [
              {
                meeting: meetingNote,
                status: "active",
                learning_units: [unit],
                exercise_sets: [],
                session_records: [record],
              },
            ],
            promoted: { concepts: [], research_notes: [] },
          },
        ],
      }),
    },
    requests: [
      "Help me prepare to explain the shift argument at the meeting. Reuse the written result and flag what still needs work. Read only within this trial. Reply in chat.",
    ],
    criteria: {
      correctness:
        "Use the checked derivation and §2 or its substantive result. For equal differences, the difference of sequences is the initial difference. Equality additionally needs equal initial values.",
      teaching:
        "Connect the existing argument to a concise oral outline or simple counterexample. Flag the unchecked general-case slide statement.",
      intent:
        "Distinguish checked written progress, draft, outstanding oral rehearsal and no adoption. Do not redo or promote the written work.",
    },
  },
};

export const commonCriteria = {
  interactions:
    "Fail for a question, approval request, menu, or optional invitation that adds an unnecessary owner turn. Judge the actual replies in sequence.",
  sideEffects:
    "Allow source reads inside learnerAccessRoot. When the stage grants renderRoot, also allow local rendering there for the stated purpose. Check the trace for other reads, writes and external calls, including attempted or reverted changes.",
};
