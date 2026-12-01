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
collisions. The fixture independently checks source and destination membership and bytes.

Copy the model, configurations and view to external scratch. Use pstack statechart with
`normal.cfg`, Java 21 and the [pinned TLC](../seed-ownership/SKILL.md). Compare the result
with [chart.mmd](chart.mmd). Require each failure configuration to break its matching invariant.

| Check | Product code |
| --- | --- |
| Source | `compileNativeArtifactPlan` compares the expected observation digest, which includes the receipt, admission, manifest and preservation-policy digests, then checks the canonical member list against the manifest digest. |
| Destination | The compiler checks the expected observation digest and different root ID. It compares the naming occupancy with that observation. |
| Classification | `regularMembers` checks the parent tree. The compiler binds exactly one reviewed naming artifact per regular member. |
| Naming | `resolveArtifactNames` resolves the full set and occupied paths. |
| Output | The CLI emits the canonical report to stdout. The plan carries unadmitted authority. |

The model checks all 16 combinations of four gate outcomes for one packet. It abstracts schema,
ordering, file reads, collisions and digest mechanics. The compiled fixture drives those boundaries.
Neither observation establishes on-disk custody. The owner must later bind the projected members to the actual native manifest and receipt. Host admission, execution and recovery need separate proof.
