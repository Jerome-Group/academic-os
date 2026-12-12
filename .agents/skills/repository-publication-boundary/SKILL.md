---
name: repository-publication-boundary
description: Check exact public paths and content scanning before adding ignored assets.
---

# Publication boundary

Before force-adding an ignored asset, verify its provenance and explain the
exception in the PR. Keep coursework, private logs and provider state out of
Git. Run `bin/academic-os capabilities check --profile privacy --json` and
`npm run cheatsheet-runtime:check`. The scan covers local candidates. It
cannot establish distribution rights or clear earlier history.

The path property crosses each distributed TeX asset with three placements
and all combinations of the two fixture markers.

After [building](../verify/SKILL.md), run `node --test dist/test/privacy/publication-boundary.test.js`.
Separately admit a sibling path and omit the academic content check in a
disposable build. Require the negative case to catch each change.
Restore the implementation and rerun. Verify [bindings](coverage.json) with
`node scripts/check-formal-bindings.mjs`.
