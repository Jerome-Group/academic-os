---
name: control-publication
description: Check generated control publication, native host policy and native copy admission after changes to account resolution, owner lifetime, claims, ledger replay, expected heads, receipts, CLI, MCP or standalone packages.
---

# Check control publication

A selected control generation must have complete immutable bytes and physically owned, durably ordered publication evidence.
A broken claim, missing parent barrier or early owner release can admit unrelated bytes or acknowledge incomplete publication.

## Run

Use Node 24 or later, installed dependencies, Darwin, the Node N-API headers and Apple clang.
Use Java 21 through `JAVA` or the runner's Homebrew Java 21 default.
Run from a clean committed checkout.

```sh
npm run control-publication:check
```

The runner uses the seed skill's pinned offline TLC bytes and checks its SHA-256 and Java major version.
It builds the product, then uses separately compiled native fixtures with fixed private anchors.
It never invokes the production account resolver or supplies an arbitrary publication root.
Every run retains a fresh evidence directory outside the repository.
Use `--evidence-parent /absolute/private/directory` after `--` to choose its parent.
For Java launch changes, run `node --test .agents/skills/control-publication/java-launch.test.mjs`
from a clean checkout to check command arguments with `TMPDIR` unset.
To exercise the candidate model-only route, set `AOS_PUBLICATION_CANDIDATE_REVISION` to the exact clean HEAD.

Read the printed `results.json`, model logs, fixture `result.json`, `commands.json` and fault markers at their original paths.
Require each runtime boundary to pass with the ownership guards active. Check the expected abstract counterexamples.
Require the numeric/event checks, stable snapshots, expiry, bootstrap, CLI/MCP/extracted standalone journey and immutable byte readbacks.
The older compatibility consumer is built from a published main ancestor available in a clean clone.
The oversized registration fixture uses short path components and enough retained identities to cross the encoded limit.
Require all twelve compiled publication suite receipts. Each suite runs serially with its own
subprocess bound and retained stdout/stderr.
The native-source suite has a 25-minute aggregate bound. Its individual copy and recovery
fixtures retain their own shorter deadlines.
Require all four orphan-append/barrier interruptions to retain the old physical attempt and select a different claimed attempt.
Require the fresh competing-call schedule to keep both supplied expectations unchanged, refuse B as busy while A holds ownership, then refuse the unchanged B as stale after A succeeds. This schedule uses no crash.
The three durability cases keep their 30-second subprocess bounds and allow for all ten commands
plus fixture setup and retained readback. Require every owned direct child to have exited at command completion. The final
summary and fixture save checks use the captured exit or signal and completion observation.
The OS can reuse a numeric PID after that observation. Stopped checkpoints record the observed
wait in milliseconds and require the exact child marker within a 30-second fixture deadline.
Read runtime process-group evidence at the individual fixture boundary.
`model-only`, `failed` and `bug` are incomplete outcomes and exit nonzero.
A `bug` result preserves a current-code counterexample. Never relabel it a passed gate.

Use `--model-only` for current source navigation and bounded models. It checks Publication
source bindings and the Seed applicability subset against the active guarded maps. The ordinary
guarded run also checks the full active Seed binding and executes the runtime schedules.
The receipt records the earlier Publication and Seed revisions separately.

For a current-source diagnostic from a clean checkout, run
`npm run control-publication:check -- --model-only --current-only --candidate-revision <full-HEAD>`.
Review the current navigation reference count, publication and seed hash matches and drift, and
bounded model results. The receipt lists local availability of historical commits separately.
The diagnostic exits as `model-only` and leaves the guarded runtime evidence outstanding.

Read every TLA+ result with pstack `/statechart`.
Explain the shortest failing path in the product's words and compare it to the retained compiled schedule.
Explain the successful state flow even when a separate property fails.
The statechart tool's interpreter is separate from the pinned checker identity.

[Selection and settlement](chart.mmd) is the statechart for the one-owner boundary in
`PublicationBoundary.tla`. Run TLC with `chart.cfg`, then export with `view.mjs`.
Repeat with `chart-ignore-expected.cfg` and `chart-settle-early.cfg`.
The first fault selects after a stale expectation. The second settles after readback before retaining the receipt.
The chart reduces the owner-held public journey to selection, readback, receipt and settlement.
Use the complete suite for contention, restart, orphan handling and native policy.

## Scope

[Coverage](coverage.md) maps actions, source functions, runtime observations and reductions.
[The source binding](coverage.json) records the guarded product revision and exact covered-source hashes under `guardedRun`. Earlier verification retains its original source and scope.
The publisher model bounds are two writers, two candidates, two generations, one conflicting alias, one physical replacement, one crash/restart and one admitted effect.
One crash permits one retained unclaimed attempt and one fresh attempt. Orphan append, its file barrier and fresh reservation remain separate.
The native operations are synchronous. Expiry/drain tests establish ordering; no asynchronous native worker exists in this implementation.
Kernel exclusion, account discovery, native syscall behavior and filesystem durability remain runtime premises.
The model is neither implementation equivalence nor a universal power-loss theorem.
Existing seed evidence is checked for applicability only and supplies no publisher proof.
Pure Module transition validation precedes only new publication plans. Matching retries retain their original binding and settlement behavior.
The publisher model assumes admitted payloads. It has no Module history variables and proves no history-preservation theorem.
Run the separate `module-activity` workflow for source-bound public transition refusals and exact ledger readbacks.
For versioned Module controls, read `moduleVerificationMaintenance` in both source records.
Require 18 distinct roles and 20 supported role/schema pairs, with v2 alternatives only for verification and learning records.
Drive discovery, Module activity and produced/extracted current-v2 and pinned-v1 readbacks.
V2 structural acceptance must report verification as `not-implemented`; v1 keeps that field absent.
Schema declarations do not supply a verification compiler, grading engine or mathematical checker.

## Maintain

1. Run the ordinary command before editing verification. Retain the outcome.
2. Diff every covered source from `syncRevision`. Read intervening commit messages and identify moved functions or new writers.
   Refresh each mapped hash and literal symbol's line occurrences. The runner rejects stale navigation before TLC or native execution.
3. Classify each change as no effect, model drift, intended promise change or possible product bug. Keep claim append, syscall and parent barrier distinct.
   Preserve caller-supplied expectation before ownership separately from the resolved owned previous head. Never refresh caller input inside resolution.
4. Update the model from source. Replay every failing path against the public fixture. Keep genuine counterexamples and report them before product repair.
5. Run the guarded candidate with `--candidate-revision <full-clean-HEAD>`. Verify abstract counterexamples and actual fixture refusals with the guards active.
6. Advance the guarded revision and exact hashes after the source mapping and observed behavior agree. Commit verification separately, then run the ordinary command again.

Use pstack `/maintain-formal-verification-skill` for changes that skipped these checks.
Keep each native binary and its fixture at its original absolute path.
Inspect SQLite sidecars through metadata only. Preserve links and FIFO entries without opening or following them.
Keep product repair, live data, provider access, Shelf probes and deployment outside this verification task.

For scanner-only maintenance, also follow [native inventory](../verify/features/native-inventory.md).
Read `sharedScannerMaintenance` in the source binding and code-model map before reusing the retained
native proof. The scanner remains a read-only observation premise. Its installed source closure is
checked before account entry. Source applicability plus targeted runtime checks do not constitute a
fresh complete publication run. Preserve the earlier full-run identity and report that boundary.

## Native host policy

Read `code-model-map.json` for the source-bound properties and reductions. Require every registered Publication, native admission, generated Contract 9 and external catalog TLC case to meet its declared outcome. Read the native public-contract, repeated-history and unique-pressure results, planner accounting, physical output readbacks and produced and extracted package evidence.

Native fixtures use the OS temporary directory. Set `TMPDIR`, `TMP` and `TEMP` to the same existing private directory on a supported local filesystem before building or running. Model outputs, logs and checker state may use a separate evidence parent. Never relax private-ancestry guards to accommodate an evidence volume. The runner retains fixture paths separately from model/log paths. Inspect SQLite sidecars through metadata only.

Require the source-derived 49/70 native row vectors and all six added selector-move rows. Preserve the source-profile accounting premises and finite historical replay limit. Completed output retrieval is required only after supported history loads and physically verifies. Generated retries reserve the next complete path and retained obligations, without an invented attempt ceiling. Source identity, exact scope/metadata/bytes, dependency resolution, filesystem and process behavior remain runtime obligations. No acquisition, corpus preservation, total heap/RSS, infinite completion, power-loss or malicious-bootstrap theorem follows.

## Enrolled generated candidate

Drive the [installed genesis journey](../verify/features/controls-publication.md#enrolled-generated-candidate)
against one deliberately scoped external catalog. Require the same native
admission and held ledger prefix through planning, interrupted create, cold
recovery and replay. Compare the exact owned scaffold and ledger bytes.
Require stale source or prefix and occupied target refusals with no new
effects. Check the source and occupancy omission cases against
[the external genesis chart](external-catalog-generated-genesis-chart.mmd).

## Enrolled named placement

Drive the [enrolled batch journey](../verify/features/controls-publication.md#enrolled-named-placement)
with a fixed external catalog, admitted donor, empty generated candidate and
ordered signed groups. Join the raw donor paths to the accepted operations
before testing any effect. Check full staged and promoted byte readback and
replay through the installed entry point.

Run [ExternalCatalogNamedPlacement.tla](ExternalCatalogNamedPlacement.tla) with
the adjacent normal, ignore-order and ignore-donor configurations. Compare the
[ordered owner flow](external-catalog-named-placement-chart.mmd). The two-group
model tracks held ownership, intent, stage, promotion and settlement. Verify
compiled installer limits, physical custody and restart behavior separately.

## Initial generated Contract 9 publication

Drive the [guarded generated genesis fixture](../verify/features/controls-publication.md#initial-generated-contract-9-publication).
Compare physical selected and pinned bytes, exact cold retry and ledger invariance
for refusals. Read the Contract 8 successor and original replay in the same owner.

Run [GeneratedContract9Genesis.tla](GeneratedContract9Genesis.tla) with
`generated-contract9-genesis.cfg` and `generated-contract9-genesis-view.mjs`.
Compare [generated-contract9-genesis-chart.mmd](generated-contract9-genesis-chart.mmd).
The omission controls exercise a selected predecessor, the wrong head schema,
publication without matching owned native Evidence or named placements, older
bundles bypassing settled placements, and reconciliation before qualification.
The model covers three observed and expected head states and abstracts earlier
pending work as one settlement. Three placement states represent an empty
catalog, an exact current settlement set and all mismatches.
The guarded fixtures check actual staging, settlement and cold replay.
Follow the [retained Evidence fixture](../verify/features/controls-publication.md#owned-native-retained-evidence)
to verify receipt custody, sealed raw membership and source preservation.
Follow [named placement and Contract 9](../verify/features/controls-publication.md#named-placement-and-contract-9)
for ordinary promotion, replay and selected custody.

## Native copy

Read the `NativeCopyAdmission` model and its seven counterexamples. Check three attempts, a shared pool of two optional slots, two parent barriers and one final physical replacement. Require capacity refusal to preserve durable state and a new promoted-payload readback after owner release. Read the compiled interruption fixtures from the point of interruption through receipt settlement. Confirm original source evidence after an access-time change before the first seal. Confirm that changed content preserves the unsealed ledger and stages nothing. Confirm the retained attempt and foreign replacement keep their physical identities. Check that inspection preserves ledger bytes and a completed retry returns the original receipt.

Generate [the native copy statechart](native-copy-chart.mmd) with the statechart command using `NativeCopyAdmission.tla`, `native-copy-chart.cfg` and `native-copy-view.mjs`. The chart groups owner release, reacquisition and optional debits by the retained durable phase. The TLC traces show those transitions.

Generate [the receipt statechart](native-receipt-chart.mmd) using `NativeReceiptSlot.tla`, `native-receipt-chart.cfg` and `native-receipt-view.mjs`. Check the three staging slots, claim and exclusive rename, unacknowledged final observation and settlement. The compiled receipt fixture leaves a matching unclaimed staging file in place, stops after the next slot's rename and requires retry to reuse the claimed inode.

Check the native source, destination and sealed evidence identities through the same permanent owner. The model uses abstract slot units. Verify actual ledger event widths, descriptor allocation, complete operation-plan bytes, source stability and native process lifetimes through compiled fixtures. Kernel behavior and power-loss durability remain runtime premises.

Run the compiled descriptor-headroom fixture. Require refusal before staging or a ledger append under the lower process limit. Interrupt the normal-limit copy after promotion. Verify that retry under the same lower limit settles the retained copy. Read back the disk-headroom observations from the native handle fixture. Scope space claims to the point-in-time forecast and the tested same-volume case.
