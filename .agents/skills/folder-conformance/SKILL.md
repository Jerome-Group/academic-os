---
name: folder-conformance
description: Verify the pure Module and Research folder checks against inventory and contract rules.
---

# Folder conformance

Check every universal path against a separate expected inventory, then
remove or mistype one entry at a time. The Research seed and versioned
planner cases cover separate authorities. Require both audits to reject retired
instruction files without scheduling recreation. Run `npm run rule-coverage:check`
for complete normative rule evidence. No mounted changes are authorized.

After [building](../verify/SKILL.md), run `node --test dist/test/conformance/audit-universal-structure.test.js`.
In a disposable build, drop one universal path from the audit. Require
the missing-entry assertion for that exact path to fail.
Restore the implementation and rerun. Verify [bindings](coverage.json) with
`node scripts/check-formal-bindings.mjs`.
