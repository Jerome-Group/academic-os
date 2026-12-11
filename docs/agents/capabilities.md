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
Keep logs in private evidence outside the repository and academic mounts.

On macOS, supply `ACADEMIC_OS_VERIFICATION_NODE24` with the absolute path of
a verified Node 24 executable when running Discovery or Module Verification
under newer Node. The native acquisition and embedded compiler cases require
Node 24. A run without that executable reports their skips.

## Protected pull-request verification

Read the input revisions with `gh pr view "$PR" --json headRefOid,baseRefOid`.
Use a clean checkout of the reviewed head containing the current protected base.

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

The `--land` preflight expects GitHub to report the PR ready and clean.
Run it from the authenticated owner session. Add `--host-report "$AOS_HOST_EVIDENCE/report.json"` when the
portable report lists host cases.

```sh
"$AOS_EXTERNAL_RUN" bin/academic-os repo-verify --land --base "$BASE_SHA" \
  --pull-request "$PR" --reviewed-head "$HEAD_SHA" \
  --local-report "$AOS_LOCAL_EVIDENCE/report.json" \
  --host-report "$AOS_HOST_EVIDENCE/report.json" "${TEMPLATE_ARGS[@]}"
```

Preflight verifies report coordinates, log digests and the protected guard.
Repeat with `--apply` to squash. The command reads the resulting tree and sole
parent before returning. The [verification journey](../../.agents/skills/verify/features/local-verification.md)
links the failure controls.

## Profile selection

Use the [verify skill](../../.agents/skills/verify/SKILL.md) for feature journeys. `fast` checks formatting, lint,
build and generated schema/runtime parity. Verification-selection and rule-coverage changes
require `coverage`, which runs the compiled rule-evidence tests and checks formal bindings.
Teaching and template changes require `templates`; formal covered-source
changes require the [formal skill](../../.agents/skills/seed-ownership/SKILL.md).
`full` runs the repository gate and seed ownership proof. Run the publication, Module activity,
and publication formal profiles when they apply.

## Stateless properties

In the repository schema, a flow owner supplies a statechart. Several owners
can reference the same important flow chart. A stateless owner sets
`formal.kind` to `stateless` and lists `sources`, `positive` and
`negative_control` in `formal.properties`. Bind those source files and their
runtime test files in the owner's manifest. Register both named cases in
`protected_runtime` so the ordinary proof executes them. The negative case
must exercise the expected property refusal. `repo-models` reports stateless
owners separately from executed model cases.

## Formal profiles

The `formal` and `full` profiles execute guarded
[seed ownership](../../.agents/skills/seed-ownership/SKILL.md), including
filesystem, journal, repair and Curation cases. The `publication-formal`
profile executes [publisher and native admission](../../.agents/skills/control-publication/SKILL.md)
models and compiled fault schedules. Preserve their nested receipts.
`bug` and `model-only` are incomplete publication outcomes. These runners
enforce Java 21 and the pinned TLC checksum separately from Java health.

Configured health rejects aliases into its declared mount. Use an explicit
private destination for actions that lack mounted configuration.

Keep coursework and provider state out of fixture and public logs. Follow
[Drive safety](safe-drive-testing.md) for live writes and integration tests.
Teaching release review binds observations to the rendered PDF's exact digest.

For daily repository repair or scheduled issue work, read
[`weekly-maintenance.md`](weekly-maintenance.md). The same morning launcher runs repository checks,
dispatches bounded repair only for new eligible failures, and writes a private report. Use the
mapped check-only and read-only status entrypoints before investigating a checkpoint.
