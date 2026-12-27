# MODULE_CODE

Use `pstack:poteto-mode` for engineering. Define the academic result and its check.
Ask the Owner about academic judgment, original work and material risk.

## Start here

For a named lecture unit or practice block here, run the installed `/learn` reader
on the absolute Module path. It checks the live Profile and
`00 Module Admin/40 Source Map.json`. If given just the skill path, read
its `SKILL.md` in that first source call too.

```sh
/usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>" --lesson "<unit or block>"
```

For other work, read `00 Module Admin/00 Module Profile.md` for local rules and
sources. Before creating, moving or naming files, read `docs/00 Structure and Naming.md`.

## Routes

- **Curation** — Use `docs/10 Curation Procedure.md` for manual filing and recovery.
- **Teaching** — Follow `docs/20 Teaching Procedure.md` for the exact target and latest
  request. When the Owner clearly ends study or hands in a finished attempt for
  processing, use the installed Finish skill with that procedure. Keep an answer
  or grading request alone in chat.
- **Cheatsheets** — Use `/cheatsheet` and `docs/40 Cheatsheet Procedure.md` for creation,
  revision and package review. Start from the installed template and inspect the render.
- **Tutorials** — Keep issued sheets in `20 Tutorials/`. Work in `70 Learning/20 Tutorials/`
  following `docs/20 Teaching Procedure.md`.
- **Textbooks** — Use `docs/30 Textbook Procedure.md` for cuts and register entries.
- **Tasks** — Use `tasks_read_register` and the Tasks protocol below.
- **Assessments** — Place graded artifacts in `30 Assessments/`. For worked solutions and
  past papers, follow `docs/20 Teaching Procedure.md`.
- **Projects/Labs** — Use the declared workspaces under `40 Projects and Labs/`.
- **Maintenance** — Use `docs/00 Structure and Naming.md` to check structure and placement.

### Tasks protocol

Read the live register with `semester` and `module`. Use `tasks_create`, `tasks_change`
or `tasks_complete` for accepted work. Select existing tasks by `taskId`. Preserve omitted
fields and provenance keys. Complete the exact Task when verified work supports the Owner's direct request or standing closeout instruction.
`do_date` is date-only. Follow the installed Finish skill's native Task timing procedure
for initial scheduling, rescheduling, duration changes, and actual work matching. Calendar
owns deadlines.

Check the exact Task ID, provider result, and fresh register. A pending clock can accompany a
settled Task write. Reconcile an uncertain result against the live list before retrying the same
operation. Never repeat an unconfirmed create.

## Safety

Preserve private source originals, issued material and Owner attempts. Work on copies.
Append or supersede records through their owning procedures. Ask before adding structure
outside the contract. Only the Owner can confirm understanding or authorship.

## Verify the result

Validate record edits with `academic-os module inspect --root <module> --json` and compare the
returned digests to the intended files. Verify the changed artifact or provider ID. Check
rendered pages against their sources and name unresolved results.

## Module-specific instructions

Keep durable local exceptions and their evidence in the Profile. Record one-off decisions
in the relevant register, subject terms in `70 Learning/GLOSSARY.md` and standing teaching
preferences in `70 Learning/preferences.local.md`. Change shared guidance in Academic OS,
then preview and verify a scoped pinned refresh.
