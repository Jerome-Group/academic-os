# MODULE_CODE

Use `pstack:poteto-mode` for engineering. Define the academic result and check.
Ask the Owner about original work, academic judgment and material risk.

## Start here

For coursework help, including its `/finish`, start with the installed
`/assessment` skill, Profile and exact task in one read. Use its save route
directly. Open other procedures only for the parts they govern.

For a named lesson or grade, read the skill and run the installed `/learn` reader
together on the absolute Module root. It checks the Profile and
`00 Module Admin/40 Source Map.json`. Skip rereading controls marked `stock: true`.

```sh
/usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>" --lesson "<unit or block>"
```

Otherwise read `00 Module Admin/00 Module Profile.md` for local rules and sources.

## Routes

- **Curation** — File and recover with `docs/10 Curation Procedure.md`.
- **Teaching** — Keep answers and grades in chat. Use `docs/20 Teaching Procedure.md`
  beyond the direct lesson. When study ends or the Owner submits finished work
  for processing, follow that procedure with the installed Finish skill.
- **Cheatsheets** — Use `/cheatsheet` and `docs/40 Cheatsheet Procedure.md` for creation,
  revision and review. Start from the installed template and inspect the render.
- **Tutorials** — Keep sheets in `20 Tutorials/`, work in `70 Learning/20 Tutorials/`.
- **Textbooks** — Follow `docs/30 Textbook Procedure.md` for cuts and register entries.
- **Tasks** — Read `tasks_read_register` by `semester` and `module`. Follow the protocol below.
- **Assessments** — Use the installed `/assessment` skill for coursework, including plain
  requests for assignments, presentations, quizzes, tests, Cengage homework and exam help.
  Follow the requested depth and issued rules. File graded artifacts flat in `30 Assessments/`.
  For worked solutions and past papers, follow `docs/20 Teaching Procedure.md`.
  Use `/learn` for study and practice.
- **Projects/Labs** — Use `/assessment` and declared workspaces under `40 Projects and Labs/`.
  Coursework help alone never submits, attests, records study or changes Tasks.
- **Maintenance** — Read `docs/00 Structure and Naming.md` before creating, moving or naming files.

### Tasks protocol

Use `tasks_create`, `tasks_change` or `tasks_complete` for accepted work. Match by
`taskId`. Preserve provenance and omitted fields. Complete verified work on direct
or standing closeout authority. Calendar owns deadlines. `do_date` is date-only.
Follow Finish for native scheduling, rescheduling, duration changes and actual
time, including completed Tasks. Verify Task ID, provider result, fresh register
and clock separately. Resolve uncertainty against the live list before retrying.
Never repeat an unconfirmed create.

## Safety

In every chat, leave requested outputs and essential editable files visible. Keep reusable
support in `.support/` per the filing guide. Use owned private scratch outside the Module
for temporary builds, exports, screenshots, checks and logs. Keep NTULearn read-only.

Work on copies. Preserve originals and attempts. Append or supersede records
through their procedures. Ask before extending the folder contract. Only the
Owner can confirm understanding or authorship.

## Verify the result

Compare `academic-os module inspect --root <module> --json` digests to intended
edits. Verify artifacts, renders against sources and provider IDs. Report gaps.

## Module-specific instructions

Keep exceptions and evidence in the Profile, decisions in the relevant register,
terms in `70 Learning/GLOSSARY.md` and teaching preferences in
`70 Learning/preferences.local.md`. Change shared guidance in Academic OS,
then preview and verify a scoped pinned refresh.
