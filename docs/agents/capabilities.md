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

On macOS, supply `ACADEMIC_OS_VERIFICATION_NODE24` with the absolute path of
a verified Node 24 executable when running Discovery under newer Node. The
native acquisition and embedded compiler cases require Node 24. A Discovery
run without that executable reports their skips.

## Protected pull-request verification

Use a clean checkout at the exact reviewed PR head. Read the head and protected
main base from GitHub and verify the checkout contains that base. Fetch again
and rerun the affected proof when either revision moves.

Run Node 24 or later, Python 3.11 or later, Git and Java 21. Supply the pinned
offline Gitleaks executable from [scan-commits.sh](../../scripts/scan-commits.sh)
in `GITLEAKS`, and set `JAVA` to the Java 21 executable when it is outside PATH.
The repository supplies its pinned TLC artifact. On the Mac mini use the
verified launcher in `AOS_EXTERNAL_RUN` and new private external evidence
directories. Host YAML retirement cases need `AOS_YAML_BACKUP_TEST_ROOT` on a
different verified external filesystem from the proof scratch.

During first adoption or an approved baseline upgrade, fetch the exact
reviewed seed commit into this checkout's Git objects. Compare its tree with
the independently approved tree and pass it as `--template-tree` in both
proof lanes and at landing. The template guard runs from that tree when the
protected base has no guard. During ordinary changes the guard and common
baseline are read directly from the protected base.

```sh
git fetch --no-tags --no-write-fetch-head "$SEED_REMOTE" "$SEED_COMMIT:refs/adoption/reviewed-template"
test "$(git rev-parse "$SEED_COMMIT^{tree}")" = "$APPROVED_TEMPLATE_TREE"
```

Set `TEMPLATE_ARGS=(--template-tree "$APPROVED_TEMPLATE_TREE")` for that
adoption. Use `TEMPLATE_ARGS=()` during ordinary work.

```sh
"$AOS_EXTERNAL_RUN" bin/academic-os repo-verify --base "$BASE_SHA" \
  --output "$AOS_LOCAL_EVIDENCE" "${TEMPLATE_ARGS[@]}"
```

Read the report's exact head, base, tree, protected template guard source and
digest, subsystem selection, model outcomes, runtime verdicts and log digests.
If it lists host cases, use the same reviewed checkout and supply the native
report at landing.

```sh
"$AOS_EXTERNAL_RUN" bin/academic-os repo-verify --base "$BASE_SHA" \
  --host-runtime --output "$AOS_HOST_EVIDENCE" "${TEMPLATE_ARGS[@]}"
```

Review the exact PR independently and resolve review threads. When GitHub
reports the PR ready and clean, use the authenticated owner session to run
the preflight. Add `--host-report "$AOS_HOST_EVIDENCE/report.json"` when the
portable report lists host cases.

```sh
"$AOS_EXTERNAL_RUN" bin/academic-os repo-verify --land --base "$BASE_SHA" \
  --pull-request "$PR" --reviewed-head "$HEAD_SHA" \
  --local-report "$AOS_LOCAL_EVIDENCE/report.json" \
  --host-report "$AOS_HOST_EVIDENCE/report.json" "${TEMPLATE_ARGS[@]}"
```

The command checks the exact reports, verifies their retained logs, reruns the
trusted template guard and reads current GitHub protection. Repeat with
`--apply` for the explicit protected squash. GitHub enforces the applicable
required checks and review rules. Read back the resulting tree and squash
parent before deploying. Follow the
[verification journey](../../.agents/skills/verify/features/local-verification.md)
for evidence and failure controls.

Before pull-request delivery, retain relevant local quality profiles and feature journeys through
the [project verify skill](../../.agents/skills/verify/SKILL.md). `fast` checks formatting, lint,
build and generated schema/runtime parity. Verification-selection and rule-coverage changes
require `coverage`, which runs the compiled rule-evidence tests and checks formal bindings.
Teaching and template changes require `templates`; formal covered-source
changes require the [formal skill](../../.agents/skills/seed-ownership/SKILL.md).
`full` runs the repository gate and seed ownership proof. Run the publication, Module activity,
and publication formal profiles when they apply.

In the repository schema, a flow owner supplies a statechart. Several owners
can reference the same important flow chart. A stateless owner sets
`formal.kind` to `stateless` and lists `sources`, `positive` and
`negative_control` in `formal.properties`. Bind those source files and their
runtime test files in the owner's manifest. Register both named cases in
`protected_runtime` so the ordinary proof executes them. The negative case
must exercise the expected property refusal. `repo-models` reports stateless
owners separately from executed model cases.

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
