---
name: learn
description: Teach the Owner one activity target — explain, then check by asking for something back — in a module or explicitly supplied personal Teaching workspace.
disable-model-invocation: true
argument-hint: '<module code | "absolute teaching-folder path"> [what to work on]'
---

# Learn

The Owner wants to work through one activity target in a teaching folder.

This file is a **route**, and it ends at step 4. How a session is conducted — what it produces,
where an artifact goes, what a record holds, how anything is compiled, what earns an entry in the
Revisit register — is in the module folder's own pinned documents. You read those in step 2 and
run the session under them. Where they and this file could be read as disagreeing, they win, and
this file is the one that is wrong.

## 1. Find the teaching folder

When the Owner supplies an absolute folder path, resolve that exact directory rather than
searching by module code. Compare resolved paths when a Drive mount has aliases. Confirm the
directory and every required file in step 2 are materialized and readable, and that it holds
`70 Learning/`. A missing directory, cloud placeholder or incomplete teaching controls stops the
route for the Owner to settle; never create them or silently choose a different folder.

An explicit path can reach a personal course outside the semester tree. Read its identity and
scope from `00 Module Admin/00 Module Profile.md`; its location conveys no enrollment, grading,
task-list or compute entitlement. The folder's live instructions govern those distinctions.

Otherwise use the module-code search below. A folder path must be absolute; an ambiguous relative
path stops for the Owner rather than taking its meaning from the working directory.

A module folder is a directory named exactly the module code the Owner gave, one level inside a
semester folder, inside `Modules/` on their Drive. Search both places macOS mounts a Drive:

```sh
"$HOME"/Library/CloudStorage/GoogleDrive-*/My\ Drive/Modules/*/<module code>
/Volumes/*/My\ Drive/Modules/*/<module code>
```

A machine can have both, pointing at one Drive, so compare the paths **resolved** rather than as
written — one folder reached two ways is one folder.

The code comes from the Owner's invocation. When it starts with `review <module code>`, use
that code to find the folder and retain the whole review request for step 3. The working
directory is not part of this — `/learn` runs the same from anywhere, including from inside a
different module.

Stop and ask when the search finds nothing, or finds two folders that are genuinely different.
For either branch, say the resolved folder once, so the Owner sees which one the session is in
before it starts.

## 2. Read the folder's own instructions

Read all of these out of the folder you just resolved, every session, however familiar they look.
They are the module's, not this skill's, and a remembered copy is a stale one:

- `AGENTS.md` — the module's router. It names what to read before acting in an area; read those
  too, as it says to
- `docs/20 Teaching Procedure.md` — how a session is conducted and what it leaves behind
- `70 Learning/templates/preferences.md` — how the Owner is taught
- `70 Learning/preferences.local.md`, when present — standing preferences for this module
- The Source Map and its ordered units. Run the reader beside this skill using its installed
  absolute path and the resolved Module root.

  ```sh
  /usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>"
  ```

  Use the returned Source Map, including its ordered `units` and any `exerciseSets`. A generated
  map supplies `availability` and `artifactPaths` for the typed source references. Preserve unknown
  availability when the selected map declares it. For the Source Map read, this satisfies
  older pinned instructions that name `migration read-records`. Follow the live pins for all
  other actions. If the reader refuses, stop and report its diagnostic to the Owner.

## 3. Resolve the activity target

Resolve an activity target named in the invocation first. For continuation, follow **Session path →
1. Resolve the activity and target** in the live Teaching Procedure. That step owns target order,
record interpretation and ambiguity handling.

For a named final or Final Review, follow the live procedure's **Past finals** route.

State the resolved area, target, governing unit and sources before handing the session to the
procedure. Completion: one target is resolved, or the procedure's material ambiguity is with the
Owner for settlement.

## 4. Run the session

Under the procedure and preferences read in step 2, on the target step 3 settled, with the Owner in
the room throughout. Complete its verification, truthful record, and authoritative closeout before
ending the route.
