---
name: module-activity
description: Verify generated Module Activity closeout after changes to preparation, the frozen plan, release binding, selection or receipt replay.
---

# Module Activity closeout

The close operation rederives the full frozen plan under the active release before publication.
An accepted replay returns the original selected receipt even after another generation is current.

## Run

Build through [verify](../verify/SKILL.md) with owned external scratch. Run the compiled Module
Activity workflow, then read its actual CLI and HTTP MCP results alongside the ledger snapshots.

```sh
node dist/src/cli.js capabilities verify --workflow module-activity --json
```

Require byte-equal before and after ledger snapshots for the old-release CLOSE and the
schema-valid changed plan. The fixture produces the old plan through SUBMIT under a
different synthetic release. CLOSE must refuse it with `release-conflict` before rederivation.
After the selector rename interruption, stale B must return `stale-head` while leaving
A's original receipt already settled. Read `stale-b-a-receipt.json` and both ledger snapshots
before checking A's later replay with B current.

Run pstack statechart with [ActivityCloseout.tla](ActivityCloseout.tla), `normal.cfg` and
`view.mjs`. Compare [chart.mmd](chart.mmd). `ignore-plan.cfg` must break
`PublishedNeedsRederivedPlan`. `ignore-release.cfg` must break `RederivationRequiresActiveRelease`.

In an isolated compiled checkout, bypass only the CLOSE release guard and require the
release-conflict assertion to fail. Separately move publication reconciliation after
plan freezing and require the immediate receipt assertion to fail. The changed-plan
control bypasses the final plan digest comparison. Restore exact bytes and rerun.
Retain the fixture's synthetic anchor and package evidence at their external paths.

## Source and bounds

| Step | Product source |
| --- | --- |
| Read the plan | `parseActivityInput` checks the complete packet. `activityRelease` binds the real installed checker release. |
| Rederive | `freezeActivityPlan` calls `deriveActivityCloseout`, validates the generated bundle and checks the predecessor transition. Close compares the entire plan digest before `publication.publish`. |
| Settle and replay | The publication service settles the selected original receipt before freezing a later request. Module Activity returns the original receipt alongside the independently current generation. The compiled journey checks both IDs. |

Product sources were checked at `6171c328a644d008fca653efcd7f62969a1c9c1a`.
The model begins after preparation and distinguishes exact, changed and old-release plans.
It bounds one selection, one interruption, one stale request and one later selection. The native synthetic
journey checks actual process effects and retained bytes. Academic claims, live provider writes
and authenticated teaching are outside this proof.

Update [coverage.json](coverage.json), the model and chart together with source changes.
