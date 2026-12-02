---
name: maintenance-curation
description: Check the morning curation handoff after changes to the observer, work order, prompt, or independent postflight.
---

# Morning curation handoff

New arrivals and missing placed files must stay visible when many historical sources are absent.
A daily session can spend its time repeating the historical inventory while an arrival goes unplaced.

## Run

Use the project [verify skill](../verify/SKILL.md) to build and set external scratch and evidence paths.
Run the compiled Module-session fixtures from the repository root.

```sh
node --test dist/test/routine/codex-module-session.test.js
```

Require both bulk cases, the single missing source, and the missing derived output cases to pass.
The fixtures read the private work order, the actual session arguments, and independent postflight output.
For initial and correction attempts, require one full assignment in the developer instructions
and a short positional start message. Check that the full recovery instructions still survive.

Copy `CurationHandoff.tla`, both configurations, and `view.mjs` to owned external scratch.
Use pstack `/statechart` with `normal.cfg`, the repository's pinned TLC from
[seed ownership](../seed-ownership/SKILL.md), and Java 21 with external temp and PerfData disabled.
Read the report and compare its chart with [chart.mmd](chart.mmd).
Require every invariant and deadlock check to pass.

## Failure controls

Run the same model with `retain-bulk.cfg`. It must fail `BulkRemainsObservation` and
`ActionableOverflowExact`. The shortest path observes the bulk absence, then includes it in the daily work order.

In a scratch copy of `curationWorkOrder`, always return the observation with a zero bulk count.
Build and run the same Module-session fixtures. Both bulk cases must fail.
Restore the source, rebuild, and confirm the fixtures and unmodified model pass again.

## Assignment delivery

Run pstack `/statechart` on [PromptDelivery.tla](PromptDelivery.tla), with
`delivery.cfg` and `delivery-view.mjs`. Compare [delivery-chart.mmd](delivery-chart.mmd).
`duplicate-delivery.cfg` must violate `AssignmentExactlyOnce`. In a scratch product copy,
restore the full assignment as the positional argument and rebuild. The compiled one-copy
and byte-count assertions must fail. Restore and rerun.

Retain before and after encoded argument bytes for the same representative work orders.
Use an ephemeral read-only Codex CLI call against a synthetic work order to confirm the
developer instructions reach the model and produce the expected structured result.
The model check covers initial and correction delivery counts. The process receipts measure
argument bytes and verify that synthetic result. Evaluate production token use and duration
from completed scheduled receipts.

## Historical NTULearn root keys

Run `node --test dist/test/routine/observe-maintenance-curation.test.js`. The historical-key
fixture must reconcile one matching file and keep changed bytes, links, wrong roots, conflicting
keys and a current open decision actionable. Removing a receipt also prevents historical reuse.
In an isolated copy, bypass only the source-digest comparison. The same-length changed-byte
fixture must fail. Restore and rerun the compiled observer and Module session checks.

Run pstack `/statechart` on `HistoricalCurationKeys.tla` with `historical.cfg` and
`historical-view.mjs`. Compare [historical-chart.mmd](historical-chart.mmd).
`historical-ignore-digest.cfg` must violate `ReuseNeedsExactBytes`.

`observeMaintenanceCuration` checks complete inventory, current receipts and current decisions
before consulting `historicalCurationSources`. The latter matches one historical root key to an
ordinary source in its exact declared destination and compares its SHA-256. Until the digest
matches, the source stays actionable. Existing destination and decision checks still apply.
The model bounds one observation; the runtime restricts candidate reads to at most 100 files and
32 MiB per observation. It proves the matched source bytes at observation time. Output bytes,
provider-wide consistency and model completion require separate evidence.

## Source and bounds

| Model step | Product code |
| --- | --- |
| `ObserveModule` | `observeMaintenanceCuration` prioritizes current items and caps the observation at 100. |
| `PrepareDailyWorkOrder` | `curationWorkOrder` keeps current items and adjusts overflow when it withholds bulk paths. |
| `Done` | `codex-module-session.ts` persists the work order, then dispatches the same data with `morningSessionPrompt`. |

TLC checks zero through four current items and historical absences against a two-item budget.
The compiled fixtures exercise the production budget with 150 historical absences and one or 101 current arrivals.
The model covers the handoff counts, with current item kinds grouped together. The chart omits terminal self-loops.
Model judgment, file placement, provider completeness, and enforcement of withdrawal decisions require separate evidence.

Compare [coverage.json](coverage.json) with the named Git blobs before relying on this proof.
The Git commit introducing the binding records the verified version. Refresh the bindings, runtime proof,
model, and chart together after covered changes. Use pstack `/maintain-formal-verification-skill` for stale proof.


## Selected maintenance authority

Run the compiled selected cases in `codex-module-session.test.ts` and
`selected-audit-readiness.test.ts`. Require selected dispatch, ordered overflow recovery,
actual fake-child argv, validated results, journal-safe ordinary docs, damaged/removed
selected authority, unpublished record writes, invalid result and nonzero exit coverage.
Legacy correction remains covered by the same Module-session suite.

The assignment names the selector and each immutable role path/digest. Omitted units come
from the selected source-map record's ordered `record.units`; retained YAML supplies no
selected role. Selected control amendments become structured parked proposals. Curation
and ordinary docs retain their existing journal and safety proofs. Tasks/Calendar remain
read-only, and neither legacy nor selected maintenance may publish a first/replacement selector.

Copy `SelectedMaintenance.tla` and its `selected*.cfg` files to external scratch. With pinned
TLC and external Java temp/disabled PerfData, require `selected.cfg` to pass both invariants
and deadlock checks. `selected-ignore-before.cfg` must fail `FreshDispatch`;
`selected-ignore-after.cfg` must fail `VerifiedBasis`. Compare `selected-chart.mmd`.
The product bindings are `verifyMaintenanceControlAuthority` immediately before/after the
child and the prohibited-write observation in `codex-module-session.ts`. Authority changes
are reported without claiming the child caused them. The bounded model covers authority
reconciliation, not atomic snapshots, child obedience, byte-fidelity curation or external APIs.
A change reverted between observations is outside this detection boundary.

## Generated Contract 9 Maintenance

Run the generated Module case in `dist/test/cli/routine-morning-cli.test.js`. Require a quiet
read-only structural receipt for the valid fixture and an actionable report for its missing
import receipt, changed manifest and competing selectors. Confirm the fixture content,
configuration and provider state stay byte-identical during each observation and the
coursework child stays uninvoked.

Copy `SelectedMaintenance.tla`, `selected-view.mjs` and the `selected*.cfg` files to external
scratch. Regenerate [the authority chart](selected-chart.mmd) with `selected.cfg` and compare it
with the committed copy. The chart omits terminal self-loops. Require
`selected-ignore-generated-readback.cfg` to violate `CurrentGeneratedReport` and
`selected-allow-generated-child.cfg` to violate `GeneratedAuthorityIsReadOnly`.

The model bounds one target, one change before dispatch and one possible child result.
`observeCanonicalStructure` revalidates the selected controls before retaining the report.
The compiled journey checks the private receipt and the import and Task Register prelude.
The structural report covers only the rules named in the receipt. It grants no repair,
coursework evaluation or publication authority.
