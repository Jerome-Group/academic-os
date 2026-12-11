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

## Protected pull-request verification

Academic OS requires the `local-verification` GitHub App check on a current `main` base.
Read the effective GitHub rules and match the context, integration ID and strict-base policy
before publishing or merging.

```sh
gh api repos/Jerome-Group/academic-os/rules/branches/main \
  --jq '.[] | select(.type == "required_status_checks") | .parameters'
```

Prepare a clean, dedicated checkout of protected org main in `AOS_ORG` and a clean,
dedicated Academic OS checkout in `AOS_BASE_CHECKOUT`. Check out the current protected
Academic OS base and fetch the reviewed PR object without changing the checked-out base.
Use full SHAs read from GitHub. The PR head must contain that base.

```sh
git -C "$AOS_BASE_CHECKOUT" fetch origin "refs/pull/$PR/head"
test "$(git -C "$AOS_BASE_CHECKOUT" rev-parse HEAD)" = "$BASE_SHA"
test "$(git -C "$AOS_BASE_CHECKOUT" rev-parse FETCH_HEAD)" = "$HEAD_SHA"
git -C "$AOS_BASE_CHECKOUT" merge-base --is-ancestor "$BASE_SHA" "$HEAD_SHA"
```

Use the [org controller setup](https://github.com/Jerome-Group/org/blob/main/.agents/skills/verify/features/verification-status.md#other-repositories-and-first-prs)
for the offline Node archive and lockfile cache in `ORG_ACADEMIC_OS_INPUTS`. Set `GITLEAKS`
to the offline scanner executable from the version and archive digest pinned by
[`scan-commits.sh`](../../scripts/scan-commits.sh). Set `JAVA` to the verified Java 21 executable
and use the host storage launcher in `AOS_EXTERNAL_RUN`. The project supplies the pinned TLC
artifact. Keep `AOS_EVIDENCE`
absolute, private, external and new. Run after independent review of the exact head. Inject
the App's short-lived installation token as `GH_TOKEN` through the operator's private
credential helper for the two controller calls. Keep the token out of arguments and logs.

```sh
"$AOS_EXTERNAL_RUN" "$AOS_ORG/bin/local-gate" run Jerome-Group/academic-os "$PR" \
  --head "$HEAD_SHA" --base "$BASE_SHA" --reviewed-head "$HEAD_SHA" \
  --app-id "$APP_ID" --target-checkout "$AOS_BASE_CHECKOUT" --output "$AOS_EVIDENCE"
"$AOS_EXTERNAL_RUN" "$AOS_ORG/bin/local-gate" observe Jerome-Group/academic-os "$PR" \
  --head "$HEAD_SHA" --base "$BASE_SHA" --app-id "$APP_ID" --proof "$AOS_EVIDENCE/proof.json"
```

Read back the proof's exact head, base, tree, selected subsystem IDs, check outcomes
and retained log digests. A changed head or base requires fresh review and proof.
If its `host_runtime_required` list is populated, run the corresponding host proof from
a clean checkout of the same reviewed head and base. Use the verified storage launcher,
installed system tools and a separate new private evidence directory. Set
`AOS_YAML_BACKUP_TEST_ROOT` to a private directory on a verified external filesystem
distinct from the host proof scratch when the plan includes YAML retirement.

```sh
"$AOS_EXTERNAL_RUN" bin/academic-os repo-verify --base "$BASE_SHA" \
  --host-runtime --output "$AOS_HOST_EVIDENCE"
```

Require a passing host report with the same head, base, tree and exact named host cases.
Host proof exercises native macOS and TeX paths that require ordinary process access.
Retain both reports with the independent review. The App binds its sandboxed execution
and records the host plan. The Academic OS squash command requires the passing host report
and checks its exact case ledger and log digests before calling the protected controller.

Use the authenticated owner session and run from the reviewed head. Include
`--host-report "$AOS_HOST_EVIDENCE/report.json"` when the App proof records host cases.
Run the preflight first, then repeat with `--apply` when GitHub reports the PR ready and clean.

```sh
"$AOS_EXTERNAL_RUN" bin/academic-os repo-verify --land --base "$BASE_SHA" \
  --app-proof "$AOS_EVIDENCE/proof.json" --host-report "$AOS_HOST_EVIDENCE/report.json" \
  --controller "$AOS_ORG"
```

Compare the merged tree with the reviewed tree and confirm the squash parent is the
verified base. Follow the [verification journey](../../.agents/skills/verify/features/local-verification.md)
for local proof, failure controls and evidence limits.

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
