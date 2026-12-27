---
name: repository-publication-boundary
description: Check exact public paths and content scanning before adding ignored assets.
---

# Publication boundary

Before force-adding an ignored asset, verify its provenance and explain the
exception in the PR. Keep coursework, private logs and provider state out of
Git. Run `bin/academic-os capabilities check --profile privacy --json` and
`npm run cheatsheet-runtime:check`. The scan covers tracked and unignored worktree candidates and staged Git
objects, up to 8 MiB per candidate. Matching Git object IDs reuse worktree
results. Larger candidates fail the check. Review provenance independently,
including any new synthetic or normative line approval. Each approval in
[src/privacy/approved-publication-line-hashes.ts](../../../src/privacy/approved-publication-line-hashes.ts)
consumes one exact line at its recorded path. Match new digests to the reviewed
source bytes, without the line ending. Credential and private-path checks still
run on the original input.
The scan cannot establish distribution rights or clear earlier history.

The positive property scans the real publication candidates, including the
distributed TeX files. The negative control crosses each asset with three
placements and all combinations of the two fixture markers.

After [building](../verify/SKILL.md), run `node --test dist/test/privacy/publication-boundary.test.js`.
Separately admit a sibling path and omit the academic content check in a
disposable build. Require the negative case to catch each change.
The staged-blob case requires detection after a private file is staged then
sanitized or removed in the worktree. The fixture checks that Git honors a
selected index for the scan and keeps writes to a synthetic repository isolated
from the caller's index. The executable-test case allows the
reviewed line once and detects a duplicate or an added marker.
Restore the implementation and rerun. Verify [bindings](coverage.json) with
`node scripts/check-formal-bindings.mjs`.
