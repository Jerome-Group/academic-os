---
name: learn
description: Teach one Module or explicit personal-workspace target directly, or guide the practice the Owner requests.
disable-model-invocation: true
argument-hint: '[module code | "absolute teaching-folder path"] [what to work on]'
---

# Learn

## Named chat lesson

Once the standard Module root is resolved, make this the first source call for a direct
named lecture, practice question or grading request. Pass the exact unit or block name
(`Practice A` for `Practice A Q4`). See Continue an activity for a follow-on session, or
Other source routes for a named final or custom route.

```sh
/usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>" --lesson "<unit or block>"
```

Read the returned router, Profile, procedure, shared preferences and optional local
preferences in order. Follow applicable local pointers. The reader omits the stock
procedure tail and returns an older or edited tail in full. Stop on a linked, changed or
unmaterialized control refusal. A unique name yields `selection` with its mapped units
and source roles. An unknown or ambiguous name yields the full checked map in the same call.

Use the mapped paths and the latest request to choose source roles and permitted passages.
Search only the relevant activity or unit for a missing path. Read identified independent
sources together, then teach or grade under the live procedure.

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
placeholder that prevents that action.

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

For recordings, use the reader with `--week N` (1–13) to locate transcripts.
Select the requested Markdown or TXT transcript by date and purpose. A teaching-week
Monday marks an unknown recording date. Follow the Teaching Procedure's practice rules.

## Continue an activity

Resolve the exact area and target under **Session path → 1. Resolve the activity and target**.
Prefer an already identified, current numbered record. When Finish inspection can save a
wider search or recover needed receipts, use `action: "inspect"` with the configured
Module `target` and `recordCursor: {area, target}` for the exact work name or issued paper
questions path. A broad latest record is a clue when the activity is unclear.
Skip inspect for a straightforward mounted read or a local-only route.

If the cursor is missing, ambiguous, stale or unavailable, check the numbered Markdown
in the relevant area's `records/`. Use verified scope, session dates, supersession and
linked sources or artifacts to find the latest applicable work. Exclude unrelated records from the academic read.
When chronology stays unclear, continue from corroborated work and ask only if a choice
changes what to teach. Read Task state when the work depends on it.
Recover the exact Finish receipt and verify the Task before dependent effects.

## Teach or guide the requested activity

For a named final or Final Review, follow the live procedure's **Past finals** route.
Start the explanation as soon as the relevant sources are checked. Follow the Owner's
latest scope and practice preferences.

For `/finish`, “finish”, or a wrap-up request, load the installed Finish skill with the exact
scope and live Teaching Procedure. Carry forward existing record and Task bindings.
