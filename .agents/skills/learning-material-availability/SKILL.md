---
name: learning-material-availability
description: Verify Teaching source availability after changes to Source Map parsing, Module inventory, referenced material or readiness reporting.
---

# Teaching source availability

A declared reference can be missing only after a complete inventory. An observed ordinary file
can be available even when a different page or part of the inventory is unavailable. The overall
readiness report keeps partial inventories incomplete.

## Run

Build with [verify](../verify/SKILL.md), using owned external fixtures.

```sh
node --test dist/test/learning-materials/*.test.js dist/test/cli/learning-materials-cli.test.js dist/test/migration/selected-consumers.test.js
```

Require invalid Source Maps, unavailable roots and healthy siblings to retain distinct reports.
Check exact reference file kind, unavailable versus missing and selection order. Run pstack
`/statechart` on [LearningMaterialAvailability.tla](LearningMaterialAvailability.tla) with
`normal.cfg` and `view.mjs`, then compare [chart.mmd](chart.mmd). `ignore-partial.cfg` must break
`MissingRequiresCompleteInventory`.

In owned scratch, change `assessReference` to report an absent entry as missing regardless of
inventory completeness. Require the compiled absence distinction to fail. Restore and rerun.

## Source and bounds

`readSourceMap` admits a validated map. `assessLearningMaterials` retains declaration order and
passes provenance completeness to `assessReference`. The reference result is derived from its
exact path and observed kind. `runLearningMaterials` reports individual Module outcomes.

The model covers one reference and one observation. Compiled fixtures exercise actual file kinds,
Source Maps, retained legacy compatibility and cohorts. Verify materialization, file bytes, live
provider completeness and Teaching judgments through their own evidence.

Refresh [coverage.json](coverage.json), the model and chart after covered changes.
