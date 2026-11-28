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

Require identical `changed-frozen-plan-before.jsonl` and `changed-frozen-plan-after.jsonl`.
The request changes the plan's reported session status while keeping a schema-valid packet.
Require refusal from plan rederivation before selection. Preserve the subsequent real interruption
after selector movement and before receipt, same-request recovery, later selection and replay.

Run pstack `/statechart` with [ActivityCloseout.tla](ActivityCloseout.tla), `normal.cfg` and
`view.mjs`. Compare [chart.mmd](chart.mmd). `ignore-plan.cfg` must break
`PublishedNeedsRederivedPlan`.

In an isolated compiled checkout of the same source, bypass only the comparison between
`digest(verified)` and `digest(plan)` in `createModuleActivityService.close`. The changed-plan
CLI journey must fail its refusal check. Restore exact bytes and rerun. Keep the fixture's
synthetic anchor and package evidence at their original external paths.

## Source and bounds

| Step | Product source |
| --- | --- |
| Read the plan | `parseActivityInput` checks the complete packet. `activityRelease` binds the real installed checker release. |
| Rederive | `freezeActivityPlan` calls `deriveActivityCloseout`, validates the generated bundle and checks the predecessor transition. Close compares the entire plan digest before `publication.publish`. |
| Settle and replay | The publication service settles the selected original receipt, and the Module Activity route returns it alongside the independently current generation. The compiled journey checks both IDs. |

The model begins after preparation and distinguishes exact, changed and old-release plans.
It bounds one selection, one interruption boundary and one later selection. The native synthetic
journey checks actual process effects and retained bytes. Academic claims, live provider writes
and authenticated teaching are outside this proof.

Update [coverage.json](coverage.json), the model and chart together with source changes.
