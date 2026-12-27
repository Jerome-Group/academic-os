---
name: research-project
description: Route work into one synced academic-os Research-project folder and its own live procedures.
disable-model-invocation: true
argument-hint: "[project identity --] [what to work on]"
---

# Research project

Use the selected project's live router and procedures. They govern the work.

## Select the project

Text before the first standalone `--` selects the project. Text after it is the
work request. Without a separator, honor an explicit project selection, including
a bare project identity. Treat ordinary instructions such as “Start the next
unit like last time” as the work request.

Clarify scope if the intended project is ambiguous. For ongoing work without
an explicit selection, reuse the active Research root already
verified in this conversation. Run the current-root lookup from that root and
require the same root and route kind.
Reload the live controls below and verify the established project identity.
Stop and report what needs repair if any of those checks fail.

With no established route or explicit selection, run the current-root lookup
from the session working directory. A `standard` or `local` line followed by a folder
path identifies the current project root. Ask for the project identity on empty
output. On refusal, report what needs repair.

For explicit selection, run `scripts/find-candidates.zsh` and the same finder
with `--local "<project identity>"`. The standard list deduplicates resolved
folders. The local lookup checks the folder basename and requires an ordinary
`AGENTS.md` and `AGENT_INSTRUCTIONS.md` pair. Both modes look immediately below
`Modules/Research` on these mounts:

- `$HOME/Library/CloudStorage/GoogleDrive-*/My Drive/Modules/Research/*`
- `/Volumes/*/My Drive/Modules/Research/*`

Read the ordinary, contained `00 Project Admin/10 Project Definition.json` of
each standard candidate. Require a valid current-version Definition. Match its `project.folder`, `project.key`, `project.title`
or folder basename. Ignore case, trim surrounding whitespace, and treat runs of
spaces, hyphens and underscores as the same separator. Require an exact match.
If any Definition cannot be read or parsed, or has an invalid version or schema,
stop and name that candidate.
Stop on a finder refusal, zero matches, or matches in genuinely different
folders. Use `/learn` with an absolute path for a personal teaching folder.

## Load the live route

After explicit selection of a standard project, compare the Definition bytes
from the live packet or control read below with the discovery copy. If they
differ, repeat selection before acting.

Use `scripts/find-candidates.zsh --current` for the current-root lookup.
For chat-only learning or exercises, use `--learning-chat` or `--exercise-chat`
in that same call when the copied skill includes `scripts/read-lesson.js`.
On success, a standard result appends a packet after the route and root.
The reader first validates the closed version-4 Definition against the current
folder. Compare its exact Definition with the Profile and router for agreement
on project identity and scope. Use the returned controls directly. A stock
router marker selects the ordinary Learning or Exercises route. The Owner authors
mathematics and assessed work. Teach, check and critique. A scoped procedure
covers this chat route. For broader work, read all required live controls.
For a custom router, local route or older copy, follow the ordinary route below.

Read the selected folder's ordinary `AGENTS.md`. For a standard project, read
the contained `00 Project Admin/00 Project Profile.md` and current JSON Definition
with the router. Reuse a checked packet for that root. Verify the Definition
version, schema, folder and agreement on identity and scope. Stop on missing,
invalid or linked controls.
Read `docs/00 Structure and Naming.md` before standard project file operations.

For a local project, verify that its router points to its own ordinary
`AGENT_INSTRUCTIONS.md` and read that file. Stop on a broken or linked pointer.
Choose one route in the live `AGENTS.md` or its verified local instruction file.
Read its required procedure and controls before acting.
Use the current session route for finish or wrap-up. Ask only when materially
different routes remain plausible.

## Answer and continue

For ongoing work, identify the meeting and exact unit or exercise set from the live
route. Batch the independent meeting, map and source evidence needed for the question.
Identify a matching prior record before repeating a derivation. For a configured project,
use Finish `action: "inspect"` with the project `target` and
`recordCursor: {area, meeting, unit}` when it can narrow a wider search or recover needed
receipts. A broad latest record is a clue when scope is unclear. Skip inspect when the
path is clear or the route is local-only.

If the cursor is missing, ambiguous, stale or unavailable, read the applicable meeting
area's numbered records. Follow a verified Research Map link directly when it resolves
the record. Read the relevant prior record and established result under the live route.
Check the exact unit or set, session date, supersession and sources. Continue from
evidence the matching records share. Read a Task entry only when needed. Dependent writes
require the verified Finish receipt and current exact Task, where applicable.

Name the selected project once, then give the requested explanation, proof,
feedback or next step directly. Follow the Owner's requested depth and mode.
Render all chat math in LaTeX, including exact quotations of issued questions.
On a local route, repair broken displays in chat and show requested diagrams inline
with labels. Explain the choice of method and any missing step. Grade the
attempt directly when asked.
Use the installed Finish skill with the exact scope and the live procedure when
the Owner closes the session. Carry forward existing record and Task bindings.
