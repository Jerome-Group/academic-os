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

## Selected Source Map readback

The YAML-free compiled `learning-materials-cli` case checks ordered units `10`, `2`, exact
available and missing references, selected path/digest evidence and explicit `record: null`.
An absent selected role stays absent even when a retained YAML Source Map appears. A corrupt
selected record or unsupported native authority cannot borrow that YAML; healthy siblings
keep their independent results.

`runLearningMaterials` admits only legacy or selected `inspectMountedModule` views. A selected
view supplies its ordered Source Map directly; errors name selected paths through the authority
projection. The JSON and human reports identify the selector and record hashes or selected absence.

Run pstack statechart on [SourceMapAuthority.tla](SourceMapAuthority.tla) with `authority.cfg`
and `authority-view.mjs`. Compare [authority-chart.mmd](authority-chart.mmd).
`authority-ignore-selected.cfg` must break `SelectedNeverFallsBack` and
`AbsentSelectionStaysAbsent`. In owned compiled scratch remove `selected !== undefined ||`
from Source Map selection. Require the YAML-free CLI case to fail, restore exact bytes and rerun.
This bounded model selects one Module read route; inventory availability keeps the existing
separate model. Live provider completeness and deployed-host readback remain separate evidence.
