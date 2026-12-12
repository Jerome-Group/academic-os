# Seed-source templates

The canonical bodies of pinned files seeded into Module and Research-project folders. Seeding writes
them into a new target; audit diffs each pinned copy back against its aggregate's templates. These
files, and never a copy in Drive, are what "pinned" means.

## What reads them

`AGENTS.md` and the five `docs/` templates are what `src/seed/create-module-seed-plan.ts` writes
into a module folder, and what `src/conformance/validate-pinned-documents.ts` diffs each module's
copy back against under MF-AGENTS-004.

`research-project/` mirrors a Research-project folder. Its `AGENTS.md` and four numbered
procedures are pinned under RP-AGENTS-004; its controls and Research templates are canonical seed
bodies, with caller-supplied Profile and Definition taking their two destination paths. Research
templates are starting interfaces rather than pinned local instructions.

Module `docs/40 Cheatsheet Procedure.template.md` is the conduct source reached by the
user-invoked `/cheatsheet` router.

## The path is the destination

A template's path here is its path inside the module folder, with `.template` before the
extension: `AGENTS.template.md` seeds `AGENTS.md`, and `docs/00 Structure and Naming.template.md`
seeds `docs/00 Structure and Naming.md`. The infix is what keeps a module's router from being read
as instructions for this repository, and it is what marks a file as seeded — this README carries no
infix and reaches no module.

Render `MODULE_CODE` in Modules and `{{PROJECT_NAME}}` in Research projects. The shared
Research router uses JSON record paths. The renderer substitutes the retained YAML paths for
version 3. Only format-specific seed bodies need a version override.

## Editing and publication

Keep the shared router in `AGENTS.template.md`. Put local rules and evidence in the owning
Profile, one-off decisions in registers and teaching preferences in the local preference file.
Use `writing-for-agents` and `pstack:no-prose` for guidance changes. Update the matching
[Module](../docs/module-folder-contract.md) or [Research](../docs/research-project-folder-contract.md)
contract with the implementation. Preview a [scoped refresh](../docs/operator-guide.md) and
preserve local knowledge before replacing shared files. Locally editable templates and existing
academic artifacts stay with their owners.

## The LaTeX set

`70 Learning/templates/` seeds seven artifact types, their preambles, a portable logo dependency
and `preferences.md`. The six ordinary teaching types retain their shared `preamble.tex` and
existing appearance. `mathematics-cheatsheet.tex` is the filled original specimen for the separate
compact monochrome interface in `mathematics-cheatsheet-preamble.tex`; `chatgpt-logo.tex` carries
its local vector asset. Type files carry semantic structure and content. Their selected preamble
carries visual decisions, including fixed typography and the actual font sizes used by large
operators.

Two things a reader would otherwise find out the hard way:

- **A type file reaches its selected preamble from either place.** Its input line tries the
  preamble beside it and falls back two levels up, so the same file compiles here in `templates/`
  and as a copy in a unit folder, with no path to edit.
- **They compile in their seeded form, not this one** — here support files still carry the
  `.template` infix. `npm run templates:check` materializes seeded filenames in a temporary
  workspace and compiles each document against its declared support files. CI runs the same check
  after installing TeX Live.
