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
Drive `--lesson` through the same copied-reader test. Verify live controls, the
exact stock markers, stock-tail projection, full-text fallback for customized
controls and the malformed or linked control refusal. The inventory model below has the same bounds.
The copied reader must admit a non-semester Definition only with both evidenced exceptions.
Require the missing-exception controls and the configured Task Register refusal.
These are runtime reader and authority checks.

Run `bin/academic-os repo-models --subsystem learning-material-availability --output "$new_output"`.
Compare [the chart](chart.mmd) with `LearningMaterialAvailability.tla`,
`normal.cfg` and `view.mjs`. The `ignore-partial.cfg` control must violate
`MissingRequiresCompleteInventory`. The bound is one expected reference and
one inventory. The model does not assess mathematical content or teaching quality.
