# academic-os

The system one student runs a degree on: how Module and Research-project folders are laid out and
named, how the work in them is tracked, and what the semester's calendar and the personal site are
fed from. It is public because the system is worth copying and costs nothing to share — but it holds only the
system. The coursework it organises lives elsewhere and never enters this repository
(see [the publication boundary](.agents/skills/repository-publication-boundary/SKILL.md)).
The publication check inspects both worktree candidates and staged Git content.

A [Jerome-Group](https://github.com/Jerome-Group) repository. Start with the
[operator guide](docs/operator-guide.md) for supported workflows or the
[feature map](.agents/skills/verify/feature-map.json) for verification and source entry points.
Read [AGENTS.md](AGENTS.md) and [the contribution guide](CONTRIBUTING.md) before changing this repository.

## Discover and verify capabilities

Use Node 24 or later. On macOS, install Xcode Command Line Tools for the native file operations.

```sh
npm ci --ignore-scripts
npm run build
bin/academic-os capabilities index --json
bin/academic-os capabilities health --json
bin/academic-os capabilities verify --workflow discovery --json
```

Run the compiled test suite and contract-rule coverage with `npm test`.

See [local CLI installation](docs/machine-setup.md#local-cli-installation) for linking a selected
release. `bin/academic-os schema` uses Python 3.11 or newer. See the
[verify skill](.agents/skills/verify/SKILL.md) for evidence and fixture limits.
A workflow must select a compiled suite and report at least one passing test.

Use `npm run check` for the full offline checks, including one synthetic cheatsheet journey
with TeX and Poppler. Full verification requires passing TeX assertions, the current preview and PDF digests, and PDF page counts read back with Poppler.
See the [verification profile](docs/agents/capabilities.md#verification-profile) for focused checks.
[Protected PR verification](.agents/skills/verify/features/local-verification.md) runs all subsystem
checks when the proof schema, shared runners, test helpers or fixtures change.
Review warnings for stale test names before the build finishes. The runner
reports failed checks and missing or duplicate passing results by owner.

## Open a Module

Each semester uses the same four JSON files in `00 Module Admin`. Inspect the
Definition, Task Register, ordered Source Map and Textbook Register together.

```sh
bin/academic-os module inspect --root "$module_root" --json
bin/academic-os routine morning --config "$config" --json
```

For an explicitly selected personal folder, run
`bin/academic-os module inspect --personal --root "$module_root" --json`.
Inspect uses the validated Definition code even when the folder has a descriptive name.

Name work with the owning Module and one year. Keep a printed year. For an academic
year pair use the first year for S1 and the second for S2, including older papers.
The [Learn reader](skills/learn/routes.md) returns the title and file stem.
Select a final by title, academic year, printed code or exact questions path.
Record the verified edition in [Source Map finals](docs/module-folder-contract.md#the-teaching-workspace).

Morning checks the active Modules and active Research projects separately.
It stores reusable observations in private local SQLite. Use `--rebuild` to
refresh them from the academic records. Open items are evaluated against
the current Singapore date even when their registers have not changed.
Local due work remains visible if a study record is unreadable. Morning
checks each Task register against a verified pull from the last hour. An
unchanged pull reads back the register and the selected recovery snapshot.
An older refresh cannot overwrite the register after a newer receipt is recorded.
Recovery listings and captures reuse small in-memory summaries after checking
each private file and its bytes. A snapshot selected for reuse or pruning is
read and validated again.

Recover an unresolved list create with its recorded ID or an exact ID verified
by the owner. Discover the recovery flags with
`bin/academic-os capabilities index --action "tasks provision" --json`.
See [refresh and recovery](docs/operator-guide.md#tasks-provision-and-refresh).

Replaying an exact Task plan with witnessed native timing checks the full Task
register against the same live list used to verify the witness. Reconcile a
stale register and retry the original operation to confirm both results.

Use [`/assessment`](skills/assessment/) or ask in a Module chat for assignment,
project, lab, presentation, quiz, test, Cengage or exam help. Ask for a hint,
check, full solution, draft or revision. Issued rules apply. Keep NTULearn read-only.
Requested files and essential editable work stay visible. Use `/finish` to save a
coursework handoff under `.support/assessments/` without recording study, submitting
or changing a Task. Reopen the case with the same skill or
`academic-os assessment inspect <absolute-module-root> [case]`.

Use the installed [`/learn`](skills/learn/) skill with the activity to explain or practise.
It uses the current Module when the folder is clear. Give a Module code or absolute path
to select a different folder. For a continuation, its Teaching Procedure resolves the next
target. For learning or Research continuation, follow the relevant mounted record and
sources. Use a scoped Finish cursor when it saves a wider search or recovers a needed
receipt. A direct explanation is the default. It shows how the decisive step
follows from the given information and identifies any prior proof it uses.
Once the Module folder is resolved, run the copied reader with
`/usr/bin/osascript -l JavaScript` and `--lesson` to check
the live controls and select the named lesson's Source Map target in the first call.
With stock guidance, a named tutorial returns its block across all covered units
plus blocks in those units that share its files. Use `--target` for the other blocks.
If the client supplies only the skill path, load the skill in that same call. Use its
direct source steps for PDFs and for controls marked stock. The reader returns local
teaching guidance. For stock Module controls it can
also locate prior records for the exact activity without exposing their contents.
If multiple activities map to the same file, a file-only tutorial record needs further review.
Read the relevant PDF pages, figures,
attempt, prior records and permitted grading sources together. Worked
solutions in chat quote the complete numbered issued question and shared instructions before the
derivation, using rendered LaTeX while preserving issued wording and notation.
Lessons follow the requested span in source order and explain how to choose a method.
Grading starts with credit and compares the first unsupported step in your work
with its correction. Module and Research explanations use LaTeX in chat, repair
broken displays in place and show requested figures inline when the client supports them.
For changed teaching TeX, the [installed artifact verifier](skills/learn/artifacts.md)
builds isolated PDF candidates and page previews in one batch. Review the math and
rendering, then publish the inspected PDF bytes at unused names beside their sources.
Use the receipt for readback or to restore an absent PDF from exact reviewed bytes.
Select reviewed TeX paths to publish prepared items while a sibling needs correction.
Teaching PDF publication uses Python 3.9 or newer.

Cheatsheets use one `support/<artifact-id>/manifest.json`. Edit ordinary JSON
directly. The [cheatsheet helper](skills/cheatsheet/) reports assessment
preparation blockers alongside advisories for optional historical gaps and
unknown assessment weights. It checks the issued TeX and PDF digests and
packages the original manifest bytes. Portable verification checks font
embedding in the released and rebuilt PDFs and compares every
rendered page. Use `--template historical` for earlier layouts. The audit
identifies the lock matched by the released TeX. Fit and portable verification
check the 2 mm margins on both edges of locked finals columns. Portable
verification also flags full-column blank bands in current dense releases.
Keep exact review packages private.

To [find a printed entry during study](skills/cheatsheet/SKILL.md#find-an-entry-during-study),
use `cheatsheet-tool locate` with the current manifest or the exact PDF and
its recorded digest. A unique match can render nearby lines to private scratch.
For a PDF without a manifest, `--crop-context page` also shows where to look.
Save revision ideas in the session record until a revision is requested.

## Finish academic work

Say “finish”, ask to wrap up, or invoke [`/finish`](skills/finish/) to close the selected Module
or Research session, including explicit personal teaching and custom local Research routes. The skill verifies work, resumes interrupted steps, and reconciles exact
Tasks and accepted next work. Inspect uses session dates to find where to resume
and flags ambiguous or altered records. Pass `recordCursor` for the exact area and work.
Byte-identical historical copies count once. Old records may omit `supersedes`, leave it
blank or use `null` or `none` for no replacement. A numeric correction must resolve within its
work scope when several records share the number. New records use the next unused number
above the existing records.

After a Module lecture, `/finish` automatically creates or updates a walkthrough
using the Module's `lecture-walkthrough.tex` and `preamble.tex`. It covers only
what you studied, even if you stopped mid-lecture. Continue the same topic to
extend the walkthrough. The new record points to the revised TeX and inspected
PDF. Earlier versions stay readable, and repeating `/finish` reuses unchanged work.
For same-day lectures and tutorials, Finish links each continuation to the verified
previous record. You can resume without a timer. Conflicting histories still
require review.
If generation or verification is blocked, the session stays partial or parked.
Tutorials keep their own attempts, feedback, solutions and concept notes according
to the practice mode. Asking for a hint preserves the rest of the exercise.

A durable Finish receipt holds the original intent during a storage interruption.
After authorized storage recovery, [resume that receipt](skills/finish/references/recovery.md).
For a fresh closeout, add `workspace_context: "start"` in Operations or `--start`
on the configured CLI to read live controls and the prior record in one call.
The [Finish skill](skills/finish/SKILL.md#first-configured-call) shows the copied
commands for startup, commit and readback with private reports. Adapt the checked
[Module or Research input](skills/finish/references/routine.md#commit).
The composer fills the selected work cursor and checks mounted citation bytes
against the review snapshot or supplied digests. Readback checks the exact
published record and reinspects the selected activity.
Exact stock controls return closeout and filing excerpts, with more sections available as needed.
Customized controls use the full bounded read.
Finish can review effort from the authorized current thread's indexed local Codex
clocks, including compressed rollouts when a trusted Zstandard decoder is
installed. Use `read_thread` when local evidence is incomplete.
Mounted records preserve actual work intervals and their evidence basis. A partial closeout
can retain the exact open Task from the mounted register for the next session.
A closeout without a supplied or previously recorded plan reports actual effort
without inventing a planned duration.
Pass a known `taskId` to return only its
Task entry while checking freshness across the full register. Check estimated duration and existing
reservations before placing new work or moving a witnessed Task. Adjacent slots
stay separate when each fits the editor and the combined span exceeds the editor's limit. A move forecast
can exclude the exact prior placement while retaining other busy time. A standing
closeout request and verified work
can authorize completion of the exact Task. Finish durably reserves a Task
create's source occurrence before sending and syncs each operation checkpoint.
Set and verify Task start and end times
through computer use in signed-in Chrome on the machine where the task began,
including actual intervals on completed Tasks. Use the Mac mini only when the
originating editor is unavailable. Keep the same receipt and reopen the exact
Task before retrying an uncertain save. If the provider version changes, reopen
the exact Task and verify both boundaries again. Preserve a manually changed
placement until the owner approves its exact replacement. A verified split
keeps its Task identities and timing under the parent Finish receipt, including
when an exact actual-time correction makes adjacent spells fit in one slot. If the
actual work uses fewer Tasks, reconcile every unused planned Task by its exact
identity before closing out the actual clock. Finish inspection surfaces reopened
surplus placements in the pending list and keeps local receipts available during
provider outages. Inspect in Finish to resume interrupted direct Task timing,
including date-only reschedules
and timing for already-completed Tasks. Recover a create with unknown identity
only after confirming the exact Task ID.
With explicit owner authorization, Finish can
[retire an exact practice or Final Review Task](skills/finish/references/operations.md#retire-a-final-task)
or append a correction for an already-completed Task. The record preserves the
supported study scope. The Task status alone grants no practice or review credit.
After a paper is renamed, inspect can return the [current file references](docs/module-folder-contract.md#the-teaching-workspace)
for a historical record even when another edition now uses the old name.
For exercise sets, include the mapped issued questions and any lecture or textbook
sources used from the set’s declared units.
For a selected Module or Research folder, the copied Finish skill builds the
startup inspect request from its local Definition and exact work cursor.
CLI and Operations match its digest to the configured copy and return the
canonical target. The [readback command](skills/finish/references/operations.md#verify)
builds a read-only inspection from the publication receipt. It verifies the saved
bytes and matches the fresh receipt even if newer work is now latest. Client mount
paths stay local.
For a single request shape, send `{"action":"schema","for":"commit"}` as the
Operations tool's `request_json`, or run `academic-os finish --schema --action commit`.
Omit `--action` for the full draft-7 schema with local references. Use
`--schema --inline` for the expanded document.
[Finish and Tasks operations](docs/operator-guide.md#finish-a-study-session)

## Evaluate academic workflows

On the review host, run `academic-os repo-history review --all --changes` through
its storage launcher to find new or changed conversations, including archives.
The [private history guide](.agents/skills/verify/features/evaluation-history.md)
covers the first import, evidence gaps, case selection and progress across trials.
Ordinary learning, Finish and PR checks do not read this store.

Stage a synthetic, blinded Module or Research trial with
`node scripts/native-evaluation.mjs stage known-result <empty-external-workspace>`.
Use `node scripts/native-evaluation.mjs list` to find multi-turn lecture, practice
and visual trials, including [issued PDF grading](.agents/skills/verify/native-evaluation.md#grade-from-issued-pdfs).
The [evaluation guide](.agents/skills/verify/native-evaluation.md)
covers isolated Research discovery, selected-step continuation, visible output,
independent grading, and the Finish replay.

## Publish Calendar proposals

Set Calendar's `managementHorizon` to an ISO 8601 date and time with an explicit offset,
such as `2026-10-01T08:00:00+08:00` or `2026-10-01T00:00:00Z`. Use existing directories
for `driveMount` and `stateRoot`. Keep `stateRoot` outside the Drive mount and repository.

Each ready preview has a fresh approval ID. Review that exact ID. Promotion verifies the provider result and the refreshed
Owned mirror. Retrying that ID can reconcile verified effects from an interrupted
publication. A definitively rejected first write can be replaced by a new preview
when the exact original state still holds. See [Calendar promotion](docs/operator-guide.md#calendar-promote).

## Check semester jobs

Open the [local dashboard](docs/operator-guide.md#local-dashboard) on the
machine that holds the receipts. Overview links to the six latest placed files and shows
recorded videos by lesson date, transcript counts by Module, upcoming jobs,
30 days of reader calls and the latest sign-in evidence.
Tasks orders open module work by planned day and keeps unscheduled items separate.
Archive compares past semesters by workload and mapped materials. The private HTTPS dashboard refreshes idle tabs at different intervals.
Modules compares mapped lectures, tutorials and past finals, open tasks and recent files.
Assessments lists dated profile components and flags missing plans.
Overview and Stats show reader success among resolved calls, measured tokens,
estimated USD cost and pricing coverage by period. Filing groups current
files by source, with five recent items per Module and outstanding reviews first.
It omits notices and source-only records. Protected media accepts guidance only. Search by topic, filter by module or status, then expand
a file to change its name or folder or give the reader guidance over private
HTTPS. Refresh to check the result. Run now lets
you start NTULearn sign-in on the Mini over approved HTTPS. Complete it
there with Jump Desktop. Expand a site to compare daily materials,
morning filing and weekly videos. The dashboard reads local reports on
refresh. Schedule lists the last result and next Singapore slot. In Usage,
select a model to isolate its trend. Compare tokens, estimated API cost
or calls by model, reader and day over 24 hours or 7, 30 and 90 days.
Stats shows reader averages, failures and on-demand host readings. It can run with NTULearn offline.
[Run now](docs/operator-guide.md#manual-delivery) can pull and file one
active Module, a Research project or every approved site. It requires a
local opt-in. On other devices, use the
[private HTTPS address](docs/operator-guide.md#private-tailscale-access)
on your tailnet.

```sh
bin/academic-os dashboard status --config "$config" --json
bin/academic-os dashboard serve --config "$config"
```

## File saved material

[Configure the private library](docs/import-status-contract.md) once. Run
`ntulearn pull KEY` for one site or `ntulearn pull all` for the full manual
import. NTULearn creates the transcripts, equations and board images.
Academic OS organizes finished files and runs local morning maintenance. The
[scheduled morning job](docs/operator-guide.md#install-the-0600-launchagent-macos)
records timeouts and retains the last successful run timestamp.
For [scheduled filing](docs/import-status-contract.md#schedule), pin the
approved course IDs and provide the daily and weekly receipt paths. Morning
accepts a verified empty listing as a completed check. The daily log must
confirm the empty outline. An incomplete listing stays pending. Verified
weekly lessons can still file. The launcher reports `waiting` for locked
sites or older empty-site reports alone, `attention` for other reported gaps
and `failed` when the command fails. Both waiting and attention keep exit 2.
An unchanged status sends no further alert.

The filing reader uses prior placements in the same Module to classify new
attachments. Course-wide references such as timetables and instructor
directories belong in Resources when no more specific home fits.
The reader can select or propose a Resources category. Reserve
`90 Resources/00 Unclassified` for material without a defensible category.
The reader can compare earlier placements and preview short excerpts or ZIP
member names. It only proposes a decision. The publisher verifies names,
copies and Source Map links. [Reviewed corrections](docs/import-status-contract.md)
can revise an earlier name or placement while preserving the former copy.

To retry just the filing step, use the saved library.

```sh
bin/academic-os imports file --config "$config" --preview --json
bin/academic-os imports file --config "$config" --json
```

Open `NTULearn.html` in the Module for the organized files, notices and
originals. A separate tutorial site gets `NTULearn Tutorial.html`. Choose a
week to open a lesson in `Media Gallery/Week N`, play its recording on the
Mac or read the plain text. The page labels estimated Mondays. If a recording
disappears, filing reports the gap and keeps the link to a safe local copy.
Retry filing from saved material to restore verified links.
Filing checks printed headings against the course, week and tutorial stream.
Conflicting labels stay in the report. A project brief goes to the enabled
Projects workspace. A preview can use the [optional reader](docs/import-status-contract.md#reader-usage).
Filing has no per-run or weekly call or token quota. The dashboard reports usage.
An unchanged apply reuses the decision. Luna Max handles new packets. From the next Singapore morning, Sol Low checks uncertain proposals and audits new placements.
From the next week Astra Low reviews the latest verified editions, including
earlier Unclassified attachments. Both can correct a wrong folder or filename.
Completed checks are reused. An idle pass makes no filing model call.
Open Filing to review holds and correct attachment names over private HTTPS.
Your saved filename triggers the next eligible filing pass and takes priority
on future reviews for that edition. Protected files stay held. Other files
continue through filing independently.
Scheduled corrections with retained evidence wait for the next Monday
in Singapore and use Astra Low. Manual filing can review them sooner.

[Periodic material checks](docs/operator-guide.md#manual-delivery) can pull
every 30 minutes from 06:05 to midnight. New editions trigger filing across
available sites after a one-hour cooldown. Videos keep their Saturday
schedule. Local Calendar, Tasks and source registration refresh every 10 minutes.
The [weekly history collector](docs/machine-setup.md#weekly-chat-import)
imports private Codex and T3 history on Thursdays at 09:00 Singapore time.
Use `academic-os repo-history list --side-chats` to find follow-ups and
`academic-os repo-history family "$thread"` to connect them to the main chat,
including T3 and Codex views of the same conversation.

For later lecture PDFs, [enable local registration](docs/import-status-contract.md#local-lecture-registration).
Run `bin/academic-os imports register --config "$config" --preview --json`
to check the active Modules. Omit `--preview` to register verified additions.
With registration enabled, full filing and the existing half-hour refresh
also check for additions. Open a returned note beside its lesson in
`Media Gallery/Week N` to follow links to the lesson and cited source.

Filing refreshes the active Module Profile from supported issued facts.
When a site heading repeats a verified Module topic, the Profile links to
the Module copy so it still opens away from the Mini.
To inspect local outlines and teaching materials while the library is offline,
run these commands. Omit `--module` to check the active semester.

```sh
bin/academic-os module profile --config "$config" --module "$code" --preview --json
bin/academic-os module profile --config "$config" --module "$code" --apply --json
```

The [Profile contract](docs/module-folder-contract.md#profile) describes which
cells and links can change. Check reported conflicts before editing a cited row.

Manual filing covers archived sites
and retries unfinished work. It preserves personal copies and reports
uncertain items. Healthy gallery weeks can file while a conflicting week is
reported. Issued standalone assessment questions can file with no invented
teaching-unit links. A `--decisions` report distinguishes planned, applied,
matched, disputed, interrupted and unadmitted editions. A disputed unit scope
leaves the Source Map unchanged for that edition. Research uses its own Source
Register.

Leave `ntulearn.schedulePath` absent for local morning maintenance only.
A deliberate future opt-in requires a producer schedule, an enabled site
and an active academic target. Filing never creates or completes Tasks.

## Find past finals

With a [private paper mirror](docs/operator-guide.md#past-papers),
`seed --apply` checks the local index for the new Module. Review matches
without contacting the archive host.

```sh
bin/academic-os papers status --config "$config" --json
bin/academic-os papers file --config "$config" --json
bin/academic-os papers file --config "$config" --apply --json
```

Each accepted paper gets a flat PDF, a full academic year and semester
in the Source Map and a Curation Register entry. The quarterly refresh
reuses verified bytes and retains previous editions. Uncertain covers,
aliases, conflicting revisions and personal edits remain available for review.

## Study and close out

Use [`/learn`](skills/learn/) with an absolute path to select a personal teaching folder,
including an evidenced standalone workspace without an academic term. Use
[`/research-project`](skills/research-project/) with your request from a Research project root,
or supply `project identity -- request` to select a project explicitly. Ask for a direct
explanation, a hint, independent practice or feedback on your attempt.
For a current standard Research project, a chat-only explanation, proof check,
rehearsal or exercise uses the scoped lookup in one call. It validates the closed
version-4 Definition and its folder, includes shared practice boundaries, and
follows customized controls in full. Use the meeting cycle for agenda or
meeting-record changes.

## Audit a folder

The Drive adapter keeps distinct paths to shared folders and reuses complete
folder listings within each inventory. It stops descending when a folder
repeats an ancestor and reports the affected path. Each shortcut loop produces
one diagnostic. Conflicting targets for one shortcut make the inventory partial.
Module and Research audits with `--inventory drive-api` refuse partial inventory
as unsafe. The [audit workflow](docs/operator-guide.md#module-and-research-records)
compares complete observations for the same inventory source and target.

## Contracts

Module and Research seeds stage private copies under `stateRoot` so Drive cannot
replace them during validation or cleanup. The current user must own this directory
and only the owner may write to it. Publication and readback check for
symbolic links. After an interruption, use `--apply --resume`
with the same approved inputs. Continuation rechecks the target, preserves the
failure receipt and keeps existing content.

[`docs/module-folder-contract.md`](docs/module-folder-contract.md) — the folder and naming
contract every module folder follows: the universal structure, the parts that appear only when the
module has them, the naming rules, and where LaTeX builds go. Academic OS files verified editions from the
[`ntulearn`](https://github.com/Jerome-Group/ntulearn) private library here.

[`docs/research-project-folder-contract.md`](docs/research-project-folder-contract.md) — the
separate contract for human-first Research projects: controls, sources, supervisor meetings,
Owner-authored Research, profile-derived Deliverables and their Tasks/Calendar boundaries. Research
metadata uses five strict JSON controls with a version-4 Project Definition.
A project with a version 4 Definition can bind one NTULearn course explicitly.
Filing verifies Research citations and restores missing exact copies. It can
queue [identified programme editions](docs/import-status-contract.md#research-intake)
in an active URECA project. Review any pending material before relying on it.
Each meeting's work must resolve inside that meeting. A submitted or accepted deliverable
needs evidence of the submission or acceptance in addition to its programme requirement.
For Modules, leave unresolved optional structure marked `unknown` until supporting
evidence is available. Check the audit before seeding.

Both layouts use `AGENTS.md` as the sole root instruction file. Keep local instructions in the
Profile. Preview `pinned refresh` before updating shared copies. Apply requires native atomic
publication on the mounted filesystem. Replacements retain both the original-byte backup and the
displaced file in private recovery on the target filesystem. See [pinned refresh](docs/operator-guide.md#pinned-refresh)
for `--recovery-root` and interrupted runs. The Module audit uses rule set 2 and Research uses rule set 3.
Earlier observations remain in history and are compared only within their own rule set.

## What it is for

| Piece | What it is |
|-------|------------|
| Module folder contract | The layout and naming every Module folder follows |
| Research-project folder contract | A reusable pure-mathematics-oriented research core with programme profiles |
| Teaching workspace | The `70 Learning` half of the contract: teaching a subject as a way of learning it |
| Tasks | Module and Research-project work in Google Tasks with verified register readback. Repository changes remain Issues. [List provisioning and refresh](docs/operator-guide.md#tasks-provision-and-refresh). [Exact retry plans](docs/operator-guide.md#tasks-operations) |
| Calendar | Classes, assessments, meetings, appointments and recurring life events in Google Calendar; tasks and self-directed work stay elsewhere |
| Site data | What [`homepage`](https://github.com/Jerome-Group/homepage) reads to publish the parts of this that are meant to be seen |

Undergraduate now, and shaped so postgraduate work lands in the same place rather than in a second
repository.

## If you are here to copy it

Please do. It is [MIT licensed](LICENSE) — take the contract, rename the folders, keep the parts
that work for your degree and drop the rest.

The licence covers what is in this repository. The coursework a Module folder holds is not here
and is not the Owner's to grant.
