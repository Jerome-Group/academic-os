# Learn routes

## Find the teaching folder

- For an absolute path, resolve that exact directory. A personal teaching workspace
  can live outside the semester tree, including under Research. Verify the live router
  and any Profile it names. Personal selection is explicit.
- With a module code or `review <module code>`, resolve that code even when a different
  Module is current. Check both standard Drive mounts in one Bash invocation. Set
  `code` to the exact uppercase Module code from the request.

  ```bash
  set -o pipefail
  shopt -s nullglob
  for folder in "$HOME"/Library/CloudStorage/GoogleDrive-*/"My Drive"/Modules/*/"$code" \
      /Volumes/*/"My Drive"/Modules/*/"$code"; do
    if [[ -d "$folder" ]]; then (cd -P -- "$folder" && pwd -P) || exit; fi
  done | /usr/bin/sort -u
  ```

- With no explicit folder or code, reuse the current Module when the working directory
  or this conversation establishes its exact root. Check the live controls before teaching.
  Ask when a path is relative, no Module matches, or distinct Modules match.

State the resolved folder alongside the answer. Require an ordinary, materialized
folder and the controls needed for the requested action. Stop on absence or an unresolved
placeholder that prevents that action. Use the full routes below for named finals
and other listed special cases, even when grading one question. For ordinary
Module chat, return to the [`--lesson` command](SKILL.md) with the resolved
root and exact unit or block.

## Read the selected sources

- Start with the requested source or annotation. For an original document request,
  open the exact file in chat. Confirm visible delivery when observable and distinguish
  a queued open from a visible tab. Begin explaining from checked bytes while a tab,
  provider or build is pending.
- Batch independent reads of mapped ordinary files inside the resolved Module.
  Use the issued question and shared instructions to locate the requested part.
  Check printed and physical pagination before quoting. For entirely permitted pages
  run `pdftotext -f FIRST -l LAST -layout FILE -`. Inspect renders for figures,
  signs, notation and layout.
- When a page mixes permitted and reserved answers, isolate the permitted region
  before displaying text or pixels. Use a verified part boundary and crop with
  `-x X -y Y -W WIDTH -H HEIGHT` on that page. If the boundary is uncertain,
  skip that key and grade from the question and checked reasoning. Label estimates.
- If the map gives a legacy path or omits an attempt, scheme or prior record,
  search the exact activity folder, the issued source's directory or the relevant
  area's `records/`. Use the target and its mapped unit names to find candidates.
  Use record scope, date, supersession and source evidence to check applicable results.
  Batch remaining reads whose paths are known while narrowing any missing path.

## Other source routes

For an exact link lookup, check identity and access and return the link. Use the Source
Map if it establishes the locator.

For a personal or custom local route, continuation, named final or Final Review,
artifact, record, Task work or Finish, batch the live router, named Profile, full procedure
and preferences named in the Teaching Procedure. Require materialized, readable `70 Learning/`.
Check the Source Map with the copied reader. Use this route also when the copied reader
predates `--lesson`. Reuse checked controls while current.

```sh
/usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>"
```

Append `--target "<exact name>"` to also get a selection for a named unit, tutorial block
or exercise set. The reader checks the entire map. Names match regardless of case,
spacing and numeric padding. Use the ordered `units` and `exerciseSets` for cross-target work.

For an explicit personal workspace, append `--personal` to also check the current
ordinary Module Definition and return its identity and digest. A standalone workspace
with no academic term uses its uppercase letters-only filing code and `"unknown"`
for both `offering.academic_year` and `offering.semester`. Require `MF-ROOT-001` and
`MF-DEFINITION-001` exceptions with reasons and declared evidence. Use the local route.
After changing a personal control, verify all four records on the configured host
with `academic-os module inspect --personal --root "$module_root" --json`.

For recordings, use the reader with `--week N` (1–13) to locate transcripts.
Select the requested Markdown or TXT transcript by date and purpose. A teaching-week
Monday marks an unknown recording date. Follow the Teaching Procedure's practice rules.

## Continue an activity

Resolve the exact area and target under **Session path → 1. Resolve the activity and target**.
Prefer an already identified, current numbered record. When Finish inspection can save a
wider search or recover needed receipts, use `action: "inspect"` with the configured
Module `target` and `recordCursor: {area, target}` for the exact work name or issued paper
questions path. A broad latest record is a clue when the activity is unclear.
Skip inspect for a straightforward mounted read or a local-only route. Reuse exact
current source and record reads. Resume the exact paper, edition, activity, subpart
and attempt page span. A cited comparison paper has its own progress. Preserve the
active practice boundary across pauses and linked selections.

If the cursor is missing, ambiguous, stale or unavailable, check the numbered Markdown
in the relevant area's `records/`. Use verified scope, session dates, supersession and
linked sources or artifacts to find the latest applicable work. Exclude unrelated records from the academic read.
When chronology stays unclear, continue from corroborated work and ask only if a choice
changes what to teach. Read Task state when the work depends on it.
Recover the exact Finish receipt and verify the Task before dependent effects.

## Teach or guide the requested activity

For a named final or Final Review, follow the live procedure's **Past finals** route.
Start the explanation as soon as the relevant sources are checked. Follow the Owner's
latest scope and practice preferences. When writing or revising teaching TeX, use the
[artifact verifier](artifacts.md) and the live procedure's review requirements.

For `/finish`, “finish”, or a wrap-up request, load the installed Finish skill with the exact
scope and live Teaching Procedure. Carry forward existing record and Task bindings.
