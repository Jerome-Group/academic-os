# Seed-source templates

Seed writes pinned files into Module and Research-project folders. Audit checks each shared copy
against its template. The Module router, five procedures in `docs/` and shared teaching
preferences are pinned under MF-AGENTS-004.

`research-project/` mirrors a Research-project folder. RP-AGENTS-004 pins `AGENTS.md`, the four
numbered procedures and the `60 Templates/` descriptors `deliverable-check.md`, `meeting-note.md`,
`promotion-record.md` and `session-record.md`. The caller supplies the Profile and Definition.
Local TeX and preferences are editable.

Module `docs/40 Cheatsheet Procedure.template.md` is the conduct source reached by the
user-invoked `/cheatsheet` router.

## The path is the destination

Remove the `.template` infix to get the Module destination. For example,
`docs/00 Structure and Naming.template.md` seeds `docs/00 Structure and Naming.md`.

Render `MODULE_CODE` in Modules and `{{PROJECT_NAME}}` in Research projects. The shared
Research router reads the version-4 JSON controls.

## Editing shared files

Keep the shared router in `AGENTS.template.md`. Put local rules and evidence in the owning
Profile, one-off decisions in registers and teaching preferences in the local preference file.
Use `writing-for-agents` and `pstack:no-prose` for guidance changes. Update the matching
[Module](../docs/module-folder-contract.md) or [Research](../docs/research-project-folder-contract.md)
contract with the implementation. Preview a [scoped refresh](../docs/operator-guide.md) and
preserve local knowledge before replacing shared files. Locally editable templates and existing
academic artifacts stay with their owners.

## LaTeX templates

The ordinary teaching types use `preamble.tex`. The cheatsheet specimen uses
`mathematics-cheatsheet-preamble.tex` and `chatgpt-logo.tex`. A type file loads its preamble
beside itself in `templates/` or two levels above a working copy.

Run `npm run templates:check` to compile the seeded filenames and support files in an isolated
workspace.
