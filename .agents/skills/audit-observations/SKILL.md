---
name: audit-observations
description: Verify observation admission, change classification and version boundaries.
---

# Audit comparison

Check all 16 prior/current pairs of two actionable findings with pass and
inapplicable rows present. A version change has a separate result.
Validate both Module and Research observation shapes. These fixtures do
not measure an actual target. The mounted Research CLI fixture preserves rule set 2
bytes, reports them as incompatible and compares consecutive rule set 3 observations.
Run it with `node --test --test-name-pattern 'preserves v2' dist/test/cli/research-project-cli.test.js`.

After [building](../verify/SKILL.md), run `node --test dist/test/observation/compare-audit-observations.test.js`.
In a disposable build, skip the contract-version comparison. The
contract-change case must report spurious ordinary drift.
Restore the implementation and rerun. Verify [bindings](coverage.json) with
`node scripts/check-formal-bindings.mjs`.
