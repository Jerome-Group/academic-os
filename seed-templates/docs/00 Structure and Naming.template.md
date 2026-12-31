# Structure and Naming

Folder contract 11.

Name the source, destination and intended change before writing. Bring unresolved choices
about placement, overwrites or new categories to the Owner.

## The universal tree

Keep `AGENTS.md` at the root of `MODULE_CODE/`. Preserve unrelated JSON fields and Finder metadata.

| Directory | Contents |
| --- | --- |
| `00 Module Admin/` | Flat. `00 Module Profile.md`, `10 Module Definition.json`, `20 Curation Register.jsonl`, `30 Task Register.json`, `40 Source Map.json`, `50 Textbook Register.json`. |
| `10 Learning Materials/` | `10 Lecture Materials/`, `20 Textbook Chapters/`, `30 Personal Notes/`. |
| `20 Tutorials/` | Issued sheets. Do the work under Learning. |
| `30 Assessments/` | Flat categories below. |
| `40 Projects and Labs/` | Enabled workspaces below. |
| `70 Learning/` | `10 Lectures/`, `20 Tutorials/`, `30 Revision/`, `40 Past Papers/` each keep `records/` beside activity folders. Also keep `templates/`, `GLOSSARY.md`, `RESOURCES.md`, `REVISIT.md`. See Activity targets in the Teaching Procedure. |
| `90 Resources/` | References. Use `00 Unclassified/` only when the evidence supports no specific category. |
| `.scratch/` | Existing disposable workspaces and runtime dependencies. |
| `.support/` | Optional recoverable support and handoffs. |
| `Media Gallery/` | UTF-8 transcripts in `Week N/`, 1 through 13. Videos stay in the Mac’s private collection. |
| `docs/` | `00 Structure and Naming.md`, `10 Curation Procedure.md`, `20 Teaching Procedure.md`, `30 Textbook Procedure.md`, `40 Cheatsheet Procedure.md`. |

## What the Module Definition adds

The Module Definition declares the offering-specific structure. Check its evidence before
classifying material.

- **Tutorial layout** — `flat` puts sheets directly in `20 Tutorials/`; `grouped` puts them in the
  exact group directories the Definition names.
- **Assessment categories** — `30 Midterms/` and `40 Finals/` are universal; the Definition enables
  `10 Quizzes`, `20 Tests` and `50 Assignments`. Uncommon graded formats — posters, presentations,
  panel discussions, vivas — belong in `50 Assignments`.
- **Project and lab workspaces** — the Definition enables `10 Projects/`, `20 Labs/` or both inside
  `40 Projects and Labs/`. Each enabled workspace has exactly `10 Briefs/`, `20 References/`,
  `30 Working/`, `40 Data/` and `50 Submissions/`; contents beneath them nest freely.
- **Resource categories** — `90 Resources/` takes the additional categories the Definition names,
  each by its exact name.

Filing can add a Resources category when an issued attachment establishes a
useful recurring purpose. Record it in the Definition with the source edition.
Other category changes require the Owner’s decision and supporting evidence.

## Files from any chat

Keep requested deliverables and essential editable sources visible. Preserve
originals, attempts and unknown files. Keep assessment categories flat.
Use `.support/assessments/<case>/files/` at Module root for reusable material.
For project or lab support you can also keep original names in `.support/`
inside `30 Working/`.
Use owned private scratch outside the Module for disposable builds, exports,
screenshots, checks and tool logs. Inspect the final visible files.

## Naming a file

Build curated names in Learning Materials, Tutorials, Assessments, Projects and Labs, and Resources.

- MODULE_CODE first, then Title Case tokens separated by underscores. Lowercase extensions.
- Use two digits for issued numbers. Ignore listing order and importer prefixes.
- Dates use `YYYY-MM-DD`. Keep a single printed year. S1 takes the first year of a pair,
  S2 the second. Use the paper’s own semester for past work and the Definition for current
  work. Apply this to all names, including tests, Tasks, sheets and folders.
- Put a distinguishing old code after the year before `_Questions` or `_Solutions`,
  or in parentheses at the end of a title.
- Use roles such as `Questions`, `Solutions`, `Annotated`, `Graded` and `Draft_01`.
  Reserve `Final` for the examination. Omit version suffixes on finished files.
- On collision, compare contents before distinguishing by year, sequence, source or version.

```text
MODULE_CODE_Lecture_03_Graph_Theory.pdf
MODULE_CODE_Tutorial_01_Solutions.pdf
MODULE_CODE_Midterm_2025_Graded.pdf
MODULE_CODE_Assignment_01_Draft_02.docx
MODULE_CODE_Quiz_02_2026-09-14_Graded.pdf
```

Use the exact category names in the Definition. Name Teaching outputs under their own procedure. File weekly lessons by session date and purpose, such as `MODULE_CODE-2026-08-10-Lecture.md` or `.txt`. NTULearn supplies the teaching week’s Monday when the recording date is unknown. Keep undetermined weeks private and leave linked assets beside the lesson.

## Placing a file

Use the first matching rule.

1. Leave originals in the private collection. File only verified copies.
2. Follow the owning Curation, Teaching or Textbook procedure in `docs/`.
3. Use the matching home above. Separate issued sheets from attempts and personal
   notes from lectures. Keep finals review questions and hints under
   `30 Assessments/40 Finals/` with their review identity.
4. Follow comparable filings unless stronger evidence changes how the group belongs together.
5. Use a specific Resources category for course references. Hold genuine conflicts.

## Moving and renaming

- Only the owning procedure changes a register. Append superseding Curation events.
  Refresh current Tasks through their pull.
- Supersede Learning records by naming the predecessor. Keep both readable.
- Cite recurring decisions in the Profile’s Scope and individual placements in
  the Curation Register.
- Preserve edited, annotated and graded copies. Park conflicting updates.
- Use the Curation Procedure to correct issued attachment names and placement.
  Check the old path and digest. Update links and preserve prior evidence.

## What always parks

Leave the item unchanged. Tell the Owner what is ambiguous in chat or in the run report.

- Missing routes, unresolved conflicts or unknown root directories.
- Disabled categories and names without enough evidence, including missing numbering or code.
- Diverging copies and any proposed change to a private original.
