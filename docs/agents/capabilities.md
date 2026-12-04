# Capability evidence

Run `capabilities index --json` to list action IDs. Use `capabilities index --action "<exact-id>" --json`
when you know the action. Read its prerequisites, effects, risk flags, and verification entries
before invoking it. Diagnostics can write private observations or mirrors.

`capabilities health` observes local tool readiness. A configured executable's existence establishes
readiness, while successful maintenance requires a completed pass, schema-valid domain evidence
and independent postflight checks. Fresh importer receipts establish a separate observation.

Use `capabilities verify` for disposable fixture journeys and `capabilities check` for quality
profiles. They return structured status, exit codes, durations and evidence digests. Preserve a
failed run's private evidence and retry the same bounded workflow after fixing its cause.
Full retains up to 512 KiB per output stream per stage when a private log is requested.
The same structured check result binds each retained output pair and its truncation flag by SHA-256.
Local agents own product verification. Keep optional logs outside the repository and academic mounts.

For the required `local-verification` status, run this repository's
`scripts/verify-pr.py` from a trusted protected-main tools checkout. Point it at a
separate clean checkout of the reviewed PR head containing the current protected base.
The runner owns the credential scan, install, build, formal bindings and `fast` profile.
Use a fresh private evidence directory on verified RAID0. The repository
storage launcher checks the external volume before starting.

```sh
python3 "$AOS_TOOLS/scripts/verify-pr.py" PR_NUMBER \
  --head FULL_HEAD --base FULL_BASE --checkout "$AOS_CANDIDATE" \
  --evidence "$AOS_EVIDENCE" --publish
```

Set `AOS_TOOLS`, `AOS_CANDIDATE` and `AOS_EVIDENCE` to absolute external paths.
Omit `--publish` for a dry run. The gate uses its repository-owned storage
launcher. Use `--external-run` when this host requires a verified launcher path.
The runner requires every expected child check and rechecks the clean
candidate before publishing success. Keep the receipt and
run additional profiles required by the changed subsystem. The
[local verification journey](../../.agents/skills/verify/features/local-verification.md)
includes failure controls. Its [formal skill](../../.agents/skills/local-verification/SKILL.md)
owns publication bounds and source bindings.

Before pull-request delivery, retain relevant local quality profiles and feature journeys through
the [project verify skill](../../.agents/skills/verify/SKILL.md). `fast` checks formatting, lint,
build and generated schema/runtime parity. Verification-selection and rule-coverage changes
require `coverage`, which runs the compiled rule-evidence tests and checks formal bindings.
Teaching and template changes require `templates`; formal covered-source
changes require the [formal skill](../../.agents/skills/seed-ownership/SKILL.md).
`full` runs the repository gate and seed ownership proof. Run the publication, Module activity,
and publication formal profiles when they apply.

The `formal` profile runs bounded seed ownership models and current guarded seed, repair,
journal and Curation schedules. It verifies exact source, private fault fixtures, repeat and readback.
The local `publication-formal` profile runs the source-bound publisher and native admission models, expected abstract counterexamples and compiled fault schedules with the ownership guards active.
Use `.agents/skills/control-publication/SKILL.md` and retain its nested raw evidence. A `bug` or `model-only` outcome does not pass the gate.
It requires Java 21, the pinned TLC jar or download access, a clean Git checkout and the exact covered source bytes recorded by the formal skill.
The `full` profile includes the seed ownership verification. Expected syscall-race and concurrent-writer counterexamples remain product limits.
Java health observes the selected executable's version invocation. The formal runner separately enforces major version 21 and the TLC checksum.
Configured health rejects aliases into its declared mount. Other actions cannot discover private
mount configuration: select a private local-state or disposable temporary destination explicitly.

Completion requires accounting for every requested feature and unresolved result. Structural,
portable, mathematical and visual evidence answer different questions. Review every rendered
page and source qualification before recording mathematical or visual review against its exact
PDF hash. Missing tools or unread sources remain explicit limits.

Synthetic scenarios use temporary roots and injected providers. Live writes and maintenance reruns
require separately scoped target authority and the applicable recovery/containment procedure in
[`safe-drive-testing.md`](safe-drive-testing.md). Keep coursework, credentials, private paths and
free-form operational evidence in private state; public findings carry only safe summaries.

Calendar propose/promote map to both their existing CLI suites and
`test/cli/calendar-occupancy-cli.test.ts`. That suite drives the compiled CLI through the production
Google adapter with independently specified finite dates, stored exceptions and paginated provider
fixtures. It covers restore availability, timetable peers, later recurrence conflicts, exact scope,
legacy refusal and zero additional recovery writes after new blockers. Supported finite rules,
current exact Owned ownership, scalar stored enums,
zones, exemptions and retained-resource restoration are specified in
[the Calendar availability and recovery procedure](../operator-guide.md#availability-and-recovery-limits).
Fixtures establish these local behaviors; they do not establish real-account recurrence parity or
remove Google's observation/write race. The services workflow selects the Calendar CLI suite.

Calendar Refresh also retains private recovery snapshots when its query binding changes. These
remain beneath configured private state and carry their original calendar identity. The action
maps the query-transition and snapshot-readback checks in
`test/cli/calendar-refresh-binding-cli.test.ts`; [the Calendar Refresh procedure](../operator-guide.md#calendar-refresh)
defines their recovery boundary.

For authorized Module recovery, select the morning action's explicit retention, Module-only scope
and paired model/effort options from the index. Retention preserves existing artifacts; scoped
settings belong to that invocation. Verify every Module's session and journal before resolving a
maintenance failure. A refusal or parked decision remains visible even after successful execution.

For daily repository repair or scheduled issue work, read
[`weekly-maintenance.md`](weekly-maintenance.md). The same morning launcher runs repository checks,
dispatches bounded repair only for new eligible failures, and writes a private report. Use the
mapped check-only and read-only status entrypoints before investigating a checkpoint.

Native cross-unit exercise selection uses `learning exercise --root <module-root> --target <block>
--json`. It validates the Source Map, exact unit references, ordinary materialized source files
and SHA-256 bytes, and returns the tutorial pattern without writing coverage. Its CLI regression
is `test/cli/learning-exercise-cli.test.ts`; generated `module activity` remains a distinct surface.
