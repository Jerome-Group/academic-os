---
name: cheatsheet
description: Locate a published formula, or prepare or revise a cheatsheet with source coverage, bound build evidence and portable review.
disable-model-invocation: true
argument-hint: "[module code] <assessment name | create | revise | audit | verify | package-review | locate>"
---

# Cheatsheet

Use the selected Module. If unknown, run the installed `scripts/find-candidates.zsh`
from the caller's working directory, passing the Module code when given. Check the
Profile and local rules. Ask only if the relevant Module remains ambiguous.

## Find an entry during study

Read the local rules, Profile and release pointers together. For an authored
sheet, match the assessment and edition against the title, scope and PDF in
`10 Learning Materials/30 Personal Notes/support/*/manifest.json`. Skip build,
package and history copies unless requested. The installed helper checks the
manifest's PDF digest. Search a short printed label.

```sh
node "$cheatsheet_skill/scripts/cheatsheet-tool.mjs" locate \
  --module-root "$root" --manifest "$relative_manifest" --query "$label" \
  --crop-directory "$new_external_directory"
```

For an issued or older PDF, replace `--manifest` and its path with
`--pdf "$relative_pdf" --pdf-sha256 "$expected"`. Take the expected digest from
the exact curated attachment (`placement.destination` and `sha256` in
`00 Module Admin/20 Curation Register.jsonl`), Profile or release checksums.
A hash of the PDF alone cannot verify its edition. Resolve conflicting evidence
before claiming a location. For a position question on this route, add
`--crop-context page` when the whole page is permitted. Inspect the overview
alongside the crop. Reuse verified passages and crops across follow-ups.

- Inspect the crop for merged columns or clipped math. Extend an incomplete
  excerpt from the verified page before showing it. Give the PDF page, visible
  column or position and printed cue. Quote the words exactly and typeset
  the formula in LaTeX. Use the actual crop for a visual request.
- A literal miss can reflect wording, symbols or a line break. Check the rendered
  section and retry a printed fragment. Resolve ties against the surrounding text.
  Check beyond the crop for distant equations or conditions before claiming absence.
- For an application question, explain what the sheet supplies. State and
  test every hypothesis, work the deciding step and say what follows if
  the test fails. Keep the math in LaTeX.
  For a requested future change, record only the selected gap, example and exact
  release location at the requested destination or in the session record on Finish.
  Leave the sheet intact until revision is requested.

## Create, revise or audit

Read its `AGENTS.md` and `docs/40 Cheatsheet Procedure.md`.

- For create or revise, start at **Resolve assessment context and enumerate sources**. Use the bundled
  `prepare` report to read the Profile and the JSON Definition and Source Map at the reported
  paths and digests. Resolve gaps that affect scope and permission.
- For audit, verify or package-review, start with the existing release manifest and cited evidence.
  Prepare again when the request needs current assessment facts.

Use Node 24 and the installed `scripts/cheatsheet-tool.mjs`. Run `schema` for command inputs.
For creation or revision, follow the pinned procedure through verification and report the release pair
and exact review state. Use the [layout interface](references/layout-interface.md) and
[JSON manifest example](references/manifest-example.json) where the procedure calls for them.
