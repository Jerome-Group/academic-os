# The module folder contract

**Folder contract 11** governs Module layout, shared instructions and the Textbook shelf at
`Modules/Textbooks`. The Module Definition uses schema 3 and data contract 10. New Curation
Register events use schema 4.

Keep academic work outside this repository. For an NTU offering, record calendar dates as
`YYYY-MM-DD` in `Asia/Singapore` and instants with their time and zone.

## Seeding a module

**MF-SEED-001 (judgment).** For a requested semester and module code:

1. Inspect existing local and Drive context.
2. Research current module details from supplied or NTULearn material, then official NTU sources.
3. Treat unsupported details as unknown.
4. Propose the Profile, Definition and context-derived structure with cited evidence.
5. Obtain confirmation.
6. Preview the complete seed plan; apply only on explicit instruction.

Seed writes the four JSON files at their fixed paths. The Source Map and Task and Textbook
registers start empty.

**MF-SEED-002 (deterministic).** Seed is additive. A conflict blocks creation. Seed validates a
new Module in staging before claiming its final directory. Resume uses the retained journal
and the same target identity. If a failure was saved before its outcome, explicit resume
rechecks the target and records the interrupted outcome before continuing. Seed preserves
existing contents.

**MF-SEED-003 (deterministic).** Without reliable context, enable no context-derived assessment,
project, lab or resource category. Midterms and Finals remain universal.

## Universal structure

**MF-ROOT-001 (deterministic).** A module directory is a direct child of its configured semester
root and uses the uppercase module code alone. Resolve it only beneath the exact configured root;
reject root escapes, symlinks, duplicate targets, case variants and unresolved cloud placeholders
before inventory or writes. Seed materialization checks cover the configured semester directory
entry, the selected Module tree and its owned staging tree.

**MF-UNIVERSAL-001 (deterministic).** Each Module contains the shared tree below.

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
├── Media Gallery/
│   ├── Week 1/
│   ├── …
│   └── Week 13/
├── .scratch/
├── AGENTS.md
└── docs/
    ├── 00 Structure and Naming.md
    ├── 10 Curation Procedure.md
    ├── 20 Teaching Procedure.md
    ├── 30 Textbook Procedure.md
    └── 40 Cheatsheet Procedure.md
```

Media Gallery has 13 real week directories, including empty weeks. Name the
lesson `<Course code>-<YYYY-MM-DD>-<purpose>.md` or use `.txt` for plain
transcripts. Use the Singapore session date and instructional week. When
only the week is known, NTULearn supplies that Monday and the heading marks
the recording date unknown. Keep recordings without a week in the library.

A Markdown lesson links the private video on the Mac and its named TXT.
Store the text and board images beside the lesson under `assets/`. Reuse
an existing identical weekly TXT in place. On the Mac, Finder’s Go to
Folder also accepts the video path printed in the TXT.

Manual filing adds `NTULearn.html` at the module root for a verified course.
Separate tutorial sites have their own `NTULearn Tutorial.html`. These static
pages group the organized files, notices, weekly lessons and private
originals. Each page links its own populated weeks. When a recording goes
missing, retain previously indexed lessons only at safe local paths and
withhold unverified media links. Keep the pages beside the study folders.
Move a personal edit aside
before regenerating a page. The pages have no scripts or tracking.

**MF-ROOT-002 (deterministic).** Loose academic contents at module root are errors. An unknown root
directory requires a decision; it is neither an automatic contract failure nor a contract
proposal. The optional module-root directories `.agents/` for local skills and `.support/`
for recoverable supporting work are not seeded. A file, symlink or other kind at either path fails. Other hidden root
directories remain unknown and require classification. This allowance does not apply to nested
`.scratch`, a module-root `build/`, or arbitrary hidden directories.

**MF-ROOT-003 (deterministic).** Ignore dot-named files and zero-byte `Icon\r` files on
mounted inventory and curation walks. Leave them in place. A directory or a nonempty
`Icon\r` is ordinary content.

## Module controls

Each of the four numbered JSON controls in `00 Module Admin/` contains one UTF-8 JSON
object. Use the paths in the tree and write the object directly. The Source Map preserves
unit order in its `units` array. The Task Register is written by the Tasks operations.

After an authorized edit, validate the four records together. Require `outcome: valid` and compare
the reported paths, digests and Source Map unit order with the intended result.

```sh
academic-os module inspect --root <module> --json
```

For an explicitly selected personal Module, use
`academic-os module inspect --personal --root "$module_root" --json`.
The validated Definition identifies the Module and supplies the code used to check
Textbook Register filenames. A standalone Definition with no academic term requires
evidenced exceptions for `MF-ROOT-001` and `MF-DEFINITION-001`. Use `--personal` with
`--root` only.

### Profile

**MF-PROFILE-001 (deterministic).** `00 Module Profile.md` contains these seven anchor headings,
each exactly once and in this order:

```markdown
# MODULE_CODE — Module Title

## Offering

## Scope

## Teaching Structure

## Assessment Structure

## Source Authority

## Workspaces

## Known Gaps
```

Additional `##` fact sections are allowed in place when every `##` heading remains unique. Nested
headings, prose, lists, links, mathematics and additional tables are allowed under any section.
The canonical table for a required section is its first contiguous pipe table before any nested
heading; nested tables do not extend or replace it.

Offering uses `Field | Value | Evidence`. Assessment Structure has unique named columns:
`Component`, `Weight`, one column beginning `Timing`, zero or more module-detail columns, and final
`Evidence`. Source Authority uses `Rank | Source | Role | Governs`, followed by `Evidence` or
`Checked`. Workspaces uses
`Workspace | Purpose | Pointer`; Known Gaps uses `Gap | Consequence | Next evidence`. Scope and
Teaching Structure are concise prose or bullets. Every canonical data cell is non-empty and uses
the word `unknown` rather than an ambiguous placeholder. Provenance is read from its named column,
never inferred from the final substantive value.

**MF-PROFILE-002 (judgment).** The Profile contains confirmed human-facing facts and explicit
unknowns. It excludes executable rules, full inventories, per-file curation state, live task
progress, session history, build commands and durable architectural rationale. For changing facts, cite the current record. Leave the time of the last
import in the private collection receipt.

**MF-PROFILE-003 (deterministic).** Profile identity and offering agree with the Definition.
Academic-year separators are typography: a hyphen, en dash or em dash between the same years has
the same value.

Filing checks active Modules with verified receipts. `module profile` can also
refresh local evidence without a collection. A local outline identifies the
course, academic year and semester. An issued copy must match its recorded
digest. The reader checks the first page or text excerpt for published topics,
assessment rows and corroborated date corrections. Open the cited source for
details. An unknown date remains unknown until the year and day are supported.

The updater retains existing names and notes. It owns its published topic
links and appended assessment rows. It replaces only the stock unknown row
when assessments arrive and corrects the stock missing-binding gap from a valid
Task Register. It never changes enrollment or progress. Existing evidence
can enable a contextual folder. A private checkpoint protects the prior
controls. Reconcile an edited row or missing source before retrying.

### Definition

**MF-DEFINITION-001 (deterministic).** `10 Module Definition.json` is the machine authority for
schema and contract versions, module identity, offering, applicable context-derived structure
and evidence. Keep private paths, credentials, deadlines and learner progress elsewhere.

Use schema 3 for data contract 10.

```json
{
  "schema_version": 3,
  "contract_version": 10,
  "module": {
    "code": "MH2100",
    "title": "Calculus III"
  },
  "offering": {
    "academic_year": "2026-2027",
    "semester": 1,
    "status": "active"
  },
  "structure": {
    "tutorials": {
      "layout": "grouped",
      "groups": [
        "CC0001",
        "CC0002"
      ],
      "evidence": [
        "course-site"
      ]
    },
    "assessments": {
      "quizzes": {
        "enabled": true,
        "evidence": [
          "assessment-profile"
        ]
      },
      "tests": {
        "enabled": false
      },
      "assignments": {
        "enabled": true,
        "evidence": [
          "assessment-profile"
        ]
      }
    },
    "projects": {
      "enabled": false
    },
    "labs": {
      "enabled": false
    },
    "resource_categories": [
      {
        "name": "10 Formula Sheets",
        "evidence": [
          "course-site"
        ]
      }
    ]
  },
  "evidence": {
    "assessment-profile": {
      "source": "NTULearn assessment profile",
      "checked_at": "2026-08-11"
    },
    "course-site": {
      "source": "NTULearn course site",
      "checked_at": "2026-08-11"
    }
  },
  "exceptions": []
}
```

Every evidence entry has a non-empty `source` and a `checked_at` date in `YYYY-MM-DD` form.
`exceptions` is present even when empty. Each exception records `rule`, `reason` and a non-empty
list of evidence keys. Private site bindings belong in [the import configuration](import-status-contract.md).

**MF-DEFINITION-002 (deterministic).** Enabled contextual structure cites declared evidence.
Record unsupported facts as `unknown` where the control permits it. The Definition accepts
`enabled: "unknown"` for pending decisions about optional assessments or workspaces. The audit
reports `requires-decision`, and seeding blocks until scope is resolved. Seeding also blocks when
an enabled assessment or workspace lacks declared evidence.
Contract-version lag is an upgrade-required error, distinguished from folder drift.

### Agent and domain controls

**MF-AGENTS-001 (deterministic).** `AGENTS.md` begins with the Module code. Start here, Routes,
Safety, Verify the result and Module-specific instructions follow in order. Point to
`pstack:poteto-mode` and the Module Profile. Give Curation, Teaching, Cheatsheets, Tutorials,
Textbooks, Tasks, Assessments, Projects/Labs and Maintenance a route to the owning procedure or
file. Keep repository workflows in Academic OS.

**MF-AGENTS-002 (deterministic).** `AGENTS.md` is the sole root instruction file.
The [audit](../src/contract/instruction-paths.ts) flags retired instruction paths.
Keep specific naming and placement instructions and their sources in the Profile's Scope.


**MF-AGENTS-003 (judgment).** Own routine reversible work under the request. Ask the Owner
about material risk, changes of direction and academic judgment. Keep individual placements in
the Curation Register and subject vocabulary in `70 Learning/GLOSSARY.md`.

**MF-AGENTS-004 (deterministic).** `AGENTS.md`, five procedures in `docs/` and
`70 Learning/templates/preferences.md` match their [seed sources](../seed-templates/) byte
for byte after `MODULE_CODE` substitution. Preserve useful local text before a [scoped refresh](operator-guide.md#pinned-refresh).
Refresh retains each displaced file in private recovery on the target filesystem.
Keep confirmed teaching preferences specific to the Module in `70 Learning/preferences.local.md`.
Read this optional overlay after the shared preferences. Seeding and refresh leave it alone.

**MF-DOCS-001 (deterministic).** Seed the five procedures listed in the universal tree under
`docs/`. Keep active tasks, deadlines and session records in their owning systems.

**MF-ADMIN-001 (deterministic).** Module Admin has no subdirectories. Additional flat admin files
require a decision.

### Curation register

**MF-CURATION-001 (deterministic).** `20 Curation Register.jsonl` starts empty.
[The record schema](../src/curation/records.ts) defines each new line.
The edition binds site, source identity, version and original SHA-256.
Record a decision, evidence, time and the producer attempt or a retained
attachment receipt. A placement records the destination and teaching
relationships. A localized page also records its filed digest.

Keep the original lines of a migrated register intact before the one
verified history checksum. A previously private edition may receive a
placement once. Append a v4 `rename` event against that edition for a corrected name.
Bind the exact old and new paths (`from`, `to`) and filed `sha256`, plus the old and new
`block` if its name changes. Verify both bytes and links before and after the move.
Replay preserves the original receipt, folder, Module, format and source identity.
Check [the filing procedure](import-status-contract.md)
for interrupted work, conflicts and replay.

### Task register

**MF-TASKS-001 (deterministic).** `00 Module Admin/30 Task Register.json` mirrors one Module's
Google Tasks list and carries local provenance. Use the Tasks operations to reconcile changes.

```json
{
  "list_id": "example-list",
  "tasks": [
    {
      "task_id": "example-task",
      "title": "Read Week 03 notes",
      "do_date": "2026-08-21",
      "status": "open",
      "notes": "Read Sections 1 and 2",
      "provenance": {
        "assessment": "30 Assessments/30 Midterms",
        "source": "NTULearn",
        "milestone": "Midterm review"
      }
    }
  ]
}
```

Seeding writes an empty `tasks` array and leaves the header's `list_id` out, because the module's list exists
only once provisioning creates or adopts it; provisioning then writes that list's exact ID, and a
register holding any row carries one. Every row states its `title` and its `status`; `task_id`,
`do_date`, `notes` and each `provenance` key are optional, and a row Google has forgotten reads
`cancelled` rather than leaving the register. A row carrying a date carries a date-only do-date,
and the schema reserves no room for a time of day — a deadline is a Calendar milestone owned
outside the folder.

## The Teaching workspace

**MF-LEARNING-001 (deterministic).** `70 Learning` is the Teaching workspace, and it holds four
activity areas — `10 Lectures`, `20 Tutorials`, `30 Revision`, `40 Past Papers` — each with its
own `records/`, beside `templates/`, `GLOSSARY.md`, `RESOURCES.md` and `REVISIT.md`. Seeding
creates every one of them for every module, whether or not that module will ever use them, and
writes this repository's LaTeX template set and teaching preferences into `templates/`.

`templates/` holds these eleven files, each required by name:

```text
chatgpt-logo.tex                   mathematics-cheatsheet.tex
graded-feedback.tex               preamble.tex
lecture-walkthrough.tex            preferences.md
mathematics-cheatsheet-preamble.tex reference-sheet.tex
revision-notes.tex                 tutorial-concepts-consolidation.tex
tutorial-solution-writeup.tex
```

The ten `.tex` files are required by name alone and their contents are free: a module edits one
where the difference is functional, and its rendered page follows the selected seeded artifact
type. `preferences.md` is pinned byte for byte under MF-AGENTS-004. A module may add
`70 Learning/preferences.local.md` only for evidenced, standing preferences specific to that
module; absence is the ordinary state.

The six existing teaching artifact types use `preamble.tex`. The mathematics cheatsheet uses its
own preamble and portable logo dependency. It includes solved questions and proofs; the reference
sheet remains the formulas-and-conditions type. The filled cheatsheet specimen contains original
generic demonstration mathematics. Coursework, source quotations and personal source paths belong
in module folders.

Enforcement stops at the activity area. The [Teaching Procedure](../seed-templates/docs/20%20Teaching%20Procedure.template.md)
owns the session, worked solutions, and activity artifacts. Use [`/finish`](../skills/finish/)
with that procedure to close the exact target.

**MF-LEARNING-002 (deterministic).** `00 Module Admin/40 Source Map.json` declares the
workspace's sources. Each entry in the ordered `units` array has a unique `unit` name and
its `source` object. The optional `exercise_sets` array describes module-wide sets.

Name each unit as the Module names its Lecture-units. Every unit carries
`topics`, `lectures`, `textbook` and `tutorials`, each of them a sequence, written out even when
empty — a unit with no textbook chapter says `textbook: []`, so a missing key is a malformed unit
rather than a quiet nothing. `topics` names ideas in the module's language. `lectures` and
`textbook` hold module-relative paths. Each `tutorials` entry is either a module-relative
path or a typed block with a non-empty `block`, non-empty `exercises` locator, and non-empty `sources`.
A source has a module-relative `file`, a `locator`, a free module role, and optional non-empty
`missing` descriptions. These closed fields keep source roles and missing-solution evidence without
turning mathematical vocabulary into an enum.

Module-level `exercise_sets` is an ordered sequence of typed blocks with the same `block`,
`exercises` and `sources` fields as tutorials, plus non-empty `units`: unique existing Lecture-unit
keys describing the set's actual scope. Blocks are unique within this sequence. They represent
review and other exercise sets without inventing a governing handout or official tutorial number.
Finals preparation questions and hints belong flat in `30 Assessments/40 Finals/`, retaining
`Review_Part_NN` identity rather than `Final` or `Tutorial_NN`. Working artifacts use the tutorial
pattern in `70 Learning/20 Tutorials/<block>/`. Their new records carry `units` instead of `unit`;
existing single-unit records remain valid. A resolved exercise set establishes source scope.

The optional `finals` sequence records verified academic years for individual papers,
including when `units` is empty.

- `questions` is the exact module-relative path to the flat questions PDF under
  `30 Assessments/40 Finals/`.
- `academic_year` is `YYYY-YYYY` with consecutive years, as verified from the
  issued paper. Retain both years in this field.
- Record the issued `semester` (1 or 2) when known. It selects the first or
  second year respectively for the filename. Older entries without a semester
  must still match one endpoint, or both in order for a legacy pair.

For example, an issued paper named `XX1234_Final_2025_Questions.pdf` may correspond
to either 2024–2025 or 2025–2026. Record one verified entry for its full
questions path. Duplicate and conflicting entries are invalid. Final Study and Finish
require this entry for single years and legacy underscore pairs. They also read legacy
hyphenated ranges directly. Use the exact questions path when a title remains ambiguous.

The optional [paper mirror](operator-guide.md#past-papers) files one
independent PDF when a prior offering, the printed title and the course
code agree. The archive path and digest stay in the v4 Curation Register.
Its archive receipt is the SHA-256 of the retained index. A question paper
gets a `finals` entry even before unit mapping. Leave multi-code papers,
answers, practice material and conflicting years out of automatic filing.
Keep both editions in the private mirror when a revision would replace work.

When correcting a past-paper path, preserve numbered record bytes. In
`70 Learning/40 Past Papers/records/file-renames.json`, set `version` to 1 and list
`records` with the current numbered Markdown basename in `record`, its original
`sha256` and `moves`. Each move maps an original `target` or `sources[].file`
string `from` to its current value `to`. Resolve once per matching record. For a
second move update the destination directly. Check both copies of duplicates.
Copies with the same number and bytes must agree on every move. A
printed-year title follows the exact original questions citation when both
identify the same paper. Keep academic years, qualifiers and owning and former
codes bound to the same paper. Leave signed Finish records and their files in place. Use the corrected
path for new records. Never infer an edition from an old filename alone.

For an exact paper, a same-day historical evidence appendix accompanies the
working record only for compatible work or administrative retirement. A version 1 `historical_append` carries a SHA-256 key and
`evidence_sha256`. It cannot break a tie between two working records or
replace a signed receipt. Study history still includes the appendix.

A unit may additionally carry `teaching_weeks`, as unique positive integers, and module-relative
path sequences named `supplementary_materials`, `past_papers`, `practice_tests`, or
`historical_reference`. The names distinguish current teaching sources, assessment practice, and
historical context while leaving undeclared machine fields detectable.

```json
{
  "units": [
    {
      "unit": "Week 03",
      "source": {
        "topics": [
          "Partial derivatives",
          "Chain rule"
        ],
        "lectures": [
          "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_03A_Partial_Derivatives.pdf"
        ],
        "textbook": [
          "10 Learning Materials/20 Textbook Chapters/MH2100_Stewart_Chapter_14.pdf"
        ],
        "tutorials": [
          {
            "block": "Block A",
            "exercises": "Exercises 1-2",
            "sources": [
              {
                "file": "20 Tutorials/MH2100_Tutorial_03_Questions.pdf",
                "locator": "questions 1-2",
                "role": "questions"
              },
              {
                "file": "20 Tutorials/MH2100_Tutorial_03_Solutions.pdf",
                "locator": "solutions 1-2",
                "role": "solutions",
                "missing": [
                  "Exercise 2"
                ]
              }
            ]
          }
        ]
      }
    }
  ]
}
```

Seeding writes an empty `units`, which grows as the module's material lands. A folder in
`10 Lectures` uses the Source Map unit name. Every unit-level Learning record names its governing `unit` and its
activity `target`; tutorial and past-paper targets remain distinct even when they share a unit.

## Cheatsheet artifacts

**MF-CHEATSHEET-001 (deterministic).** A cheatsheet release is one matching `.tex` and `.pdf` pair
directly in `10 Learning Materials/30 Personal Notes/`. Durable authoring, provenance, coverage,
review evidence and history live under `support/<artifact-id>/`. Reproducible fitting output lives
under `.scratch/cheatsheets/<artifact-id>/<run-id>/`. A release TeX compiles when copied alone to a
fresh directory; required TeX-distribution packages are declared prerequisites rather than hidden
file dependencies.

**MF-CHEATSHEET-002 (deterministic).** `support/<artifact-id>/manifest.json` declares schema version
1, the release pair, user constraints, sources with module-relative paths, locators, SHA-256 digests
and authority, a coverage table, exactly one authoring authority, release hashes and review state.
The authority is either the self-contained release TeX or an ordered list of digested fragments
under `support/<artifact-id>/content/`. A passed review names the exact released PDF hash.
Keep one UTF-8 JSON manifest here. Its exact bytes go into the review package. Duplicate keys
and competing manifests block verification. Keep earlier records in their frozen histories
and review packages.

**MF-CHEATSHEET-003 (deterministic).** Coverage records every required item or question part and
every exclusion with a source, locator, stable topic ID, priority, disposition and artifact locator
where included. Required content remains included. Current assessment scope and issued sources lead;
audited module work, registered textbooks and historical material follow. An original example fills
only an identified need and remains identified as original.

**MF-CHEATSHEET-004 (judgment).** Fitting begins at the preferred native body size and measures each
revision. Sparse output restores required detail and expands rigorous source-backed content from
highest priority downward before adjusting spacing. Overflow removes duplicate framing,
cross-references repeats, shortens reasoning without dropping conditions, then cuts optional content
from lowest priority upward. Page limit, required coverage and font floor pass together; an
incompatible set returns to the Owner as a measured choice.

**MF-CHEATSHEET-005 (deterministic).** Verification compiles only the release TeX in isolation and
checks A4 size and page count, native font floor, embedded fonts, missing glyphs, horizontal and
vertical overflow, extracted text and rendered-page equality. A review package resolves its manifest
and coverage together, contains their exact bytes with the release pair and authoritative fragments,
verifies every checksum, and records a successful isolated compile of the packaged release. Passed
review state names the exact packaged PDF.

**MF-CHEATSHEET-006 (judgment).** Visual and mathematical review inspects every page and column for
clearance, clipping and collision; confirms stable navigation and identified continuations; and
checks every required item, condition and mathematical qualification against its cited source.

## The Textbook library

This section is the contract's one reach outside a module folder. MF-TEXTBOOK-001 and
MF-TEXTBOOK-002 govern the shared Textbook shelf; MF-TEXTBOOK-003 and MF-TEXTBOOK-004 govern what a
module folder holds because of it. A module audit reads a module's own two and never the shelf —
one shelf serves every module, so it is checked where it is read rather than once per module that
reads it.

**MF-TEXTBOOK-001 (deterministic).** The Textbook shelf sits beside the semester roots at
`Modules/Textbooks`, configured like they are. It is the sole source every module cuts chapters
from, and whole books arrive on it by the Owner's hand alone. A book is named
`<Title> <N>e <Author surnames, comma-separated>.pdf` — the edition token present only when the
book has one, `Solutions` trailing a solutions manual — and sits directly on the shelf. `Archive/`
holds retired books and is not indexed; nor is anything else inside a folder on the shelf.

```text
Discrete Mathematics and Its Applications 8e Rosen.pdf
Introduction to Algorithms 4e Cormen, Leiserson, Rivest, Stein.pdf
Analysis I Tao.pdf
Linear Algebra Done Right 4e Axler Solutions.pdf
```

**MF-TEXTBOOK-002 (deterministic).** `00 Index.yaml` on the shelf catalogues it, one entry per book
under its **Book key** — a YAML mapping key, so uniqueness is structural.

```yaml
books:
  Rosen:
    file: Discrete Mathematics and Its Applications 8e Rosen.pdf
    title: Discrete Mathematics and Its Applications
    edition: 8e
    authors: [Rosen]
    division: Chapter
    sha256: <sha-256 of the PDF bytes>
```

The index owns every book-level fact and nothing below it repeats one. `edition` is absent when the
book has none, and `division` is the book's own word for how it divides itself — Chapter, Lecture,
Part — which no filename carries. A key defaults to the first author's surname and is qualified
where two books would collide (`Isaacs_FGT`, `Tao_I`, `Axler_Solutions`); it is **immutable once any
chapter filename cites it**. Entries are appended, and renaming or removing one is the Owner's.

**MF-TEXTBOOK-003 (deterministic).** `00 Module Admin/50 Textbook Register.json` records one
entry per cut. Seeding writes `{"extractions":[]}`. Append entries in order and retain prior
entries.

```json
{
  "extractions": [
    {
      "book": "Rosen",
      "number": 3,
      "title": "Algorithms",
      "pages": [
        187,
        244
      ],
      "file": "MH2100_Rosen_Chapter_03_Algorithms.pdf",
      "source_sha256": "123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0"
    }
  ]
}
```

An entry carries those six keys and no others: every book-level fact stays in the Shelf index the
entry cites. `number` is the number the book prints, so a roman numeral stays roman and an appendix
keeps its letter. `pages` is an inclusive first-and-last range of absolute PDF pages, `file` is the
MF-TEXTBOOK-004 name of the chapter that came out, and `source_sha256` against the index's current
checksum is what makes a chapter cut from a superseded copy of the book findable.

**MF-TEXTBOOK-004 (deterministic).** Cut chapters land in `10 Learning Materials/20 Textbook
Chapters/`, and every file there is one. Their names instantiate MF-NAMING-002 exactly, and so
stand in place of it there — a Book key the Owner qualified on collision spells capitals the
general rule's Title Case would refuse:

```text
MODULE_CODE_Rosen_Chapter_03_Algorithms.pdf
MODULE_CODE_Tao_I_Chapter_05_The_Real_Numbers.pdf
MODULE_CODE_Rosen_Appendix_A_Axioms_For_The_Real_Numbers.pdf
```

The Division word comes from the index, in full. Numbers are two-digit zero-padded arabic even
where the book prints roman, and appendix letters stay as printed. Titles are the book's own
table-of-contents titles, Title_Cased, and may be shortened here because the register keeps the
full one. The edition stays out of the filename — the key resolves it.

## Context-derived structure

### Tutorials

**MF-TUTORIALS-001 (deterministic).** Definition declares `flat` or `grouped`. Flat Tutorials have
files directly inside `20 Tutorials`; grouped Tutorials may use source-derived subdirectory names
that are not forced into `Tutorial NN` or Title Case. A grouped declaration records the exact,
unique names in `groups` and cites evidence for them; a flat declaration has no `groups`. `groups`
covers every session the course's own schedule gives tutorial material, across the whole offering
rather than the part published so far, so a sheet arriving mid-semester lands in a group that is
already there. A session that schedule runs without material of its own — a consultation, a
showcase, a presentation, a week it marks as having no tutorial — gets no group, because a group is
where curated sheets live and an empty one says a sheet is missing. The numbering keeps the gaps
those sessions leave. Curated files in either layout still follow the file-naming rules.

### Assessments

**MF-ASSESSMENTS-001 (deterministic).** Assessments use these exact categories when applicable:

```text
10 Quizzes
20 Tests
30 Midterms
40 Finals
50 Assignments
```

Midterms and Finals are universal. Definition enables Quizzes, Tests and Assignments. Uncommon
graded formats such as posters, presentations, panel discussions and vivas belong in Assignments.
Assessment-category academic contents are flat; filenames distinguish occurrences and artifacts.
A direct `build/` subtree is compilation output and is exempt from flatness; MF-LATEX-001 still
requires a TeX workspace beside it.

Use `/assessment` for coursework help. Keep only intended outputs and essential editable
work visible alongside the originals. Optional `.support/assessments/<case>/` at Module
root holds numbered handoffs and reusable `files/`. Projects and labs may also keep
support in `.support/` inside their working area. In every chat use owned private
scratch off the Module for disposable builds, exports, screenshots, checks and logs.
An assessment handoff is separate from study, submission, attestation and Tasks.

### Projects and Labs

**MF-WORKSPACES-001 (deterministic).** Definition enables Projects or Labs. Each enabled workspace
uses its exact five children; contents beneath them may nest:

```text
40 Projects and Labs/
├── 10 Projects/
│   ├── 10 Briefs/
│   ├── 20 References/
│   ├── 30 Working/
│   ├── 40 Data/
│   └── 50 Submissions/
└── 20 Labs/
    ├── 10 Briefs/
    ├── 20 References/
    ├── 30 Working/
    ├── 40 Data/
    └── 50 Submissions/
```

### Open interiors

**MF-OPEN-001 (deterministic).** Learning Materials requires its three universal children and
allows nesting beneath them. Resources requires `00 Unclassified` and allows Definition-declared
additional categories, each declared by exact `name` with evidence. Projects/Labs workspace
children allow nesting. The interiors of `docs`, `.scratch` and each gallery week are
open below the required paths. Apply MF-AGENTS-002 and MF-DOCS-001 to `docs/`. Disposable builds inside `.scratch` follow MF-LATEX-001. `70 Learning`
is enforced as deep as MF-LEARNING-001 reaches and open below it.

## Filing issued material

**MF-CURATION-002 (judgment).** Use the issued title, printed content and
matching teaching material. A tutorial number can differ from its week.
Link every applicable unit. Keep questions, hints and solutions distinct.
The Teaching Procedure applies the current request, any scoped practice restriction and issued rules.
Handle an obligation only with appropriate evidence and authority.

**MF-CURATION-003 (judgment).** Keep meaningful clean, annotated, worked,
graded and personal versions. Preserve the issued number and give each
version a distinguishing name.

**MF-CURATION-004 (judgment).** Verify bytes before reusing an existing
copy. Retain source identities across repeated issues. When release order
is unclear, use a neutral edition label and keep both distinct files.

**MF-CURATION-006 (judgment).** Recheck the placement and links on retry.
Restore missing items only from matching original bytes. Preserve edits,
keep unresolved evidence available and identify what would resolve it.
Follow established categories unless stronger evidence supports a correction.
Declare useful new Resources categories with evidence before falling back to
Unclassified. Record changed names and placements against the prior destination,
preserve the former copy and update managed links.

## Naming

**MF-NAMING-001 (deterministic).** Fixed paths use their exact spelling and case. Other governed
folders use Title Case with spaces and sparse numeric prefixes where specified. Use the declared Tutorial group names and the Media Gallery pattern above.

**MF-NAMING-002 (deterministic).** A file deliberately placed in Learning Materials, Tutorials,
Assessments, Projects/Labs or Resources is curated. Its name begins with the uppercase module code,
then Title Case underscore-separated tokens, including uppercase initialisms and internal-capital
proper names. Source and artifact counters may use one or two digits. Use `YYYY-MM-DD` for
dates and lowercase extensions. Ignore importer ordering prefixes when reading an issued number.

For every new or corrected name, retain a single printed year. Map an academic year pair
to its first year for semester 1 and second year for semester 2. Use the source's own
sitting for past material, the Definition for current work. The same rule governs tests,
Tasks, solutions, sheets and learning folders. A distinguishing old code follows the
year, as in `XX1234_Final_2023_XX4321_Questions.pdf` and `XX1234 2023 Final (XX4321)`.
Keep original source text and exact historical identifiers in evidence. The rule exempts `.scratch`, `build`, `docs`, `70 Learning`, root controls and
`10 Learning Materials/20 Textbook Chapters`, whose names MF-TEXTBOOK-004 fixes exactly. The dedicated
`10 Learning Materials/30 Personal Notes/support/` tree is artifact-owned support and is exempt;
its release pairs outside that tree remain governed. Project and lab support files
inside a `.support/` directory beneath `30 Working/` keep their original names.
This exception does not extend to submissions or assessment categories.

Use two digits for new sequences and keep meaningful source identifiers. Compare colliding
files by content. Retain distinct editions with a source, year or version in the name.
Use `Final` for the exam and omit version suffixes such as `copy` or `final-final`.

```text
MH2100_Lecture_03_Graph_Theory.pdf
MH2100_Tutorial_01_Solutions.pdf
MH2100_Midterm_2025_Graded.pdf
MH2100_Assignment_01_Draft_02.docx
MH2100_Quiz_02_2026-09-14_Graded.pdf
```

## LaTeX builds

**MF-LATEX-001 (deterministic).** Keep `.scratch` at module root as an open disposable interior,
including build output and runtime dependencies. Do not seed a module-root `build/`. Outside
`.scratch`, create `build/` beside each compilation workspace only when LaTeX appears. Simple files sharing a directory may share its build directory; independent
projects use independent builds. Put user-facing PDFs beside their source or in `50 Submissions`.

## Audit

**MF-AUDIT-001 (deterministic).** Audit evaluates rules, not exact-tree equality. A rule result is
`pass`, `fail`, `warning`, `manual-review`, `requires-decision` or `not-applicable`; every non-pass
includes evidence and applicability reasoning. Missing/unavailable metadata is never equality.

**MF-AUDIT-002 (deterministic).** Current mismatch is deviation. Drift is changed conformance
between complete observations. Observations contain paths and metadata, never file contents, and
are append-only outside git until explicit compaction is approved.

**MF-AUDIT-003 (deterministic).** An ordinary cohort audit uses the configured active semester.
Auditing past or future Modules requires an explicit target.

**MF-TRANSITION-001 (judgment).** A Definition outside schema 3 and contract 10 needs an
Owner-approved correction. Compare the actual structure and local instructions before changing
its record. Keep the original and verify the corrected files with `module inspect`.
