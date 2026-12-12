---
name: configuration
description: Verify local, cohort and service target discrimination.
---

# Configuration admission

The shape check covers all 32 subsets of the five target fields with valid
values. Separate cases exercise malformed bytes and private diagnostics.
Use synthetic configuration only. Parsing cannot establish access.

After [building](../verify/SKILL.md), run `node --test dist/test/config/configuration-boundary.test.js`.
In a disposable build, remove the conflicting-shapes refusal in
`validateConfig`. Require the mixed-target diagnostic assertion to fail.
Restore the implementation and rerun. Verify [bindings](coverage.json) with
`node scripts/check-formal-bindings.mjs`.
