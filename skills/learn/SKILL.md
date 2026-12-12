---
name: learn
description: Teach the Owner one activity target — explain, then check by asking for something back — in a module or explicitly supplied personal Teaching workspace.
disable-model-invocation: true
argument-hint: '<module code | "absolute teaching-folder path"> [what to work on]'
---

# Learn

Resolve one target and run it under the folder's live Teaching Procedure.

## 1. Find the teaching folder

For an absolute path, resolve that exact directory. It can be a personal course outside the
semester tree. Confirm its scope and permissions from the Profile and live instructions.
For a module code or `review <module code>`,
search both standard Drive mounts:

```sh
"$HOME"/Library/CloudStorage/GoogleDrive-*/My\ Drive/Modules/*/<module code>
/Volumes/*/My\ Drive/Modules/*/<module code>
```

Deduplicate resolved paths. Ask when a path is relative, no Module matches, or distinct Modules
match. State the resolved folder. Require `70 Learning/` and the files below to be materialized
and readable. Stop on absence or an unresolved placeholder.

## 2. Read the folder's instructions

- `AGENTS.md` and the local instructions it points to, including the Module Profile.
- `docs/20 Teaching Procedure.md`.
- `70 Learning/templates/preferences.md`, then `70 Learning/preferences.local.md` if present.
- `00 Module Admin/40 Source Map.json`, using the installed reader and the resolved folder:

  ```sh
  /usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>"
  ```

  Use the returned ordered `units` and any `exerciseSets`. Report a refusal and stop.

For recordings, append `--week N` to the reader command, with N from 1 to 13. It lists transcript paths without exposing their contents. Use the returned paths exactly, including `Media Gallery/Week N/CODE-YYYY-MM-DD-Purpose.txt`. Read the chosen TXT for the local video link. Use the requested stretch of speech, check formulas against the lecturer’s materials and preserve uncertainty. Keep worked answers private during an attempt.

## 3. Resolve the activity target

Resolve an activity target named in the invocation first. For continuation, follow
**Session path → 1. Resolve the activity and target**. That step owns target order,
record interpretation and ambiguity handling.

For a named final or Final Review, follow the live procedure's **Past finals** route.
State the area, target, governing unit or units and sources.

## 4. Run the session

Follow the live procedure and preferences with the Owner present. Finish its verification,
truthful record and closeout.
