---
name: native-inventory
description: Verify native inventory admission after changes to scanner binding, walk comparison, diagnostic completeness or source fingerprinting.
---

# Native inventory admission

A complete inventory binds the installed scanner and agrees on the raw membership and
retained representation from two physical walks. A mismatched or partial observation has
no source fingerprint.

## Run

Use the parent [verify skill](../verify/SKILL.md) with owned external fixtures. Build the
effective Darwin adapter and run the compiled tests.

```sh
node --test dist/test/migration/native-inventory.test.js dist/test/migration/native-inventory-cli.test.js
```

Read back exact filesystem bytes, link identity and metadata, plus the refused or incomplete
reports. Preserve the host qualification for Darwin and portable cases.

The Darwin membership fixture first runs the bound production scanner in a disposable installation.
It then compiles the unchanged formatter and core with a test-only wrapper that renames one
member after the first physical walk returns. Only the copied executable and its binding change.
Require exit 2, both exact membership diagnostics and no fingerprint. Confirm the renamed member
retains the same inode and bytes. The wrapper never ships with the production scanner.

Run pstack `statechart` on `InventoryAdmission.tla` with `normal.cfg`, `view.mjs`, pinned TLC
from [seed ownership](../seed-ownership/SKILL.md), and Java 21 in external scratch.
Compare the result with [chart.mmd](chart.mmd). `accept-changed.cfg` must break
`FingerprintRequiresEqualCompleteWalks`.

In an isolated runtime, bypass only the two-walk mismatch diagnostic in `assemble.ts`.
The compiled portable fixture with membership present in one walk must observe the bad
successful report and fail. Restore and rerun. Compare the live adapter's changed-file
readback with the model refusal.

## Bounds and source

| Step | Product source |
| --- | --- |
| Bind adapter | `inventoryNativeRoot` validates installed helper binding before starting the scanner. |
| Observe twice | The scanner walks the physical tree twice. `assembleNativeInventory` separates actual records by pass. |
| Compare and report | Membership and stable metadata are compared by raw path. Incomplete or refused reports carry no fingerprint. |

The model chooses equal, changed or partial observation for one root. It abstracts individual
filesystem operations and hash equality. The compiled fixtures exercise native metadata and
process boundaries. Two walks do not prove a simultaneous snapshot against arbitrary writers.

Refresh [coverage.json](coverage.json) and the chart alongside the product and fault checks.
