---
name: audit-observations
description: Verify observation admission, change classification and version boundaries.
---

# Audit comparison

Check all 16 prior/current pairs of two actionable findings with pass and
inapplicable rows present. A version change has a separate result. Require
complete inventory from the same source and target. Verify that history skips
incompatible records and retains the latest compatible observation.

The mounted Research CLI fixture preserves rule set 2 bytes, reports them as
incompatible and compares consecutive rule set 3 observations. Run it with
`node --test --test-name-pattern "preserves v2" dist/test/cli/research-project-cli.test.js`.

After [building](../verify/SKILL.md), run:

```sh
node --test dist/test/observation/compare-audit-observations.test.js
node --test dist/test/mounted/record-audit-observation.test.js dist/test/mounted/record-research-audit-observation.test.js
node scripts/check-formal-bindings.mjs
```

In a disposable build, skip the contract-version comparison and check that the
contract-change case fails. Accept all inventory provenance and check that the
incompatible inventory case fails. Restore the implementation and rerun.
The [bound tests](coverage.json) use synthetic targets.
