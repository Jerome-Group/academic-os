# Capability evidence

Check the action's prerequisites, risk and effects before use. Diagnostics
can update private observations or mirrors. Keep failed evidence outside
the repository and academic mounts. A tool's presence does not establish
provider access or a completed maintenance pass.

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

For ordinary work set `TEMPLATE_ARGS=()`. For an approved baseline upgrade,
fetch the reviewed seed, independently confirm its tree against the approved
digest and set `TEMPLATE_ARGS=(--template-tree "$APPROVED_TEMPLATE_TREE")`.
Use the same arguments for both proofs and landing.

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

For [seed ownership](../../.agents/skills/seed-ownership/SKILL.md) and
[publication](../../.agents/skills/control-publication/SKILL.md) preserve the
nested receipts. A publication outcome of `bug` or `model-only` is incomplete.

Keep coursework and provider state out of fixture and public logs. Follow
[Drive safety](safe-drive-testing.md) for live writes and integration tests.
Teaching release review binds observations to the rendered PDF's exact digest.

For [scheduled repair](weekly-maintenance.md), inspect read-only status and
private receipts before running a separate check-only diagnosis.
