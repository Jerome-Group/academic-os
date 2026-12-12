---
name: artifact-naming
description: Verify complete-set naming and occupied path conflicts.
---

# Artifact naming

Exercise `resolveArtifactNames` across all ordered pairs of three names,
two input orders, file and directory ancestors, descendants, exact and
case-folded occupancy. Check the pinned Unicode examples separately.
Resolution does not admit a filesystem write.

After [building](../verify/SKILL.md), run `node --test dist/test/naming/resolve-artifact-names.test.js`.
Omit the exact occupied-key comparison in `hasCollision` in a disposable
build. The overlap case must expose the unsafe output path.
Restore the implementation and rerun. Verify [bindings](coverage.json) with
`node scripts/check-formal-bindings.mjs`.
