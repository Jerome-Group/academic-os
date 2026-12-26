# academic-os

The system one student runs a degree on: how Module and Research-project folders are laid out and
named, how the work in them is tracked, and what the semester's calendar and the personal site are
fed from. It is public because the system is worth copying and costs nothing to share — but it holds only the
system. The coursework it organises lives elsewhere and never enters this repository
(see [the publication boundary](.agents/skills/repository-publication-boundary/SKILL.md)).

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

See [local CLI installation](docs/machine-setup.md#local-cli-installation) for linking a selected
release. `bin/academic-os schema` uses Python 3.11 or newer. See the
[verify skill](.agents/skills/verify/SKILL.md) for evidence and fixture limits.
A workflow must select a compiled suite and report at least one passing test.

Use `npm run check` for the full offline checks, including one synthetic cheatsheet journey
with TeX and Poppler. Full verification requires passing TeX assertions, the current preview and PDF digests, and PDF page counts read back with Poppler.
See the [verification profile](docs/agents/capabilities.md#verification-profile) for focused checks.
[Protected PR verification](.agents/skills/verify/features/local-verification.md) runs all subsystem
checks when the proof schema, shared runners, test helpers or fixtures change.

## Open a Module

Each semester uses the same four JSON files in `00 Module Admin`. Inspect the
Definition, Task Register, ordered Source Map and Textbook Register together.

```sh
bin/academic-os module inspect --root "$module_root" --json
bin/academic-os routine morning --config "$config" --json
```

Morning checks the active Modules and active Research projects separately.
It stores reusable observations in private local SQLite. Use `--rebuild` to
refresh them from the academic records. Open items are evaluated against
the current Singapore date even when their registers have not changed.
Local due work remains visible if a study record is unreadable. Morning
checks each Task register against a verified pull from the last hour. An
unchanged pull reads back the register and the selected recovery snapshot.
Repeated history listings reuse small in-memory summaries after rechecking
each private file and its contents. Captures and pruning revalidate the snapshots.
See [refresh and recovery](docs/operator-guide.md#tasks-provision-and-refresh).

Cheatsheets use one `support/<artifact-id>/manifest.json`. Edit ordinary JSON
directly. The [cheatsheet helper](skills/cheatsheet/) checks the issued TeX and
PDF digests and packages the original manifest bytes. Portable verification
checks font embedding in the released and rebuilt PDFs and compares every
rendered page. Use `--template historical` for earlier layouts. The audit
identifies the lock matched by the released TeX. Fit and portable verification
check the 2 mm margins on both edges of locked finals columns. Keep exact
review packages private.

## File saved material

[Configure the private library](docs/import-status-contract.md) once. Run
`ntulearn pull KEY` for one site or `ntulearn pull all` for the full manual
import. NTULearn creates the transcripts, equations and board images.
Academic OS organizes finished files and runs local morning maintenance.
To retry just the filing step, use the saved library.

```sh
bin/academic-os imports file --config "$config" --preview --json
bin/academic-os imports file --config "$config" --json
```

Open `NTULearn.html` in the Module for the organized files, notices and
originals. A separate tutorial site gets `NTULearn Tutorial.html`. In
`Media Gallery/Week N`, open a Markdown lesson for its video, text and
illustrations or open a plain transcript directly. A teaching-week Monday
marks an unknown recording date. Manual filing covers archived sites
and retries unfinished work. It preserves personal copies and reports
uncertain items. Healthy gallery weeks can file while a conflicting week is
reported. Issued standalone assessment questions can file with no invented
teaching-unit links. A `--decisions` report distinguishes planned, applied,
matched, disputed, interrupted and unadmitted editions. Research uses its own
Source Register.

Leave `ntulearn.schedulePath` absent for local morning maintenance only.
A deliberate future opt-in requires a producer schedule, an enabled site
and an active academic target. Filing never creates or completes Tasks.

## Contracts

After an interrupted Module or Research seed, use `--apply --resume` with the same
approved inputs. Continuation rechecks the target, preserves the failure receipt and
keeps existing content.

[`docs/module-folder-contract.md`](docs/module-folder-contract.md) — the folder and naming
contract every module folder follows: the universal structure, the parts that appear only when the
module has them, the naming rules, and where LaTeX builds go. Academic OS files verified editions from the
[`ntulearn`](https://github.com/Jerome-Group/ntulearn) private library here.

[`docs/research-project-folder-contract.md`](docs/research-project-folder-contract.md) — the
separate contract for human-first Research projects: controls, sources, supervisor meetings,
Owner-authored Research, profile-derived Deliverables and their Tasks/Calendar boundaries. Research
metadata uses five strict JSON controls with a version-4 Project Definition.
A project with a version 4 Definition can bind one NTULearn course explicitly.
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
| Tasks | Module and Research-project work in Google Tasks, mirrored into each target's Task register; repository changes remain Issues |
| Calendar | Classes, assessments, meetings, appointments and recurring life events in Google Calendar; tasks and self-directed work stay elsewhere |
| Site data | What [`homepage`](https://github.com/Jerome-Group/homepage) reads to publish the parts of this that are meant to be seen |

Undergraduate now, and shaped so postgraduate work lands in the same place rather than in a second
repository.

## If you are here to copy it

Please do. It is [MIT licensed](LICENSE) — take the contract, rename the folders, keep the parts
that work for your degree and drop the rest.

The licence covers what is in this repository. The coursework a Module folder holds is not here
and is not the Owner's to grant.
