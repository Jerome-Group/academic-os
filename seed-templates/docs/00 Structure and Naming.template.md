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

| Directory | What it is for |
| --- | --- |
| `00 Module Admin/` | The module's controls: the profile, the definition, and the registers automation reads. Flat — it has no subdirectories. |
| `10 Learning Materials/` | Curated teaching material — what the module issued, the chapters cut from the shelf, and the Owner's own notes. |
| `20 Tutorials/` | Curated tutorial sheets as the module issued them. Working through one happens in the Teaching workspace. |
| `30 Assessments/` | Graded-work artifacts, one flat directory per assessment category. |
| `40 Projects and Labs/` | The project and lab workspaces this module has. |
| `70 Learning/` | The Teaching workspace: one directory per activity area, each holding its `records/` beside one folder per unit, tutorial, topic or paper. `docs/20 Teaching Procedure.md` § Activity targets names each area's target. |
| `90 Resources/` | Reference material that is not teaching material; `00 Unclassified/` holds what has no declared category. |
| `.scratch/` | Disposable working files, including build output and runtime dependencies. Nothing durable lives here. |
| `Media Gallery/` | UTF-8 transcripts, grouped by teaching week. Each linked video lives in the private collection on this Mac. |
| `docs/` | Shared procedures. |

For ordinary course work use the four JSON controls in `00 Module Admin`. Preserve unrelated values. Finder icons and metadata belong to the mount.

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

## Naming a file

A file deliberately placed in Learning Materials, Tutorials, Assessments, Projects and Labs, or
Resources is **curated**, and its name is built rather than carried over:

- MODULE_CODE first, then Title Case tokens separated by underscores.
- Sequence numbers are two digits, read from the source's own numbering — never from a file's
  position in a listing, and never from a listing prefix.
- Dates use `YYYY-MM-DD`. Keep a single printed year. For a pair, S1 takes the first
  year and S2 the second. Use the paper's own semester for past work and the Definition
  for current work. Apply this to all names, including tests, Tasks, sheets and folders.
- A distinguishing older code goes after the year, before
  `_Questions` or `_Solutions`, or in parentheses at the end of a title. Use lowercase extensions.
- Qualifiers that earn their place: `Questions`, `Solutions`, `Annotated`, `Graded`, `Draft_01`.
  `Final` names the final examination, so a finished file carries no version suffix.
- On a name collision, compare the two files first, then separate them by year, sequence, source
  or version.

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
