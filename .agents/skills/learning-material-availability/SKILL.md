---
name: learning-material-availability
description: Verify ordered teaching references against a complete or partial inventory.
---

# Learning materials

Run `node --test dist/test/learning-materials/*.test.js dist/test/cli/learning-*.test.js`
after building. Check that ordered units retain their keys and exercise sets,
a missing file requires complete inventory, and one failed target leaves
healthy sibling reports available.

On macOS, run `node --test dist/test/skills/learn-source-map.test.js`. The copied
reader validates the full map before projecting a unique `--target`. Reject an
invalid unit outside the selected target and retain full output for ambiguous names.
Drive `--name` on the same copied reader. A current S1 activity takes the opening
year. An old S2 paper takes the closing year and keeps the old code at the end.
The full map retains verified final editions even with empty units. Omit them
from a matched unit and refuse duplicate declarations.
Drive `--lesson` through the same copied-reader test. Verify named stock tutorials
retain every covered unit, selected source and shared-file block after full validation.
Verify live controls, the current stock router, stock-tail projection, full-text fallback for
customized controls and the malformed or linked control refusal. Exercise the bounded
prior-record read with a generic filename, a file shared through a path alias, replacement record,
and linked or oversized area. For upgrades, repeat the selection with the exact
previously pinned stock controls and verify the same scope and compact markers.
Use the
[teaching journey](../verify/features/teaching.md) to check the first source call and
scope of PDF and prior record reads. The inventory model below has the same bounds.
The copied reader must admit a non-semester Definition only with both evidenced exceptions.
Require the missing-exception controls and the configured Task Register refusal.
These are runtime reader and authority checks.

For evaluation changes run `node --test dist/test/verification/native-evaluation.test.js`.
Protected checks bind a trial, response and local rendering to the independent
verdict. Reject altered inputs or output after capture. Assess explanations and
visible delivery separately with [native sessions](../verify/native-evaluation.md).

Drive the copied teaching artifact verifier with the
[teaching runtime test](../verify/features/teaching.md). Read back prepared PDF,
text and preview evidence, exclusive creation and exact reviewed readback. Require
failed builds and intervening destination edits to preserve user PDFs. Verify that
changed review evidence blocks publication and unsupported dependencies preserve
review-only candidates. These are runtime checks for artifacts, separate from
the inventory model.

Run `bin/academic-os repo-models --subsystem learning-material-availability --output "$new_output"`.
Compare [the chart](chart.mmd) with `LearningMaterialAvailability.tla`,
`normal.cfg` and `view.mjs`. The `ignore-partial.cfg` control must violate
`MissingRequiresCompleteInventory`. The bound is one expected reference and
one inventory. The model does not assess mathematical content or teaching quality.
