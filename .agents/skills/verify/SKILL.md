---
name: verify
description: Verify Academic OS CLI, Operations and authored workflows through the existing capability index and isolated fixture journeys. Use after behavior changes or when auditing verification coverage.
---

# Verify Academic OS

## Launch

Run from the repository root with Node 24 or later in a dedicated verification shell.
Start under the required host launcher. Use its verified external temporary root.
macOS builds also require Xcode Command Line Tools with `/usr/bin/xcrun clang` available.
The built native inventory adapter runs without a compiler. Other platforms build the portable application and report native inventory unsupported.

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

Ready means the build succeeds and the index contains actions, profiles and workflows.
Keep each run’s fixture directory separate. Concurrent builds need separate checkouts because the build replaces `dist/`.

## Doctor

Before each feature drive, capture a fresh `capabilities health` observation.

```sh
bin/academic-os capabilities health --json --log "$aos_proof/health.json" > /dev/null
```

Require the `node` and `npm` entries to have outcome `passed`.
For macOS rebuilds, retain a passed `native-inventory-compiler` observation.
That tool establishes rebuild readiness only. Its absence does not block an already built bound inventory adapter.
Choose a new log filename for every observation. Logs refuse replacement.
Teaching release verification and the coverage and full profiles also require the installed TeX and Poppler tools.
Require passed health for `latexmk`, `kpsewhich`, `pdfinfo`, `pdffonts`, `pdftotext`, `pdftoppm` and `pdftohtml` before claiming release verification.
Missing tools are prerequisites to resolve or report, not successful verification.
Before full or formal verification, follow [the formal skill](../seed-ownership/SKILL.md).
Confirm Java 21 through `JAVA` or `PATH`, pinned TLC availability, a clean committed checkout and matching covered-source hashes.
Java invocation success alone does not establish its major version. The runner checks the version and TLC checksum.
Health does not validate credentials, live providers, launchd, maintenance recovery or document quality.
After a failure, doctor again and use a fresh disposable fixture for retry; retain the failed evidence.

## Drive

Read [the feature index](features/README.md), then drive the relevant feature file.
The public commands own selection, isolation, timeout and structured outcomes.
`bin/academic-os schema` lists the repository's schema v1 behavior commands and formal
controls. Use [repository verification](features/local-verification.md) for proof v1
reports and [action lookup](features/discovery-imports.md) for the first journey.

```sh
bin/academic-os capabilities verify --workflow discovery --json --log "$aos_proof/discovery.json"
bin/academic-os capabilities check --profile full --json --log "$aos_proof/full.json"
```

Run every workflow during maintenance. A changed feature needs its specific journey first.
Select local profiles through [discovery and readiness](features/discovery-imports.md).
Use `actions[].tests` in the captured capability index to locate the assertions and entry points.
Fixture CLI suites invoke the compiled application and inspect its resulting files or provider state.
The teaching workflow also invokes the shipped cheatsheet runtime.
The [Module verification journey](features/module-verification.md) drives the
installed synthetic CLI and loopback MCP, then reads back the private run evidence.
Do not replace these paths with calls to internal setters.

## Evidence

Keep `$aos_proof` outside the repository and every academic mount.
Record each command, exit code and its result file in private run notes.
Require `outcome: passed` and passed child checks. Exit zero alone is insufficient.
Result logs include output digests and bounded private diagnostics. Preserve additional raw output when diagnosing a failure.
Pair mutation claims with the mapped journey's assertions over resulting files, journals or provider state.
For full or formal runs, read the runner-reported nested evidence at its original path: actual model logs, source bindings, compiled schedules, deliberate failures and restored passes.
The outer result is not the retained formal proof.
Preview claims require assertions that the target files and external state stayed unchanged.

Catalogued actions and mapped tests are discovery evidence. Executed fixture journeys prove their assertions only.
Google fixtures replace providers at the production adapter boundary. They do not prove the real account or service.
The feature files name narrower coverage and unreachable prerequisites.
Live writes require separately scoped authority and [the Drive safety procedure](../../../docs/agents/safe-drive-testing.md).
Record attempted routes and missing prerequisites as `verified-unreachable`, never as passed behavior.
Mathematical and rendered-page review remain separate from compilation and structural checks.

## Cleanup

Close every owned listener and child process after its drive. The process observer kills its own process group on timeout.
After interruption, reconcile only roots and PIDs proven to belong to this run. Preserve uncertain residue and report the unresolved ownership.

Read the retained artifacts before cleanup. For formal runs, preserve nested
TLC logs, runtime schedules, source bindings and restored results. For teaching
or repair, keep the exact PDF/evidence or journal bytes the report cites.
Prefer a compact export with a checked manifest and byte digests before
removing owned disposable fixture and build trees. Keep artifacts at their
original absolute paths when a retained receipt or documented replay requires
that path. Record the surviving evidence path and process teardown.

Inspect links and FIFOs without following outward links or opening FIFOs.
Keep failed evidence and uncertain setup or recovery state.
