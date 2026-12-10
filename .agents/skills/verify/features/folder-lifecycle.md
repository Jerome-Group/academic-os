# Module and Research-project lifecycle

The CLI audits configured folders, previews changes and publishes approved controls through journalled, contained operations.

## Sub-features

- Module and Research-project seeding preview before publication.
- Five Research-project controls use strict JSON in v4. A canonical JSON Definition selects all five JSON paths. Retained v3 seeding and reads keep their YAML format.
- [Research seed intake](../../research-seed-intake/SKILL.md) checks unique policy selection and
  exact manifest payloads. Manifest v2 supports a complete Meeting intake and its schedule.
  Manifest v1 retains its original plan identity and meeting-free behavior.
- Interrupted seed publication requires explicit `--apply --resume` against the claimed destination.
- Seed and repair apply hold one same-host owner for the exact journal before continuation reads and effects; reliable private SQLite locking is required.
- Audit and cohort audit report contract violations and retain observations.
- Pinned refresh backs up originals and replaces only owned controls.
- [Scoped pinned refresh](../../pinned-refresh/SKILL.md) checks the exact historical cohort
  and path, original-byte backup, replacement and repeat readback.
- Repair previews an approved plan and enforces identity and recovery requirements.

## How to get to it (user POV)

Use the index entries for `seed`, `audit`, `repair` and `pinned refresh`.
Audit an academic configuration without an explicit target to select its cohort.
Seed and audit support `--research-project`.
Pinned refresh also supports `--research-project` and requires academic/cohort configuration.
For one Module cohort and document, select `--semester <id> --document AGENTS.md`.
Preview first and check that all reported replacements have the selected semester and path.
Read each action's current usage before selecting a target or using `--apply`.

## Driving it with the compiled CLI

Preconditions: the parent skill's build and fresh doctor succeeded. All fixture mounts are disposable operating-system temporary trees.

```sh
node dist/src/cli.js capabilities verify --workflow recovery --json --log "$aos_proof/recovery.json"
```

Require a passed outcome. The existing CLI journeys check preview leaves the destination absent, apply publishes a conformant Module and audit reads it back.
Contract v8 accepts an optional ordinary module-root `.agents/` directory for local tooling, while
file or symlink replacements fail and unrelated hidden directories still require classification.
The Definition regression reports a v7 folder as needing transition to requested v8; fixture
checks do not perform the Owner-approved transition of an active Module.
Research-project journeys check profile-derived folders, meeting-free seeding and complete manifest-v2 Meeting intake.
The [Research import binding skill](../../research-import-binding/SKILL.md) covers v4 optional
NTULearn ownership. Both profiles seed before the first mirror exists and audit its ordinary
directory afterwards. File, symlink, undeclared, malformed and wrong-project bindings refuse.
Retained v3 controls continue through their unbound workflow. Mirror presence proves structural
admission only. Live course completeness requires separate importer inventory and receipts.
The JSON seed regression checks all five retained control values, deterministic JSON bytes, repeated preview plans, published register bytes and replay, then audits the published project.
Host-required GitHub workflow and Dependabot configuration, plus skill `agents/openai.yaml` metadata, remain YAML.
The seed ownership model begins with an approved plan; JSON conversion is covered by these runtime assertions, outside that model. Its covered ownership sources and bindings remain unchanged.
They compare exact note, schedule and binary payload bytes after publication and replay, then audit the result through the compiled CLI.
Meeting-note journeys accept LF and CRLF front matter and preserve the approved note bytes through preview, publication, replay and audit.
CRLF notes with incomplete delimiters, malformed YAML or a mismatched date refuse before publication.
Missing or invalid notes, inconsistent schedules, binary schedule controls, pinned replacements, existing-content conflicts and unsupported policies refuse before publication.
Saved-plan cases reject mixed Module and Research identities, including a supported policy attached to the wrong variant, without changing the journal or target.
They verify the entire stored plan against its recorded digest, reject both supported policy transitions and altered saved operation bytes, and preserve every Research target file.
Manifest fixtures reject conflicting and escaped duplicate version keys before policy selection, while both valid intake policies preserve source payload bytes.
Mounted fixtures also exercise staged Meeting interruption and exact-plan resume, including refusal after schedule bytes or policy identity change.
Public URECA and generic audits reject undeclared first-level Deliverable and Resource directories under RP-ROOT-002. Required categories, universal Unclassified, nesting inside permitted homes and direct files at the category roots remain conformant.
The Module seed CLI journey interrupts publication and proves explicit resume completes it.
Pinned-refresh journeys compare backups and resulting bytes and reject changed preconditions.
Recovery selects all mounted, repair, seed and pinned suites, including competing, missing and
replaced root claims. Allow up to 20 minutes for this complete suite. Journal fixture idle timers
reset only on observed progress before a barrier or after release. An absolute phase limit still
bounds a stalled fixture that keeps emitting events.
Compiled seed processes exercise interruption, competition, death and explicit resume.
Repair CLI fixtures cover preview/parity, unsafe snapshot roots, malformed planned parents and competing apply/resume refusal before effects.
They also check saved-plan evidence and mounted authority refusal. Repair adapter fixtures check
legacy settlement, late authority changes on Drive and the mount, and a mounted Admin relocation
source. Successful repair apply/resume and retained-recovery inspection use fake providers.

## Gotchas

For the compiled recovery refusal, set `ACADEMIC_OS_REPAIR_FIXTURE_SNAPSHOT_TMPDIR` to the
approved private fixture directory on a separate volume. Drive the fake-provider lookup and
require zero POSTs when fresh authority appears or a reused recovery parent moves into
live Module Admin. The Drive adapter checks exact recovery ancestry and refuses an unsafe
retirement destination before PATCH. The executor fixtures also refuse a pending
target write when its resolved destination moves into a control slot or out of the Module.
Successful compiled CLI repair mutation and real Drive recovery have separate evidence requirements.
The [formal skill](../../seed-ownership/SKILL.md) checks bounded seed filesystem and cooperating journal ownership; it does not prove whole repair recovery or arbitrary filesystem race safety.
Live API recovery needs configured credentials, exact IDs, complete inventory and verified independent recoveries.
Repair preview also resolves an existing absolute snapshot root outside Drive, private state and the repository.
Live byte recovery requires separate storage.
Use the Drive safety procedure before any real academic mutation.
Passing seeding fixtures does not authorize seeding or refreshing the Owner's folders.
