---
name: native-artifact-plan
description: Verify the read-only native artifact migration plan after changes to source and destination bindings, classification coverage or naming.
---

# Native artifact plan

Follow [Verify Academic OS](../verify/SKILL.md) for the build, doctor and external scratch.
Run the compiled CLI fixture.

```sh
node --test dist/test/migration/native-artifact-plan-cli.test.js
```

Require identical output on repeat and reordered observations. Require exit two and no plan
for stale receipts, an omitted subtree under the same manifest, stale destination heads, root identity reuse, missing coverage and naming
collisions. For version 2, check that reserved controls have archive dispositions and retained
files stay at their exact paths. Check that Finder archive dispositions preserve the raw member
without adding a target path. Exercise empty Icon markers and explicit nonempty desktop
metadata, along with unchanged-material compatibility. Require refusal for unsupported marker
names, invalid marker kinds or digests, and missing, duplicate or conflicting dispositions.
The fixtures independently check exact membership, input bytes and observed effects.

Copy the model, configurations and view to external scratch. Use pstack statechart with
`normal.cfg`, Java 21 and the [pinned TLC](../seed-ownership/SKILL.md). Compare the result
with [chart.mmd](chart.mmd). Require each failure configuration to break its matching invariant.
The retention configurations must violate `CoversRetention` and `ArchivesControls`.

| Check | Product code |
| --- | --- |
| Source | `compileNativeArtifactPlan` compares the expected observation digest, which includes the receipt, admission, manifest and preservation-policy digests, then checks the canonical member list against the manifest digest. |
| Destination | The compiler checks the expected observation digest and different root ID. It compares the naming occupancy with that observation. |
| Membership | `regularMembers` validates the raw parent tree before retention. |
| Retention | `planRetainedMembers` binds exact member paths to evidence and routes reserved controls and verified Finder markers to archive dispositions. Planned retained files join destination occupancy before naming. |
| Classification | The compiler verifies exactly one retention disposition or reviewed naming artifact per regular member. |
| Naming | `resolveArtifactNames` resolves the full set and occupied paths. |
| Output | The CLI emits the canonical report to stdout. The plan carries unadmitted authority. |

The model checks all 64 combinations of six gate outcomes for one packet. It abstracts schema,
ordering, file reads, collisions and digest mechanics. The compiled fixture drives those boundaries.
Neither observation establishes on-disk custody. The owner must later bind the projected members to the actual native manifest and receipt. Host admission, execution and recovery need separate proof.

## Historical controller projection

Follow the [private packet journey](../verify/features/native-artifact-plan.md#historical-controller-projection).
Run `node --test dist/test/migration/historical-controller-projection-cli.test.js`.
Use an independently sealed archived packet for a positive replay. Compare proposal and source
digests, check unknown provenance, and require all archived Curation rows to remain pending
custody. Repeat the command and compare bytes. Require stale release, modified controller,
missing receipt, stale acceptance, borrowed copied-manifest, and competing identity refusals.
The compiled synthetic fixture also checks the closed acceptance grammar, equivalent
authority names, and refusal when Profile expansion would exceed the publication limit.

Run `HistoricalControllerProjection.tla` with `historical-controllers.cfg` and
`historical-controllers-view.mjs`. Compare `historical-controllers-chart.mmd`.
The ignore-custody configuration must violate `RequiresCustody`. Replay with altered
controller bytes under the retained plan digest and require the compiled command to refuse.
The model covers one request with five binary gate outcomes. It abstracts packet reads and
release, acceptance, receipt, membership and schema validation. The compiled action checks
supplied detached archive observations. Host qualification and publication remain separate.

## Shared Preferences projection

Follow the [shared Preferences journey](../verify/features/native-artifact-plan.md#historical-shared-preferences).
Run `node --test dist/test/migration/historical-preferences-projection-cli.test.js`.
Require deterministic control and dependency bytes, stale pin refusal, and refusal when the
accepted archive contains an equivalent local overlay path.

Run `HistoricalPreferencesProjection.tla` with `historical-preferences.cfg` and the
matching view. The ignore-overlay configuration must violate `RequiresOverlayAbsence`.
Replay with the guarded synthetic local overlay. The six-gate model abstracts byte and
release checks, the closed archive, overlay path equivalence, and the closing read.

### Joined archive evidence

Use the [joined archive evidence command](../verify/features/native-artifact-plan.md#joined-archive-evidence)
to exercise the closed single-packet controller and shared Preferences join. In
the compiled fixture, read back every Evidence ID against its exact retained
bytes and require a borrowed acceptance, changed pin and local overlay to refuse.
Keep the exact archived repeat and dependency checks in private evidence.
