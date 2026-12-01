---
name: cheatsheet
description: Prepare or revise a cheatsheet with source coverage, bound build evidence and portable review.
disable-model-invocation: true
argument-hint: "[module code] <assessment name | create | revise | audit | verify | package-review>"
---

# Cheatsheet

Route the Owner's requested cheatsheet operation into one module. Conduct lives in the selected
module's pinned procedure; follow that procedure when this route and it differ.

## 1. Find the module

For an assessment-only request, run `scripts/find-candidates.zsh` from the working directory. It
identifies a Module from its local controls. An explicit Module code selects the two standard Drive
mounts and deduplicates resolved paths. Ask when there is no candidate or several distinct matches.
State the resolved folder.

Completion: exactly one module folder is selected.

## 2. Load local authority

Read the selected folder's `AGENTS.md` and `docs/40 Cheatsheet Procedure.md`. Identify its control
authority with `academic-os migration read-records --root <module-root> --json`.
For `canonical`, run `academic-os module inspect --root <module-root> --json` and require
`validated-module-data`. Use that generation's Profile, Definition and Source Map.
For `selected`, read the Module Profile and use the selected immutable Definition and Source Map.
For `legacy`, use the Module Profile and legacy YAML controls. Resolve invalid selectors, hashes
or missing authoritative roles before proceeding.
Follow further pointers only for branches the requested operation reaches.

Completion: the requested operation, artifact if supplied, user constraints and applicable local
instructions are identified.

## 3. Run the operation

An assessment name means prepare: create, or revise the one release for the same assessment.
Follow the pinned procedure for every operation. On create/revise, activate
[the required pstack skills](references/verification-skills.md) at the indicated steps.
Run bundled `scripts/cheatsheet-tool.mjs schema` before creating evidence. The helper needs Node 24
and runs against a Module root. Use the [JSON manifest example](references/manifest-example.json)
for the canonical JSON record shape. New/revised releases use `manifest.json`; preview deterministic
encoding with `manifest-json`. Preserve historical YAML and frozen packages as issued. Record a passed review only with the exact reviewed PDF digest.
Keep optional construction provenance separate from the top-level TeX authoring authority.
For open book, use `open-book`, two columns, and an 8-point body for the example's default.
Set the page limit from the assessment rules. For create/revise, emit `scripts/cheatsheet-tool.mjs template --mode dense` (or `open-book`)
into a new staged TeX file; edit only its marked content. Use `--template canonical` with audit,
verify and package-review. Historical unchanged releases use `--template historical` for verify/package-review and retain their bytes.
The dense command emits a filled two-sided specimen. Replace its example mathematics with the
Module's content and set the four entry and four continuation guides for each physical page.
Read the [layout interface](references/layout-interface.md)
before drafting or auditing.
Make routine scope, source, layout and prioritization decisions from the evidence in the Module.

Completion: the procedure's completion criterion for the selected operation is satisfied and the
handoff names the release pair and exact verification/review state.
