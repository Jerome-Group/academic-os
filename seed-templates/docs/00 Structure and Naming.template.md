# Structure and Naming

Folder contract 11.

Name the source, destination and intended change before writing. Bring unresolved choices
about placement, overwrites or new categories to the Owner.

## The universal tree

```text
MODULE_CODE/
├── 00 Module Admin/
│   ├── 00 Module Profile.md
│   ├── 10 Module Definition.json
│   ├── 20 Curation Register.jsonl
│   ├── 30 Task Register.json
│   ├── 40 Source Map.json
│   └── 50 Textbook Register.json
├── 10 Learning Materials/
│   ├── 10 Lecture Materials/
│   ├── 20 Textbook Chapters/
│   └── 30 Personal Notes/
├── 20 Tutorials/
├── 30 Assessments/
│   ├── 30 Midterms/
│   └── 40 Finals/
├── 40 Projects and Labs/
├── 70 Learning/
│   ├── 10 Lectures/
│   │   └── records/
│   ├── 20 Tutorials/
│   │   └── records/
│   ├── 30 Revision/
│   │   └── records/
│   ├── 40 Past Papers/
│   │   └── records/
│   ├── templates/
│   ├── GLOSSARY.md
│   ├── RESOURCES.md
│   └── REVISIT.md
├── 90 Resources/
│   └── 00 Unclassified/
├── .scratch/
├── Media Gallery/
│   └── Week N/ (N from 1 through 13, no leading zero)
├── AGENTS.md
└── docs/
    ├── 00 Structure and Naming.md
    ├── 10 Curation Procedure.md
    ├── 20 Teaching Procedure.md
    ├── 30 Textbook Procedure.md
    └── 40 Cheatsheet Procedure.md
```

| Directory | Contents |
| --- | --- |
| `00 Module Admin/` | Flat. Profile, Definition and machine-readable registers. |
| `10 Learning Materials/` | Issued materials, shelf chapters and personal notes. |
| `20 Tutorials/` | Issued sheets. Work through them in the Teaching workspace. |
| `30 Assessments/` | Graded work in flat category folders. |
| `40 Projects and Labs/` | Enabled workspaces. |
| `70 Learning/` | Each area keeps `records/` beside its unit, tutorial, topic or paper folders. See Activity targets in `docs/20 Teaching Procedure.md`. |
| `90 Resources/` | Other references. Use `00 Unclassified/` when no category applies. |
| `.scratch/` | Existing disposable workspaces and runtime dependencies. |
| `.support/` | Optional recoverable support and assessment handoffs. |
| `Media Gallery/` | Weekly UTF-8 transcripts. Linked videos stay in this Mac's private collection. |
| `docs/` | Shared procedures. |

Use the four JSON controls in `00 Module Admin`. Preserve unrelated values and mounted Finder metadata.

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

A category the Definition has not enabled does not exist in this module. Enabling one is an Owner
decision, recorded in the Definition with its evidence.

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

Work this list in order and stop at the first line that answers.

1. **Private course collection.** Leave originals there. File verified copies through the curation procedure.
2. **A route owns it.** Curation, teaching and textbook outputs are placed by their procedures in
   `docs/` — follow the procedure rather than placing by hand.
3. **The tree names its home.** Lecture material to `10 Learning Materials/10 Lecture Materials/`,
   a chapter cut from the shelf to `20 Textbook Chapters/`, the Owner's own writing to
   `30 Personal Notes/`, an issued tutorial sheet to `20 Tutorials/`, a graded-work artifact to its
   assessment category, finals review questions and hints to `30 Assessments/40 Finals/` with
   their review identity, project or lab material to that workspace's five children, reference
   material to its declared category or to `00 Unclassified/`.
4. **A register line already placed something like it.** That precedent decides, and the new line
   cites it.
5. **Anything else parks.** Precedents that disagree park too: settling them is a decision, and a
   decision is the Owner's.

## Moving and renaming

- Keep issued originals in the private collection. Use the filing procedure for academic copies.
- **Registers change only through their procedures.** The Curation register is append-only history:
  a later event supersedes an earlier one and both lines stay. The Task register is current state,
  refreshed by its own pull.
- **Supersede Learning records** with a new record that names its predecessor. Keep both readable.
- **Clarify recurring ambiguities** in the Profile’s Scope. State what to do and cite the source.
  Record individual placements in the Curation Register.
- **A placed copy that has diverged holds its ground.** An annotated, graded or otherwise edited
  copy stops an incoming update: park it.
- **A misnamed or misplaced curated file is a correction, not routine work.** It contradicts what a
  register line recorded, so show the Owner the rename or move and the line it touches before
  applying it.

## What always parks

To park is to leave the file exactly as it is and surface it — in the session when the Owner is
present, in the run's report when not — naming the item and what was ambiguous about it.

- Material no route or procedure covers.
- A placement with no precedent, or with precedents that disagree.
- A directory at module root this doc does not name.
- Material that wants a category the Module Definition has not enabled.
- An arriving update whose placed copy has diverged from what was placed.
- A name the rules above cannot build — no source numbering to read, no module code to lead with.
- Any change to a private source original.
