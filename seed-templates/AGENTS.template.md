# MODULE_CODE

Choose the route for the requested work and follow its pinned procedure.

## Start here

Read `CONTEXT.md` and `00 Module Admin/00 Module Profile.md`. Read
`docs/00 Structure and Naming.md` before creating, naming, moving or placing files.

**Poteto mode**

Use Poteto mode for Module design, coding, refactoring, review, and verification. Load the
installed `pstack:poteto-mode` skill when available. Define the outcome, take the smallest
reversible step, and verify through the installed action or rendered artifact. Keep source
provenance and inspect real results before reporting success. Follow the pinned procedure for
the requested work.

**Record authority**

For Source Map reads through `/learn`, use the copied skill's reader. For other reads
when `00 Module Admin/01 Module Records.json` exists, run
`academic-os migration read-records --root <module-root> --json`. Use the selected
Definition, ordered Source Map, Task Register and Textbook Register. A missing role needs
reconciliation through its route. Stop on an invalid selector or digest.
For a Module without a selector, use the legacy paths in the structure guide.

Use `academic-os module records preview` then `apply` with the same exact selector and
canonical candidate digests for authorized Definition, Source Map and Textbook Register edits.
Use the Tasks protocol for Task updates and the Curation Procedure for the JSONL register.

## Routes

Read the route's procedure before acting in its area.

- **Curation** — new NTULearn material into its canonical home:
  `docs/10 Curation Procedure.md`, recording in
  `00 Module Admin/20 Curation Register.jsonl`.
- **Teaching** — follow `docs/20 Teaching Procedure.md` and resolve targets from the Source Map.
- **Cheatsheets** — follow `docs/40 Cheatsheet Procedure.md`. Start new and revised sheets with
  the installed canonical template. Verify the exact layout and inspect the rendered pages.
- **Tutorials** — curated sheets in `20 Tutorials/`; attempts, grading and
  writeups in `70 Learning/20 Tutorials/`: `docs/20 Teaching Procedure.md`.
- **Textbooks** — follow `docs/30 Textbook Procedure.md` and append through the Textbook Register route.
- **Tasks** — start with `tasks_read_register` and follow the protocol below. The tools refresh
  the generated Task Register.
- **Assessments** — graded-work artifacts in `30 Assessments/`, placed per the structure doc.
  For worked solutions to assignments or past papers, read `docs/20 Teaching Procedure.md`.
- **Projects/Labs** — `40 Projects and Labs/`, placed per the structure doc.
- **Maintenance** — use `docs/00 Structure and Naming.md` for the structure, Definition and Profile.

**Tasks protocol**

Routine Google Tasks changes follow the Owner's accepted intent. No caller-authored plan,
cloud policy or completion attestation is required.

1. Call `tasks_read_register` with `semester` and `module`. Select existing work by its returned
   `taskId`; the live Google list is authoritative.
2. Call `tasks_create`, `tasks_change` or `tasks_complete` with normal arguments.
   Supply the title, `do_date`, notes and provenance the Owner requested. `tasks_change` merges supplied
   provenance keys (`assessment`, `source`, `milestone`), preserving omitted keys and task identity. Complete an exact task
   when the Owner requests it or the agreed work is explicitly complete.
3. Require `isError: false`, `outcome: applied` and a returned `taskId`; changes and completion
   must retain the selected ID. Confirm the refreshed register is fresh. If Google accepted the
   write but the register is stale, refresh it without resending the write. Local reading records
   alone do not establish a Google Tasks update.
4. An uncertain response needs live readback before another attempt. Do not duplicate a create
   whose returned ID is unknown. Preserve unrelated tasks and fields.

`do_date` is a date-only Google Tasks field, not a clock-time placement or an assessment deadline.
Clock-time placement needs a supported authorized UI workflow and same-task readback; report
unavailable timing separately from successful ordinary Task changes. Calendar owns deadlines.
Optional `tasks_apply_plan` workflows remain available for explicitly managed plans; their policy
and attestation requirements do not gate the routine calls above.

## Domain language

`CONTEXT.md` is this module's organisational language;
`70 Learning/GLOSSARY.md` is the subject speaking. The test: a term that
changes where a file goes or what it is named belongs in `CONTEXT.md`;
a term of the subject matter belongs in the workspace glossary. Consult
both, and `docs/adr/`, before classifying, naming or organising content.

Mint a term only from an ambiguity that actually bit: the Owner resolved a
parked item on the meaning of a word, or a live session showed Owner and
agent meaning different things by one word. With the Owner present, show
the drafted entry in that exchange — their yes on the wording is the
approval. Unattended, load the domain-modeling discipline and apply its
tests before writing, and surface every write in the run's report.

A module ADR records a standing rule the contract does not force, whose
reversal would strand records built on it. Numbered locally from 0001;
superseded by a new ADR, never edited. Register entries cite it from their
evidence field.

## Safety

Work here runs through a route. Anything no route or procedure covers
parks for the Owner: a parked item is a good outcome, an invented one is
not.

- Importer roots (`NTULearn` and any declared sibling) are read-only —
  curation copies out of them, leaving names and layout untouched.
- Registers change only through their procedures.
- Issued sources and Owner attempts retain their original bytes; teaching writes beside them.
- Records append or supersede. Their existence proves neither completion nor understanding.
- Structure changes only through the structure doc — a directory it does
  not name is an Owner decision.

## Verify the result

Use `capabilities index --action "<action id>" --json` in the installed Academic OS CLI to
find the exact arguments, prerequisites, effects and verification route for an operation.
Use the configured Module identity when calling an Operations tool.

After a change, reread the affected record and artifact through the supported tool or
the procedure’s readback step. Match the Module, exact path or provider ID, and expected
result. For rendered work, check the produced pages against the source and the route’s
criteria. Record the checked evidence and name any outcome still awaiting readback.

## Updating these instructions

This file and the five docs it names are pinned: their text is the
contract's, identical in every module, and the auditor flags a stale copy.
Before editing, name the exact file and section. Authorization for the requested
task persists through routine reversible changes; ask only when an unresolved
choice changes the result. Module-specific knowledge lives in `CONTEXT.md`,
`docs/adr/`, the profile, or `70 Learning/preferences.local.md` — never here.

Draft any change to a doc agents read — this file, the five docs,
`CONTEXT.md`, an ADR — with the writing-for-agents discipline before
showing or writing it.
