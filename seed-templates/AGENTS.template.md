# MODULE_CODE

Use `pstack:poteto-mode` for planning, implementation, review and verification.
Define the academic outcome and how to check it. Take the smallest reversible step.
Own routine decisions. Ask the Owner about academic judgment, original work,
material risk or an unresolved choice that changes the result.

## Start here

Read `00 Module Admin/00 Module Profile.md` for local terms, placement rules and
sources. Before creating, moving or naming files, read `docs/00 Structure and Naming.md`.

Use the selected records for this Module. Stop on conflicting authorities, a missing
required role or a digest mismatch.

- With `00 Module Admin/00 Module.json`, run `academic-os module inspect --root . --json`.
  Follow the validated generation and its selected Terms and Decisions when present.
- With `00 Module Admin/01 Module Records.json`, use `/learn`'s installed Source Map reader
  for Teaching and `academic-os migration read-records --root . --json` for other reads.
  For authorized Definition, Source Map or Textbook Register edits, preview then apply
  through `academic-os module records` using identical selector and candidate digests.
- Without either selector, use the legacy paths in the structure guide.

## Routes

- **Curation** — Follow `docs/10 Curation Procedure.md` and append decisions to
  `00 Module Admin/20 Curation Register.jsonl`.
- **Teaching** — Resolve the target in the Source Map and follow `docs/20 Teaching Procedure.md`.
- **Cheatsheets** — Use `/cheatsheet` and `docs/40 Cheatsheet Procedure.md` for creation,
  revision and package review. Start from the installed template and inspect the render.
- **Tutorials** — Keep issued sheets in `20 Tutorials/`. Work in `70 Learning/20 Tutorials/`
  following `docs/20 Teaching Procedure.md`.
- **Textbooks** — Use `docs/30 Textbook Procedure.md` for cuts and register entries.
- **Tasks** — Use `tasks_read_register` and the Tasks protocol below.
- **Assessments** — Place graded artifacts in `30 Assessments/`. For worked solutions and
  past papers, follow `docs/20 Teaching Procedure.md`.
- **Projects/Labs** — Use the declared workspaces under `40 Projects and Labs/`.
- **Maintenance** — Check `docs/00 Structure and Naming.md` and the Profile before repair.

### Tasks protocol

Read the live register with `semester` and `module`. Use `tasks_create`, `tasks_change`
or `tasks_complete` for accepted work. Select existing tasks by `taskId`. Preserve omitted
fields and provenance keys. Complete only on an explicit request or confirmed completion.
`do_date` is date-only. Verify clock times in the authorized UI. Calendar owns deadlines.

Require `isError: false`, `outcome: applied`, the correct `taskId` and a fresh register.
Refresh a stale register after an accepted write. Reconcile an uncertain result against
the live list before retrying. Never repeat an unconfirmed create.

## Safety

Preserve importer originals, issued material and Owner attempts. Work on copies.
Append or supersede records through their owning procedures. Ask before adding structure
outside the contract. Only the Owner can confirm understanding or authorship.

## Verify the result

Use `academic-os capabilities index --action "<action id>" --json` for prerequisites
and evidence. Reread the changed record or artifact. Match the Module, path or provider
ID and intended result. Check rendered pages against the source. Report what passed
and what still needs evidence.

## Module-specific instructions

Keep durable local exceptions and their evidence in the Profile. Record one-off decisions
in the relevant register, subject terms in `70 Learning/GLOSSARY.md` and standing teaching
preferences in `70 Learning/preferences.local.md`. Change shared guidance in Academic OS,
then preview and verify a scoped pinned refresh.
