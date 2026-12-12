---
name: verify
description: Verify Academic OS CLI, Operations and authored workflows through the existing capability index and isolated fixture journeys. Use after behavior changes or when auditing verification coverage.
---

# Verify Academic OS

## Launch

Run from the repository root with Node 24 or later under the required host launcher.
Use a dedicated checkout for each concurrent build because the build replaces `dist/`.
On macOS, confirm `/usr/bin/xcrun clang` before building the native adapter.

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

Require passed Node and npm results. On macOS, the compiler result establishes
rebuild readiness. An already built bound inventory adapter can run without it.
Teaching release verification and the coverage and full profiles require TeX
and Poppler. Check those tool results and the Teaching journey's additional
prerequisites. Health observes tools. Verify credentials, provider access,
scheduler state, and document quality independently.

Before full or formal verification, use the [formal skill](../seed-ownership/SKILL.md)
for the clean committed checkout, covered-source hashes, Java 21, and pinned TLC.

## Drive

Choose the journey from the [feature index](features/README.md).
Use `actions[].tests` in the capability index to find mapped assertions.
Use the mapped CLI, service, or shipped runtime entry point. For maintenance,
use every mapped workflow and `capabilities check --profile full`.
For exact PR proof, follow [repository verification](features/local-verification.md).

## Evidence

Record each command, exit code, and private evidence path. Require
`outcome: passed` and passed child checks. Check skips against the coverage claim.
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
