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

Use `npm run check` for the full offline test suite. See the
[verification profile](docs/agents/capabilities.md#verification-profile) for focused checks.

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
Morning displays local due work even if a study record is unreadable. When Tasks is
configured it checks the last hour's verified pull for that register and
scheduled reader, even when Operations uses separate planning settings.
An unchanged pull verifies its
previous recovery snapshot without reading the entire history. See [refresh and recovery](docs/operator-guide.md#tasks-provision-and-refresh).

Cheatsheets use one `support/<artifact-id>/manifest.json`. Edit ordinary JSON
directly. The [cheatsheet helper](skills/cheatsheet/) checks the issued TeX and
PDF digests and packages the original manifest bytes. Earlier layouts remain
verifiable with `--template historical`.

## Check imports

Set `ntulearn.coursesPath` and `ntulearn.schedulePath` in private configuration.
`imports preflight` checks declared destinations and Research course IDs.
`imports status`, `offering readiness` and `routine morning` use the same
[scheduled import evidence](docs/import-status-contract.md). A Module whose
sites are all explicitly disabled has no import action. A missing route
still needs attention. Morning reuses verified
source hashes until a file, identity or edition changes, or the weekly recheck falls due.
Use `imports curate` to review unresolved attachments and notices, then record
one Module decision at a time. Applying a decision requires `cc` and atomic
rename support. Research retains its own Source Register.
An import cannot mark work complete.

## Contracts

[`docs/module-folder-contract.md`](docs/module-folder-contract.md) — the folder and naming
contract every module folder follows: the universal structure, the parts that appear only when the
module has them, the naming rules, and where LaTeX builds go. It is the interface the
[`ntulearn`](https://github.com/Jerome-Group/ntulearn) importer writes into.

[`docs/research-project-folder-contract.md`](docs/research-project-folder-contract.md) — the
separate contract for human-first Research projects: controls, sources, supervisor meetings,
Owner-authored Research, profile-derived Deliverables and their Tasks/Calendar boundaries.
A project with a version 4 Definition can bind one NTULearn course explicitly.

Both layouts use `AGENTS.md` as the sole root instruction file. Keep local instructions in the
Profile. Preview `pinned refresh` before updating shared copies. Audit rule set 2 keeps earlier
checks separate from the new layout.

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
