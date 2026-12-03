# The module folder contract

The normative folder and naming contract every module folder follows. A folder that disagrees
with an applicable rule here is wrong, and a rule that is not here is not a rule. One surface
outside a module folder is governed too, and it is the only one: the shared Textbook shelf at
`Modules/Textbooks`, which every module cuts its chapters from.

**Contract version: 9.** Increase it when a normative requirement, applicability rule or allowed
structure changes. Editorial clarification and repaired citations do not change it. Definition and
Curation-register schema versions advance independently; the register remains at version 3 under
this contract.

Rules have stable IDs. **Deterministic** rules are decided without judgment; **judgment** rules
must expose their evidence for an agent or person to resolve. The folders live outside this
repository — [`docs/adr/0002`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0002-the-contract-lives-here-and-the-coursework-does-not.md).
Y1S1 and Y1S2 are historical archives and change only through an explicitly approved migration.

**A date is a calendar day in the offering's timezone** — `Asia/Singapore` for an NTU offering —
written `YYYY-MM-DD` and carrying no zone marker. Every date this contract requires reads that way.
An instant is the other thing, and the Curation register's `timestamp` is the one this contract
asks for — [`docs/adr/0012`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0012-a-date-is-a-calendar-day-and-a-stamp-is-cited-unread.md).

## Seeding a module

**MF-SEED-001 (judgment).** For a requested semester and module code:

1. Inspect existing local and Drive context.
2. Research current module details from supplied or NTULearn material, then official NTU sources.
3. Treat unsupported details as unknown.
4. Propose the Profile, Definition and context-derived structure with cited evidence.
5. Obtain confirmation.
6. Preview the complete seed plan; apply only on explicit instruction.

New Modules receive the four canonical JSON records and select them after all four
payloads exist. The Source Map, Task Register and Textbook Register start empty. A
legacy seed can resume only when the reconstructed plan exactly matches its retained
journal. Use record migration for existing legacy Modules.

**MF-SEED-002 (deterministic).** Seed is additive. A conflict blocks all planned creation. A new
module is built in a uniquely marked staging folder and validated before its final directory is
claimed exclusively. The journal records the root device/inode before additive publication, preserving
a target that appeared after approval rather than replacing it through directory rename. Partial
publication is visible; resume requires the same recorded root. Additions to an existing folder are
journalled and idempotent; interruption is reported and resumed rather than hidden. Seed never
renames or removes existing material.

**MF-SEED-003 (deterministic).** Without reliable context, enable no context-derived assessment,
project, lab or resource category. Midterms and Finals remain universal.

## Universal structure

**MF-ROOT-001 (deterministic).** A module directory is a direct child of its configured semester
root and uses the uppercase module code alone. Resolve it only beneath the exact configured root;
reject root escapes, symlinks, duplicate targets, case variants and unresolved cloud placeholders
before inventory or writes.

**MF-UNIVERSAL-001 (deterministic).** A Module with selected records contains the shared tree below.
Legacy Module record paths are listed in [Module controls](#module-controls).
The `CONTEXT.md` path becomes optional when the selected native Contract 9 generation passes
complete canonical validation, including its Terms and Decisions. Every other supported control
form requires the path, including native Contract 8, the four-record selector and legacy YAML.

```text
MODULE_CODE/
├── 00 Module Admin/
│   ├── 00 Module Profile.md
│   ├── 01 Module Records.json
│   └── 20 Curation Register.jsonl
├── .academic-os/module-records/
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
├── NTULearn/
├── AGENTS.md
├── CLAUDE.md
├── CONTEXT.md
└── docs/
    ├── 00 Structure and Naming.md
    ├── 10 Curation Procedure.md
    ├── 20 Teaching Procedure.md
    ├── 30 Textbook Procedure.md
    ├── 40 Cheatsheet Procedure.md
    └── adr/
```

**MF-ROOT-002 (deterministic).** Loose academic contents at module root are errors. An unknown root
directory requires a decision; it is neither an automatic contract failure nor a contract
proposal. An ordinary module-root `.agents/` directory is optional tool-owned metadata for local
skills. It is not seeded. A file, symlink or other kind at that path fails; other hidden root
directories remain unknown and require classification. This allowance does not apply to nested
`.scratch`, a module-root `build/`, or arbitrary hidden directories.

**MF-ROOT-003 (deterministic).** What the mount writes into a folder by itself is not module content,
and a walk that judges what it finds omits it — an inventory this contract is audited against, and
the arrival walk MF-CURATION-002 governs: a dot-named **file**, and the zero-byte `Icon\r` a custom
folder icon leaves behind. Finder writes a `.DS_Store` into any directory it displays and whatever
set a folder's icon writes its `Icon\r` back, so a rule reaching them would fail on a folder nobody
had done anything wrong to, and no deletion would settle it. Deletion is wrong on its own terms as
well: an `Icon\r` is a rendered icon rather than debris, so removing one takes a folder's appearance
away with it. Only a file is ever one of these — `.scratch` is a dot-name MF-UNIVERSAL-001 requires,
and an `Icon\r` carrying bytes is content under a name Finder happens to use. A walk that only
accounts for bytes is a different question and is unbound by this rule: repair inventories every
local-only artifact precisely so a recovery snapshot is complete. The Drive API returns none of
them, so this rule is the mount's alone.

## Module controls

### Selected JSON records

`00 Module Admin/01 Module Records.json` selects the Module Definition, Source Map,
Task Register and Textbook Register. Without a selector or native Module head, the
legacy YAML paths below supply those controls.

The version 1 selector binds the Module code, academic year and semester. It names
each role by SHA-256 or by explicit `null` for an absent optional record. The
Definition is required. Each digest names the exact
`.academic-os/module-records/<role>/<sha256>.json` file. The record envelope
contains `kind`, `record` and `schemaVersion`. Encode the selector and each envelope
as UTF-8 JSON with sorted object keys and one final LF. A Source Map uses an ordered
`units` array with `unit` and `source` per entry.

Readers verify the offering, role and digest and confirm that the selector stayed
current during observation. A damaged selection or coexistence with the native
`00 Module.json` head makes the authority invalid. An optional null role stays
absent when a retained legacy file exists.

`migration stage-records` retains one configured Module's originals and projected
records in private state. `migration apply-records` confirms that exact plan digest,
rechecks the sources and installs the selector after retaining all selected bytes.
Retain original YAML and annotations until an explicitly authorized retirement below. Module Profile, Curation Register, and
Markdown procedure paths continue to follow their own rules below.

For an already selected Module, `module records preview` and `module records apply`
bind one configured offering, the approved current selector digest and candidate digest.
They update one Definition, ordered Source Map or Textbook Register under the shared
Module mutation owner, validate the resulting selection, retain prior immutable records
and verify the exact selected readback. Ordinary Textbook append preserves all existing
extraction entries in order. Task records use the provider-aware Task writer.

`module records retire-yaml --stage` binds all four legacy YAML paths to valid selected JSON
and byte-exact current or immutable historical JSON lineage. Apply the exact staged digest with
`--backup-root` naming a canonical independent filesystem outside Drive. Before moving a live
path, sync and independently reread every raw YAML backup. Move originals into the per-plan
`.academic-os/retired-yaml/<plan-sha256>/<role>/original.bytes` recovery tree under the shared
Module owner. Recheck sources, selector and configured directory identities. Keep both backups
and mounted originals; uncertain or changed lineage refuses and requires reconciliation.
Task provider updates can advance the selected digest without invalidating the original immutable
conversion. Retirement does not change selected JSON, Profile or the Curation JSONL register.
An apply whose staged plan contains no legacy YAML returns `current` after validating the plan
against the live paths. It creates neither a mounted capture nor an independent backup directory.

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
progress, session history, build commands and durable architectural rationale. Where a fact lives
in a file some tool rewrites every run, the Profile cites the file rather than a value read out of
it: an Evidence cell names `NTULearn/Last synced.md`, because a day copied out of it is stale by
the next sync.

**MF-PROFILE-003 (deterministic).** Profile identity and offering agree with the Definition.
Academic-year separators are typography: a hyphen, en dash or em dash between the same years has
the same value.

### Definition

**MF-DEFINITION-001 (deterministic).** The selected Definition or legacy `10 Module Definition.yaml` is the machine authority for
schema and contract versions, module identity, offering, applicable context-derived structure,
declared importer roots and their evidence. It contains module-relative paths only: no absolute
Drive paths, credentials, deadlines, prose workflows, inventories or learner progress.

The schema version 2 shape for contract version 9 is:

```yaml
schema_version: 2
contract_version: 9
module: { code: MH2100, title: Calculus III }
offering: { academic_year: 2026-2027, semester: 1, status: active }
structure:
  tutorials:
    { layout: grouped, groups: [CC0001, CC0002], evidence: [course-site] }
  assessments:
    quizzes: { enabled: true, evidence: [assessment-profile] }
    tests: { enabled: false }
    assignments: { enabled: true, evidence: [assessment-profile] }
  projects: { enabled: false }
  labs: { enabled: false }
  resource_categories:
    - { name: 10 Formula Sheets, evidence: [course-site] }
sources:
  ntulearn:
    - { role: primary, destination: NTULearn, evidence: [course-site] }
evidence:
  assessment-profile:
    source: <official URL or NTULearn reference>
    checked_at: 2026-08-11
  course-site:
    source: <official URL or NTULearn reference>
    checked_at: 2026-08-11
exceptions: []
```

Every evidence entry has a non-empty `source` and a `checked_at` date in `YYYY-MM-DD` form.
`exceptions` is present even when empty. Each exception records `rule`, `reason` and a non-empty
list of evidence keys. Importer-root declarations likewise carry a non-empty list of evidence keys.
An evidence `source` naming a mirror is a citation, and MF-IMPORTER-001 says what form it takes.

**MF-DEFINITION-002 (deterministic).** Enabled contextual structure has evidence. Explicit
`unknown` is valid; invented certainty is not. Contract-version lag is an upgrade-required error,
distinguished from folder drift.

### Agent and domain controls

**MF-AGENTS-001 (deterministic).** `AGENTS.md` is the module's router, and it is fully local: it
carries no git, GitHub, pull-request, generic coding-standard or repository workflow. The current
form begins with the exact Module code and follows with Start here, Routes, Domain language,
Safety, Verify the result, and Updating these instructions, in that order. The legacy form
begins with What this folder is and continues through those same sections without Verify the result.

Routes are these nine, each a bullet opening with its area in bold and pointing at the procedure
or file the work runs by:

```text
Curation  Teaching  Cheatsheets  Tutorials  Textbooks  Tasks  Assessments  Projects/Labs  Maintenance
```

Where the Markdown Context requirement applies, Domain language points at `CONTEXT.md` for the
module's organisational terms and `docs/adr/` for its standing decisions. Read both before
classifying, naming or organising content. With a validated complete native Contract 9 generation,
read the selected Terms and Decisions for domain context.

**MF-AGENTS-002 (deterministic).** `CLAUDE.md` contains exactly a `# Claude Code` heading followed
by `Read \`AGENTS.md\` completely before working in this module folder.` It never contains an
independent rule copy. Required AGENTS pointers resolve.

**MF-AGENTS-003 (judgment).** Before writing, a route names the files and identified sections, rows,
stable keys or append positions it will edit. Authorization for the requested task persists through
its routine reversible steps. Ask only when an unresolved choice materially changes the result;
show the concrete proposed wording or operation then. Unattended, a run writes `CONTEXT.md` and
`docs/adr/` directly only with the domain-modeling discipline loaded and its tests applied, and
surfaces every such write in its report; precedent is its only resolver, and an ambiguity without
precedent parks.

**MF-AGENTS-004 (deterministic).** `AGENTS.md`, the five `docs/` procedure files and
`70 Learning/templates/preferences.md` are pinned: each module's copy is byte-identical to this
repository's canonical seed-source template in `seed-templates/`, modulo `MODULE_CODE`
interpolation. Seeding writes them from those templates and audit diffs them back against the same
files, so a copy differing by one byte is a deviation, repaired by rewriting the copy rather than by
editing it. The shared preferences file is pinned because it amends at the seeded set. A standing
preference true of one module uses the optional local overlay described below —
[`docs/adr/0027`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0027-module-controls-follow-current-practice.md).

Module-specific content never enters a pinned file; it belongs in `CONTEXT.md`, `docs/adr/`, the
Profile, or the optional module-owned `70 Learning/preferences.local.md`. That overlay holds only
standing teaching preferences for this module, is created only from actual Owner evidence, and is
read after the shared preferences. It is not seeded, pinned or inferred from one session.

**MF-CONTEXT-001 (deterministic).** Where required, `CONTEXT.md` is a glossary of the module's
organisational terms — what its material is called, and how that changes where a file goes or what
it is named. Seed its module heading, purpose and `## Language`, inventing no terms. Add a term
only after an ambiguity has been resolved. A new term appends; an existing meaning is amended in
place as the deliberate point of the change, never as a side effect of other work. The file keeps
no superseded entry.

In a validated complete native Contract 9 generation, the selected Terms and Decisions supply
domain context. An existing `CONTEXT.md` may be kept as historical material. The Context
applicability check reads the selected head and its validated generation and leaves retained files
in place. Its scope is read-only structural validation. Host admission requires its own verified
authority and evidence.

**MF-DOCS-001 (deterministic).** General documentation belongs in `docs/`, which holds the five
pinned procedure files and `docs/adr/`. Every module contains `docs/adr/`, even when it is empty.
An ADR records a standing rule this contract does not force, whose reversal would strand the
records built on it; a decision that touches one item once is a register line instead. ADRs are
numbered module-locally from `0001` and are append-only: an ADR is never edited, and a change of
mind is a new ADR superseding it. A per-item decision applying one cites it from its register
line's `evidence` field. Active tasks, deadlines and session journals are not current-state
authority.

**MF-ADMIN-001 (deterministic).** Module Admin has no subdirectories. Additional flat admin files
require a decision.

### Curation register

**MF-CURATION-001 (deterministic).** `20 Curation Register.jsonl` is empty at seed. Each later line
is one append-only curation-decision event recording schema version, stable source identity,
integration and role, observed source locator and checksum when available, decision, where the item's
content went, evidence, timestamp and any superseded event.

Version 1 uses `schema_version`, `source_id`, `integration`, `role`, `source_path`, optional
`checksum`, `decision`, conditional `destination`, `evidence`, `timestamp` and optional
`supersedes`. Its decisions are curated, source-only or requires-decision. An importer integration's
`source_path` is relative to that importer root. Integration `user` or a name ending `-manual`
explicitly marks a manual origin and may retain the absolute path where the Owner supplied it; that
path is an observed locator, not an importer root or portable pointer. Destinations and derived paths remain
module-relative. Historical integration `owner-download` is also an accepted spelling for an Owner-supplied
manual origin; new lines use `user` or a `-manual` name. The timestamp is an ISO 8601 instant;
the exact historical UTC spelling `YYYY-MM-DD HH:mm:ssZ` is read as the same instant with `T` in
memory. Other free-form and invalid dates fail. A curated event requires a destination.

An exceptional historical line with the `timestamp` key absent remains visible only when a later
fully valid version 3 event reconciles it. That event sets `reconciliation` to
`original-decision-time-unrecorded` and `supersedes` to `raw-sha256:<hex>`, where the hex is the
SHA-256 of the earlier line's exact UTF-8 bytes excluding its LF or CRLF terminator. The reference
must identify one earlier line, and only one reconciliation may identify it. The earlier line must
pass every other rule; its timestamp may be absent, never null, empty or malformed. The new event
keeps every original field and value, including unknown fields, except `schema_version`, `evidence`,
`timestamp`, `supersedes` and `reconciliation`. Its timestamp is the reconciliation append instant;
the original decision instant remains unknown. It records no new classification, copy or derived
artifact. Each numeric JSON token in both lines must retain its exact spelling after number parsing
and serialization; a token that would round or normalize blocks reconciliation, including nested
unknown fields. This conservative check applies only to reconciliation. A missing-time line without
that exact later event is invalid. Existing bytes stay intact.

A schema 3 historical `curated` line missing only the `destination` key can instead be
reconciled by a fully valid schema 3 append with
`reconciliation: "original-curated-destination-unrecorded"`. Its `supersedes` raw SHA-256 reference
identifies that exact original line; `destination_evidence` is another `raw-sha256:<hex>` reference
to a distinct, complete ordinary schema 3 curated event later than the original and earlier than
the append. Both references use the exact-byte rule above and each must match exactly one line.
The original has a valid timestamp and every other required field; a null or empty destination
is not an absent key. Original, evidence and append agree exactly on integration, source ID,
source path, role and a recorded `sha256:<64 lowercase hex>` checksum. The append takes the
complete destination exactly from the evidence event and preserves every original field,
including unknown fields, except `destination`, `evidence`, `timestamp`, `supersedes`,
`reconciliation` and the new `destination_evidence` pointer. Its timestamp records the append.
Both referenced events are ordinary events without reconciliation metadata. Each original can
be reconciled once. The exact-number-token check above applies to all three raw lines.
An intervening event for the same integration and source ID or unnumbered source path must
retain the same curated decision, full identity, checksum and destination. A contradiction
blocks reconciliation. `destination_evidence` is allowed only on this marked
append. An unmarked destination omission remains invalid. This structural check verifies the
journal references, not academic bytes; the curator independently verifies the persisted source
and canonical output against the recorded checksum before appending. Reconciliation writes no
academic material and leaves all prior bytes intact.

Version 2 adds the fourth decision `rederived`: the item's content reached the module through
derived artifacts rather than through a copy, and the line names them in `derived` — a non-empty
sequence of module-relative paths — where a curated line names a `destination`.

Version 3 adds the fifth decision `withdrawn`: the item's source has left the importer mirror, and
the item is closed. It records what became of the **source** and settles nothing about the copy —
whatever the item already placed stays exactly where it is, which is MF-CURATION-002's standing
rule rather than an exception to it. A `withdrawn` line therefore names no `destination`, no
`derived`, no `checksum` — its source is not there to hash — and no `supersedes`, so the line that
placed the copy remains the register's record of where the item went.

Readers interpret literal `null` in unused optional `destination`, `derived`, `checksum` and
`supersedes` fields as absence. A curated destination and a rederived artifact list remain required
and cannot be null; non-null fields still obey their decision-specific rules. Writers omit unused
optional fields. This compatible read interpretation leaves stored event bytes unchanged.

Every version is valid in one file. A version 1 or version 2 line stays history exactly as it
stands, so nothing migrates one and a register mixing versions is conformant.

### Task register

**MF-TASKS-001 (deterministic).** The Task Register mirrors one Module's Google Tasks list and
carries its local provenance. Each pull rewrites the rows Google owns. Read the
[`task-register` selected record](#selected-json-records) or the legacy
`00 Module Admin/30 Task Register.yaml` for an unselected Module. The following example shows
the record fields in legacy encoding.

```yaml
list_id: <exact Google Tasks list ID>
tasks:
  - task_id: <Google task ID; absent until the row is first pushed>
    title: Read the Week 03 notes
    do_date: 2026-08-21
    status: open | completed | cancelled
    notes: <mirrored Google notes>
    provenance:
      assessment: <assessment-category artifact>
      source: <NTULearn item or Curation-register pointer>
      milestone: <related Calendar milestone>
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

Enforcement stops at the activity area. What a folder inside one holds — a Lecture-unit, a
tutorial, a revision topic, a past paper — is the seeded Teaching procedure's business, and this
contract reads none of it.

**MF-LEARNING-002 (deterministic).** The Source Map declares the workspace's sources. Read the
[`source-map` selected record](#selected-json-records), whose `units` is an ordered array, or
legacy `00 Module Admin/40 Source Map.yaml`, whose `units` is a mapping. Both accept optional
`exercise_sets`. Version 8 records remain compatible. The generated module-data/1 contract
stays pinned to version 8. The Source Map workflow reads this extension.
Name each unit as the Module names its Lecture-units. Every unit carries
`topics`, `lectures`, `textbook` and `tutorials`, each of them a sequence, written out even when
empty — a unit with no textbook chapter says `textbook: []`, so a missing key is a malformed unit
rather than a quiet nothing. `topics` names ideas in the module's language. `lectures` and
`textbook` hold module-relative paths. Each `tutorials` entry is either a legacy module-relative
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
legacy single-unit records remain valid. Selection and migration alone create no coverage.

A unit may additionally carry `teaching_weeks`, as unique positive integers, and module-relative
path sequences named `supplementary_materials`, `past_papers`, `practice_tests`, or
`historical_reference`. The names distinguish current teaching sources, assessment practice, and
historical context while leaving undeclared machine fields detectable.

The legacy encoding illustrates the unit fields. The selected record stores each unit name under
`unit` and its fields under `source`.

```yaml
units:
  Week 03:
    topics: [Partial derivatives, Chain rule]
    lectures:
      - 10 Learning Materials/10 Lecture Materials/MH2100_Lecture_03A_Partial_Derivatives.pdf
    textbook:
      - 10 Learning Materials/20 Textbook Chapters/MH2100_Stewart_Chapter_14.pdf
    tutorials:
      - block: Block A
        exercises: Exercises 1-2
        sources:
          - file: 20 Tutorials/MH2100_Tutorial_03_Questions.pdf
            locator: questions 1-2
            role: questions
          - file: 20 Tutorials/MH2100_Tutorial_03_Solutions.pdf
            locator: solutions 1-2
            role: solutions
            missing: [Exercise 2]
```

Seeding writes an empty `units`, which grows as the module's material lands. A folder in
`10 Lectures` is named for a key here. Every unit-level Learning record names its governing `unit` and its
activity `target`; tutorial and past-paper targets remain distinct even when they share a unit.

## Cheatsheet artifacts

**MF-CHEATSHEET-001 (deterministic).** A cheatsheet release is one matching `.tex` and `.pdf` pair
directly in `10 Learning Materials/30 Personal Notes/`. Durable authoring, provenance, coverage,
review evidence and history live under `support/<artifact-id>/`. Reproducible fitting output lives
under `.scratch/cheatsheets/<artifact-id>/<run-id>/`. A release TeX compiles when copied alone to a
fresh directory; required TeX-distribution packages are declared prerequisites rather than hidden
file dependencies.

**MF-CHEATSHEET-002 (deterministic).** `support/<artifact-id>/manifest.yaml` declares schema version
1, the release pair, user constraints, sources with module-relative paths, locators, SHA-256 digests
and authority, a coverage table, exactly one authoring authority, release hashes and review state.
The authority is either the self-contained release TeX or an ordered list of digested fragments
under `support/<artifact-id>/content/`. A passed review names the exact released PDF hash.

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

**MF-TEXTBOOK-003 (deterministic).** The Textbook Register records one entry per cut. Seeding
writes an empty `extractions` array. Read the
[`textbook-register` selected record](#selected-json-records) or the legacy
`00 Module Admin/50 Textbook Register.yaml` for an unselected Module. The following example
shows the record fields in legacy encoding.

```yaml
extractions:
  - book: Rosen # the key, into the Shelf index
    number: 3 # as the book prints it; roman recorded verbatim
    title: Algorithms # the full table-of-contents title
    pages: [187, 244] # absolute PDF pages, inclusive
    file: MODULE_CODE_Rosen_Chapter_03_Algorithms.pdf
    source_sha256: <the book's checksum at cut time>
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
children allow nesting. The interiors of `docs`, `.scratch` and every declared importer root are
outside structural enforcement, except that `docs` holds the pinned procedure files and `adr/`
that MF-UNIVERSAL-001 names. Disposable builds inside `.scratch` follow MF-LATEX-001. `70 Learning`
is enforced as deep as MF-LEARNING-001 reaches and open below it.

## Daily Module maintenance

The scheduled Module pass follows the existing Maintenance route across the whole Module, even
when no new source arrived. Its operational coverage is import health, structure/controls,
curation, tasks/calendar, learning sources, textbooks, assessments/projects, cheatsheets/builds
and documentation/lifecycle. Each domain reports what it checked, maintained, parked, failed to
check or found inapplicable, with evidence. Coverage organises the rules below and introduces no
new universal folder or pinned file.

Mutable controls and references may be reconciled against current sources under their existing
procedures and mounted-write requirements. The approved Definition remains authority for empty
required directories. Owner-led routes retain category decisions, transitions, pinned refresh,
destructive corrections, annotated work, teaching/academic authoring and external Task/Calendar
operations. A material's presence never records mastery or learning completion.

The implementation supplies deterministic evidence before the session and checks conformance
after it. Those checks establish neither arbitrary byte preservation nor semantic correctness of
every edit. See [the morning operator procedure](operator-guide.md#morning-routine) for work orders,
private recovery artifacts, required domain evidence and the conditions for a quiet report.

## Importer roots and curation

**MF-IMPORTER-001 (deterministic).** `NTULearn` is universal. Definition may declare additional
exact automation-owned roots such as `NTULearn_Tutorial`. Their internal names are importer-owned
and exempt from folder and file naming rules. An undeclared `NTULearn_*` root requires a decision.

An importer may expose operational metadata inside its own root. NTULearn's optional
`Sync status.json` follows the separate [import-status interface](import-status-contract.md): it
reports an attempt's outcome, while `Last synced.md` is the human-readable attempt stamp.
Use the complete source walk for inventory and withdrawal evidence. A missing receipt is an
operational gap reported by `imports status`.

In a declared NTULearn root, paths of the form
`Source editions/<64 lowercase hex>/<64 lowercase hex>.json` are reserved for importer provenance.
Schema validity, source classification and byte fidelity require their own evidence. One or two
`.part-<UUID>` suffixes on a reserved path indicate incomplete publication. Other files remain
source candidates.

A control cites a mirror by one of three forms, and never by a path into its interior: an importer
**landmark**, which is `Course.md`, `Last synced.md`, `Announcements/` or a root itself; the
document's **file name**, exactly as the mirror writes it; or the document **named in words**, which
is what the importer's own generic names such as `ultraDocumentBody.md` leave no alternative to. A
path into the interior records the item's position, and a position moves whenever NTULearn inserts
above it. This binds the Profile's Evidence cells, the Definition's `evidence.<key>.source` and a
Task row's `provenance.source`. The Curation register is untouched: an importer line's relative
`source_path` records where the walk saw an item, while a `user` or `-manual` line may preserve the
absolute place the Owner supplied it. Both are observations rather than pointers —
[`docs/adr/0014`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0014-evidence-cites-ntulearn-and-never-a-path-into-it.md).

**MF-CURATION-002 (judgment).** Curation preserves an importer source and creates a renamed copy in
its canonical destination. Every source item becomes one of the decisions its schema version
carries. What the mount writes into an importer root by itself is not a source item: the arrival
walk passes over what MF-ROOT-003 names, so a mount artifact is neither curated nor parked and
nothing deletes one. A park nobody could ever clear is not a park —
[`docs/adr/0010`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0010-the-shelf-migration-is-one-settled-sheet.md) settled that for the
Textbook shelf, and an importer root asks the same question. Ambiguous placement is shown with
evidence and left uncopied until resolved.

An Owner-authorized unattended work order may delegate additive placement in existing approved
folders. Use the current source, Module context and relevant precedents to choose the canonical
destination. When the evidence supports one destination, the work order supplies the local
procedure's approval and the agent places the file, including when there is no identical precedent.
Preserve importer originals and take new names exclusively. Conflicts carry the evidence and
concrete alternatives. Occupied or edited content, destructive actions, new Definition categories
and external Task or Calendar writes remain outside this delegation.

A source update never silently overwrites a curated copy
since annotated, graded or otherwise modified; a disappeared source does not delete its curated
copy, and its departure is recorded as a `withdrawn` decision that closes the item and moves
nothing. A withdrawn item is settled for every later walk, which is what ends the daily report of a
source that is never coming back, and a source that reappears afterwards walks in as a new arrival
and is classified as one.

A withdrawal rests on a walk that completed over every declared importer root. A root that would not
read, or an importer that half-ran, leaves a mirror missing sources the site still holds, so a walk
that could not finish reports a failure and withdraws nothing, and a walk finding many standing
sources gone at once is an ambiguity to park rather than a run of withdrawals. Precedent governs a
withdrawal as it governs every other decision: the first in a module is the Owner's ruling, and
later ones follow it —
[`docs/adr/0020`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0020-a-source-that-has-left-the-mirror-is-withdrawn.md).

A placed copy differing from a source nothing has re-issued is a **standing divergence**, and it is
reported rather than decided. The source still hashes to what its standing line recorded and the
copy was annotated, graded or edited after it was placed, so this is a fact about the module's own
material rather than a question about what to curate. It takes no register line: the `curated`
decision that placed the copy still stands, and the source and the copy stay where they are. An
arrival is the other case and parks — there new bytes upstream meet a worked-on copy, and which issue the module
holds is the Owner's —
[`docs/adr/0021`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0021-a-note-is-told-and-a-park-is-settled.md).

**MF-CURATION-003 (judgment).** Where a module issues material both clean and annotated, the
annotated copy is a second curated item, sharing the clean copy's number and topic and
distinguished by the `Annotated` qualifier. The two are different artifacts with different uses, so
both lines stand and neither supersedes the other. The clean copy carries the number and the topic,
so an annotated copy arriving before one is an ambiguity to park.

**MF-CURATION-004 (judgment).** Where the same material stands at two live source paths — a site
reissuing without removing the earlier copy — the newer issue carries the curated name and the
earlier is source-only. This is not the source update MF-CURATION-002 governs: there one path's
bytes changed against a placed copy, and here two paths stand at once and build one curated name,
which the newer issue takes because it is what the course now means. The name is the material's
rather than a release's, so it holds across a reissue and a source's revision date belongs to the
line's evidence. Two sources holding different material are two items, and two sources with nothing
to say which is newer are an ambiguity to park.

**MF-CURATION-005 (judgment).** Where one source is worked into several module artifacts — a
combined document cut into a chapter apiece — the item is one `rederived` decision naming every
artifact in `derived`, and not a `curated` line per artifact. A `curated` line asserts its
destination holds the source's content, so a cut filed as one is a divergence every later walk finds
and none can settle. A `rederived` line closes the item, and a closed item owes no destination
comparison: MF-CURATION-002's standing-divergence walk reads `curated` lines, so a `rederived` item
is not reported as diverging.

This is decided per destination rather than per source, because a source cut into artifacts is often
also placed whole. A destination holding the source's own bytes is a copy and its `curated` line
stands beside the `rederived` one. MF-CURATION-003 and MF-CURATION-004 govern the neighbouring shapes, where two
sources build one or two artifacts; this one runs the other way —
[`docs/adr/0022`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0022-a-source-cut-into-many-artifacts-is-one-rederived-decision.md).

**MF-CURATION-006 (judgment).** An update arrival that a walk decides `source-only` again appends no
register line. Supersession records that a decision changed; a `source-only` line says the item stays
in the mirror and is read there, so writing it a second time records only that bytes moved, and a
register read top to bottom for a module's precedent gains nothing from a line that adds none. Every
other decision still appends, because each records something the arrival changed: a `curated` copy
was replaced, a `rederived` item's artifacts were worked again, a parked item's evidence is this
arrival's.

The importer's sync stamp is `source-only`: it carries no course material, and its content is not
rederived into a module doc, because MF-PROFILE-002 has the Profile cite that file rather than a
value read out of it. Its standing line and its MF-IMPORTER-001 landmark are both untouched — what
stops is the second copy of a decision already recorded —
[`docs/adr/0023`](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0023-a-decision-re-reached-is-not-a-decision-recorded.md).

The optional `Sync status.json` receipt is the same kind of importer-owned operational evidence:
`source-only`, cited by its file name and kept out of derived module prose. Reading it for an
operational status report creates no curation decision and changes no withdrawal precondition.

## Naming

**MF-NAMING-001 (deterministic).** Fixed paths use their exact spelling and case. Other governed
folders use Title Case with spaces and sparse numeric prefixes where specified. Grouped Tutorial
names and declared importer roots are the explicit exceptions.

**MF-NAMING-002 (deterministic).** A file deliberately placed in Learning Materials, Tutorials,
Assessments, Projects/Labs or Resources is curated. Its name begins with the uppercase module code,
then Title Case underscore-separated tokens, including uppercase initialisms and internal-capital
proper names. Source and artifact counters may use one or two digits; dates use `YYYY-MM-DD`, years
use four digits, adjacent academic-year ranges use `YYYY-YYYY`, and extensions are lowercase. A sequence number is read from the source's own naming — the
item's title, or the attachment's own filename — so an importer mirror's `NN ` prefix stays that
importer's ordering, and a source numbering itself nowhere is an ambiguity to park. Files inside
importer roots, `.scratch`, `build`, `docs`, `70 Learning`, plus root controls, are exempt, as is
`10 Learning Materials/20 Textbook Chapters`, whose names MF-TEXTBOOK-004 fixes exactly. The dedicated
`10 Learning Materials/30 Personal Notes/support/` tree is artifact-owned support and is exempt;
its release pairs outside that tree remain governed.

**MF-NAMING-003 (judgment).** New sequences default to two-digit padding; retain meaningful source
or artifact identifiers already in use. Useful qualifiers include `Questions`, `Solutions`, `Draft_01`,
`Annotated` and `Graded`. A completed file has no `Final` version suffix; `Final` names the final
examination. Avoid `(1)`, `copy` and `final-final`. On collision, compare duplicates and otherwise
add a meaningful year, sequence, source or version.

```text
MH2100_Lecture_03_Graph_Theory.pdf
MH2100_Tutorial_01_Solutions.pdf
MH2100_Midterm_2025_Graded.pdf
MH2100_Assignment_01_Draft_02.docx
MH2100_Quiz_02_2026-09-14_Graded.pdf
```

The shared naming owner also exposes read-only `module-artifact-naming/1` proposals.
[ADR 0046](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0046-artifact-naming-is-evidenced-and-complete-set.md) records their separate
version boundary. A resolved proposal does not admit those names for a contract-7 Module or
change the category paths above.

## LaTeX builds

**MF-LATEX-001 (deterministic).** Keep `.scratch` at module root as an open disposable interior,
including build output and runtime dependencies. Do not seed a module-root `build/`. Outside
`.scratch`, create `build/` beside each compilation workspace only when LaTeX appears. Simple files sharing a directory may share its build directory; independent
projects use independent builds. Put user-facing PDFs beside their source or in `50 Submissions`.

## Audit language

A deviation is a current mismatch with an applicable contract rule. Drift is a change between
observations. An audit observation preserves inventory and conformance evidence; restoration
requires the separately verified recovery copies in the repair procedure.

A pinned control is checked against the seed source. A written control is checked against
its own required structure. Keep target-specific facts in the target's controls.

## Auditing and lifecycle

**MF-AUDIT-001 (deterministic).** Audit evaluates rules, not exact-tree equality. A rule result is
`pass`, `fail`, `warning`, `manual-review`, `requires-decision` or `not-applicable`; every non-pass
includes evidence and applicability reasoning. Missing/unavailable metadata is never equality.

**MF-AUDIT-002 (deterministic).** Current mismatch is deviation. Drift is changed conformance
between complete observations. Observations contain paths and metadata, never file contents, and
are append-only outside git until explicit compaction is approved.

**MF-AUDIT-003 (deterministic).** Only the configured active-semester monitoring cohort is audited
continuously. Past and future modules are audited or changed only after a user request or an agent
proposal the user accepts. Historical migration findings are enabled explicitly and never mutate
their target.

**MF-TRANSITION-001 (judgment).** A folder whose Definition lags the current contract version
reaches it by **transition**, one module at a time. An agent diffs the current structure against
what the folder holds and drafts where each module-local item the pinned structure cannot keep is
re-homed — organisational terms to `CONTEXT.md`, standing rules to `docs/adr/`, module facts to the
Profile — then shows the Owner the diff and the plan together; their yes on that module is the
approval to apply it. Transition writes the control files this repository authors and moves
documents; it reads academic contents and leaves them where they are, so it binds no recovery
snapshot and no Drive-ID inventory — that evidence is repair's, proportionate to relocating real
coursework. Every write follows `docs/agents/safe-drive-testing.md`. The Definition's
`contract_version` moves last, once the structure it declares is there.

## Deferred work

Two remainders are future work. **Weekly whole-session study orchestration** — planning a week of
study across a module's units and driving the sessions that carry it out — is not what the daily
curation procedure delivers; that procedure places the day's arrivals and stops there. **Autonomous
module-specific instruction evolution** — a module rewriting the procedures it runs on from what it
learns — stays outside every agent's authority; a pinned file changes in this repository and
reaches modules by seeding. The contract defines the interfaces both must respect; it does not
claim they exist.
