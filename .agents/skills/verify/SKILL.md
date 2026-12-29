---
name: verify
description: Verify Academic OS CLI, Operations and authored workflows through the existing capability index and isolated fixture journeys. Use after behavior changes or when auditing verification coverage.
---

# Verify Academic OS

## Launch

Run from the repository root with Node 24 or later under the required host launcher.
Use a dedicated checkout for each concurrent build because the build replaces `dist/`.
On macOS, verify Xcode Command Line Tools for native file operations.

```sh
aos_proof="$(mktemp -d "${TMPDIR:?Use the verified temporary root}/academic-os-proof.XXXXXX")"
chmod 700 "$aos_proof"
mkdir -m 700 "$aos_proof/fixtures"
export TMPDIR="$aos_proof/fixtures" TMP="$aos_proof/fixtures" TEMP="$aos_proof/fixtures"
export SQLITE_TMPDIR="$aos_proof/fixtures"
npm ci --ignore-scripts
npm run build
git rev-parse HEAD > "$aos_proof/revision.txt"
git status --short > "$aos_proof/working-tree.txt"
bin/academic-os capabilities index --json --log "$aos_proof/index.json" > /dev/null
```

Keep proof outside the checkout and configured academic roots.

## Doctor

Capture fresh health before each feature drive. Use a fresh log path for every
observation. After failure, doctor again and retry with a new owned fixture.

```sh
bin/academic-os capabilities health --json --log "$aos_proof/health.json" > /dev/null
```

Require passed Node and npm results. Teaching release verification and the coverage and full profiles require TeX
and Poppler. Check those tool results and the Teaching journey's additional
prerequisites. Health observes tools. Verify credentials, provider access,
scheduler state, and document quality independently.

Use Java 21 and the repository’s pinned TLC for formal verification.

## Drive

Choose the journey from the [feature index](features/README.md).
For [filing](features/discovery-imports.md), check the week links offline,
then compare the same page after losing and restoring the recording.
Replay daily and weekly receipt failures, late access and a Research
register interruption. Check the affected sites and unchanged Tasks.
Replay `imports register` with the library offline, then return a checked
note for a late edition and verify both links.
For usage audits, [check study history](native-evaluation.md#review-learning-history) first.
Use the [native evaluation](native-evaluation.md) for blinded
Module and Research teaching trials and the split-effort Finish replay.
For coursework, verify [assessment help and reopening](features/teaching.md#coursework)
and the [assessment model and controls](../assessment-work/SKILL.md).
Use `actions[].tests` in the capability index to find mapped assertions.
Use the mapped CLI, service, or shipped runtime entry point. Use `npm run check` once for broad integration.
For Finish, run the [CLI and Operations replay](features/services.md#finish)
and the [Finish model and controls](../academic-finish/SKILL.md).
Check the originating editor and Mini fallback separately from the host that keeps the journal.
For the private history reader, use the [synthetic refresh and replay](features/evaluation-history.md).
For exact PR proof, follow [repository verification](features/local-verification.md).

## Evidence

Record each command, exit code, and private evidence path. For capability workflows check
`outcome: passed` and all child results. Workflow verification requires at
least one selected suite and one passing test. For `repo-verify` check `passed: true`
and the evidence for each check. Check skips against the coverage claim.
Read the mapped output, state, or provider assertions before claiming a mutation
or byte-preserving preview. Record real prerequisites that prevented a drive as
`verified-unreachable` with the attempted route. Preserve failed evidence.

Catalog mappings support discovery. Synthetic provider fixtures establish their
local assertions. Live writes need separately scoped authority and the
[Drive safety procedure](../../../docs/agents/safe-drive-testing.md).
Compilation and structural checks leave mathematical and rendered-page review open.

For formal runs, read the nested model logs, bound sources, executed schedules,
deliberate failures, and restored results at their reported paths. The outer
result alone is insufficient. Retain the cited PDF, recovery journal, or other
product evidence in its exact bytes when the claim depends on it.

## Cleanup

Close owned listeners and child processes. After interruption, reconcile only
proven fixture roots and PIDs. Preserve uncertain residue and report ownership.
Inspect links and FIFOs without following links or opening FIFOs.
Read retained artifacts and verify a compact manifest and byte digests before
removing disposable trees. Keep original paths when receipts or replay require
them. Record the surviving evidence location and teardown.
