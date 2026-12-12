---
name: learning-material-availability
description: Verify ordered teaching references against a complete or partial inventory.
---

# Learning materials

Run `node --test dist/test/learning-materials/*.test.js dist/test/cli/learning-*.test.js`
after building. Check that ordered units retain their keys and exercise sets,
a missing file requires complete inventory, and one failed target leaves
healthy sibling reports available.

Run `bin/academic-os repo-models --subsystem learning-material-availability --output "$new_output"`.
Compare [the chart](chart.mmd) with `LearningMaterialAvailability.tla`,
`normal.cfg` and `view.mjs`. The `ignore-partial.cfg` control must violate
`MissingRequiresCompleteInventory`. The bound is one expected reference and
one inventory. The model does not assess mathematical content or teaching quality.
