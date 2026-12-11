# academic-os

The system one student runs a degree on: how Module and Research-project folders are laid out and
named, how the work in them is tracked, and what the semester's calendar and the personal site are
fed from. It is
public because the system is worth copying and costs nothing to share — but it holds only the
system. The coursework it organises lives elsewhere and never enters this repository
(see [the publication boundary](AGENTS.md#academic-files-and-publication)).

A [Jerome-Group](https://github.com/Jerome-Group) repository. Start with the
[operator guide](docs/operator-guide.md) for supported workflows or the
[feature map](.agents/skills/verify/feature-map.json) for verification and source entry points.
Read [AGENTS.md](AGENTS.md) before changing this repository.

## Status

The CLI previews and explicitly publishes additive seeds, audits the configured
monitoring cohort, and records append-only private observations. Modules retain semester/module-code
identity; Research projects use a separate configured root, stable key and programme profile.
Past and future Modules and inactive Research projects remain explicit targets; historical Module
differences are assessed in read-only migration mode. The [operator guide](docs/operator-guide.md) and
[acceptance evidence](docs/v1-acceptance.md) cover operation and boundaries. Y1S1 and Y1S2 remain
historical inputs awaiting separately approved repair;
[`ntulearn`](https://github.com/Jerome-Group/ntulearn) already writes current module material into
contract-declared importer roots.

The separately gated `repair` command now executes only an approved, Drive-ID-bound historical
migration plan after fresh inventory and dual recovery verify. It previews by default and has no
permanent-delete or Trash operation.

Calendar setup now binds the Google primary calendar as Academic, reuses Commitments and Routine,
and previews any missing secondary-calendar creation. The ordinary Proposal/Promotion path also
previews and migrates reviewed recurring Routine series. Exact IDs remain in private configured
state.

## Discover and verify capabilities

Use Node 24 or later. On macOS, builds also require Xcode Command Line Tools with `/usr/bin/xcrun clang` available.
The build compiles the native inventory adapter. A previously built bound adapter runs without a compiler.
Other platforms build the portable application and report native inventory as unsupported.

```sh
npm ci
npm run build
bin/academic-os capabilities index --json
bin/academic-os capabilities health --json
bin/academic-os capabilities verify --workflow discovery --json
npm run check
```

The npm-linked `academic-os` command uses the same wrapper as `bin/academic-os`.
Build from the release checkout before linking it and repeat the build when changing
the selected release. See [local CLI installation](docs/machine-setup.md#local-cli-installation).

`bin/academic-os schema` uses Python 3.11 or newer and lists the repository's v1 verification
profile, subsystem journeys and formal proof commands. The
[repo-local delivery procedure](docs/agents/capabilities.md) runs the protected template
guard, verifies exact PR evidence and preflights the GitHub squash. See the
[verify skill](.agents/skills/verify/SKILL.md) for product journeys.

The index maps features to supported actions, prerequisites, read/write effects, risk flags and
tests. Health reports observed local readiness and names unavailable evidence. Workflow checks use
disposable synthetic fixtures. A passing fixture suite establishes its tested behavior; live
maintenance recovery and source-specific mathematical correctness require their own evidence.
Keep optional workflow logs in private local storage. See [capability evidence](docs/agents/capabilities.md).

## Contracts

[`docs/module-folder-contract.md`](docs/module-folder-contract.md) — the folder and naming
contract every module folder follows: the universal structure, the parts that appear only when the
module has them, the naming rules, and where LaTeX builds go. It is the interface the
[`ntulearn`](https://github.com/Jerome-Group/ntulearn) importer writes into.

[`docs/research-project-folder-contract.md`](docs/research-project-folder-contract.md) — the
separate contract for human-first Research projects: controls, sources, supervisor meetings,
Owner-authored Research, profile-derived Deliverables and their Tasks/Calendar boundaries. It
seeds no NTULearn surface.

## Audit the monitoring cohort

Copy `academic-os.config.example.json` to the gitignored `academic-os.config.json`, replace its
placeholder roots, declare each semester's status, relative root and module codes, and optionally
declare Research projects under a separate root. Exactly one semester is active; each Research
project declares its own status. Then:

```sh
npm ci
npm run build
node dist/src/cli.js audit --config academic-os.config.json
```

Add `--json` for the versioned machine-readable report. Audit never changes its target. Each
successful target atomically appends a complete observation beneath the configured private
`stateRoot`, then reports new, unchanged, resolved, incompatible, or contract-version-changed
history explicitly. Module and Research-project observations use separate target schemas and
history namespaces. Keep that root outside the Drive mount and this repository; configuration
rejects either unsafe location.

Name both fields to audit one configured module outside routine monitoring:

```sh
node dist/src/cli.js audit --config academic-os.config.json \
  --semester Y2S2 --module MH2200
```

Add `--migration` only for a configured past-semester target. It evaluates that historical module
with historical-migration interpretation. An explicitly requested past module may also be audited
normally as read-only acceptance evidence; neither mode changes it or adds it to the active cohort.

For one explicit module, add its folder ID under `driveApi.moduleFolderIds` and pass
`--inventory drive-api`. This optional route uses Application Default Credentials with only
`drive.metadata.readonly`; it enriches the same audit with provider IDs and available metadata.
Without that flag, credentials and the Drive API are never consulted. Keep credentials, raw API
responses, observations, and reports outside tracked content.

Audit one Research project by its stable configuration key:

```sh
node dist/src/cli.js audit --config academic-os.config.json \
  --research-project example-project
```

## Check importer health

```sh
node dist/src/cli.js imports status --config academic-os.config.json
```

This read-only report covers each declared importer root in the active Module cohort. A recent
attempt can still be partial or failed; the report distinguishes those from current, stale,
running, missing and invalid evidence. Add `--max-age-hours 48` to change the 36-hour freshness
window, or `--json` for the same report as data. No login or sync is started. See the
[receipt contract](docs/import-status-contract.md) for compatibility and the
[coordinated roadmap](docs/research/coordinated-module-management.md) for proposed next features.

Before syncing, compare configured NTULearn destinations with exact declared importer roots:

```sh
node dist/src/cli.js imports preflight --config academic-os.config.json \
  --ntulearn-config config/courses.json --ntulearn-root /absolute/ntulearn --json
```

Relative NTULearn config filenames and destinations use the supplied checkout root. The report
preserves missing, extra, mismatched and conflicting routes beside unknown evidence. It reads no
credentials, runs no checkout code and writes nothing. Site-to-Module identity, provider visibility
and later sync safety remain unverified. See [preflight operation](docs/operator-guide.md#import-destination-preflight).

## Check offering readiness

```sh
node dist/src/cli.js offering readiness --config academic-os.config.json --json
```

One read-only report groups active Modules by local control conformance, import receipt freshness,
ordered learning-material gaps and validated Task-list bindings. Exit 0 means ready, 1 attention,
and 2 unobserved or invalid input. Missing or invalid evidence cannot establish readiness.
`--max-age-hours` changes only the import receipt window, which defaults to 36 hours. Live Google
access, task freshness, destination preflight and learning mastery remain unverified. Suggested
commands are not executed. See the [operator guide](docs/operator-guide.md#offering-readiness).

## Check learning materials

```sh
node dist/src/cli.js learning materials --config academic-os.config.json
```

Read the active cohort's Source Maps in their declared unit order. The report identifies missing
or unusable file references, empty units and explicitly missing tutorial material. Add `--json`
for structured output. File availability never implies learning progress or mastery.

The existing [morning routine](docs/operator-guide.md#morning-routine) also uses these reports and
contract findings to maintain nine Module domains, with private control backups and a post-audit.
Every domain needs evidence before the morning can be quiet; safe maintenance continues even
when no material arrived overnight. Verified routine repairs stay in the local report and resolve
the automation's matching issues; only unresolved work or decisions needing the Owner escalate.

## Seed one vanilla module

Set `seedTarget` in the same local configuration, prepare an approved Module Profile and Module
Definition, then preview every proposed creation:

```sh
node dist/src/cli.js seed --config academic-os.config.json \
  --profile /path/to/approved-profile.md \
  --definition /path/to/approved-definition.yaml
```

Add `--apply` only after reviewing the preview. For a new module, the command builds and audits a
unique staging tree, then claims the final directory exclusively and journals its device/inode before
adding missing operations. Exclusive creation preserves any target that appeared after approval; a
directory rename could replace an existing empty folder. Interrupted publication can leave a partial
tree and resumes only into the same recorded root. Existing partial modules also receive only missing operations. Every apply is recorded in an
append-only journal beneath the private `stateRoot`; existing matching operations are skipped and
content is never overwritten, moved, renamed, or removed.

After an interrupted apply, rerun the same command first without `--resume`. It recomputes target
preconditions and reports completed and remaining operations without changing Drive. If the report
is `safely-resumable`, rerun with both `--apply --resume`. Changed controls, contract version,
target identity, conflicts, or ambiguous journal state block continuation with evidence. Staging
artifacts are removed after completion or a safely handled failure; the private journal remains.

## Seed one research project

Declare `research.root` and the project key in private configuration, then supply its approved
Project Profile and closed Project Definition:

```sh
node dist/src/cli.js seed --config academic-os.config.json \
  --research-project example-project \
  --profile /path/to/approved-project-profile.md \
  --definition /path/to/approved-project-definition.yaml
```

Preview first; add `--apply` only after review. The same staged publication, journal/resume,
containment and post-write verification boundary applies. The generic Research seed contains no
NTULearn root; its programme profile derives only the contract's named additions.

## Bootstrap Owned calendars

Configure the Calendar block in the same gitignored local configuration, including a current
Management horizon and distinct scheduled-read and interactive-write credential files. Preview
setup first:

```sh
node dist/src/cli.js calendar setup --config academic-os.config.json
```

The primary calendar is bound as Academic and is never created or renamed. Existing Commitments
and Routine calendars are reused. Add `--apply` only when the report previews missing secondary
calendars; rerunning setup reuses the resulting exact IDs. Add `--json` for the versioned report.
Install the periodic private macOS Refresh from the [operator guide](docs/operator-guide.md#install-periodic-local-state-refresh-macos).

## What it is for

The contract is the first piece rather than the whole of it. The repository is meant to run the
academic side end to end, and the pieces it is shaped for are:

| Piece | What it is |
|-------|------------|
| Module folder contract | The layout and naming every module folder follows — **here now** |
| Research-project folder contract | A reusable pure-mathematics-oriented research core with programme profiles — **here now** |
| Teaching workspace | The `70 Learning` half of the contract: teaching a subject as a way of learning it |
| Tasks | Module and Research-project work in Google Tasks, mirrored into each target's Task register; repository changes remain Issues |
| Calendar | Classes, assessments, meetings, appointments and recurring life events in Google Calendar; tasks and self-directed work stay elsewhere |
| Site data | What [`homepage`](https://github.com/Jerome-Group/homepage) reads to publish the parts of this that are meant to be seen |

Undergraduate now, and shaped so postgraduate work lands in the same place rather than in a second
repository.

## If you are here to copy it

Please do. It is [MIT licensed](LICENSE) — take the contract, rename the folders, keep the parts
that work for your degree and drop the rest. No attribution required and none expected.

The licence covers what is in this repository and nothing else. The coursework a module folder
holds is not here and is not the Owner's to grant — see
[the historical license rationale](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0003-the-system-is-mit-licensed.md) for where that line falls.
