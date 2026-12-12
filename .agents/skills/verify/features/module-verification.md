# Synthetic Module verification and frozen evaluation

Compile a kit for an exact selected snapshot under the installed verification release.
Use `module verification compile --input <snapshot>` or the configured Operations tool.
A request-supplied manifest cannot grant authority.

## Drive

Follow the parent launch and doctor steps. Use Node 24 for the structural and execution
fixtures. From a newer shell, set `ACADEMIC_OS_VERIFICATION_NODE24` to an independently
verified Node 24 executable.

```sh
bin/academic-os capabilities verify --workflow module-verification --json --log "$aos_proof/module-verification.json"
```

Check skips before claiming structural, detached, or loopback coverage. Compare CLI
and loopback kit and input bindings. For installed publication compilation, use the
separate publication fixtures and the enrolled procedure below.
[Structural kit](../../module-verification-structure/SKILL.md) ·
[Run ownership](../../module-verification-run/SKILL.md) ·
[Frozen evaluation](../../module-verification-evaluation/SKILL.md)

## Structural kit

Verify the exported runner byte length and SHA-256 against the independent release
anchor before invoking Node. Put the separately installed `release/`, `fixtures/`,
and `run-retention/` alongside the exported runner. Keep the expected manifest
digest and evidence owner outside the export. Run from a separate directory.

```sh
node "$aos_export/.agents/skills/verify/run.mjs" drive --manifest-sha256 "$aos_manifest" --input "$aos_run_packet"
```

Compare the kit, input, and result bindings with the installed CLI. Structural
acceptance verifies kit bytes. Assess mathematical or grading judgments separately.

## Held native acquisition compilation

Use `acquisition-handle/1` with the admitted candidate and exact owned receipt and
sealed manifest. Supply the full selected Contract 9 generation and current
regular-member observations. Keep the CLI and isolated evidence on the bound release.
For a settled generated publication, use owner `controls-publication` with the
settled receipt, exact selected generation, and retained dependencies or exact owned
named files. Check stale or substituted bytes refuse with the ledger unchanged.
[Held acquisition fixture](../../../../test/controls-publication/verification-acquisition.test.ts)

## Owned check execution

Under the isolated installation, use its accepted fixture manifest and run owner.
The private evidence directory must be outside the release and configured exclusions.
Use the admitted snapshot, its exact kit, and an empty `reviews` array in a packet
with `action: run`. For held acquisition, use the independently installed
`run-retention/acquired-anchor.json` with scope `held-acquisition` and an owned
private parent bound by device and inode.

```sh
bin/academic-os module verification run --input "$aos_run_packet"
node dist/src/module-verification/retained-run-command.js --run-directory "$aos_run_directory" --claim "$aos_claim_sha" --proof "$aos_proof_sha"
```

For TeX, retain the exact PDF, recorder, transcripts, and resource bindings.
Confirm worker teardown and compare the private receipt and proof to the exact claim.
For a retained-only response, start with `result-receipt.json` in the claimed run.
After interruption, read `interruption.json` when the response binds its digest.
A null interruption receipt leaves confirmation pending. A verified run can contain
unmet checks and independent review requests.

## Fixed selected publication

Use a separate installation built with `--catalog-verification-enrollment`. Bind
the catalog, completed ledger, selected head, receipt and manifest, verification
release, and a distinct private evidence directory. Use Node 24.

```sh
node publication.mjs compile-enrolled-verification --input "$aos_snapshot"
node publication.mjs run-enrolled-verification --input "$aos_run_packet"
```

To qualify this installed route, compare the complete ledger and head before and after
and independently inspect the retained run. Exercise stale head or receipt before
allocation. The compiled missing-enrollment test provides refusal evidence only.

## Evaluation and candidate readiness

Use `node dist/src/module-verification/evaluation-status-command.js` from the built
installation to inspect installed evaluation custody. Add `--review-contexts` or
`--candidate-readiness` to retained-run inspection for the exact run. Use independent
owner-only custody under `module-verification-acceptance/`,
`module-verification-individual-review-acceptance/`, and
`module-verification-ordinary-checker-acceptance/`. Keep bound evidence under
`files/` by lowercase SHA-256.
Retain exact context, response, claim, and proof digests.

Require accepted individual review responses for the exact requests. A formal-artifact
requirement also needs its accepted ordinary checker proof and separate theorem
correspondence. Keep the inspected theorem, exact tool inputs and outputs, version,
binary, dependency bytes, and the accepted mapping of hypotheses to review assumptions.
The coordinator owns the checker process and the semantic judgment. Evaluation
fixtures establish their synthetic custody and scoring only.
