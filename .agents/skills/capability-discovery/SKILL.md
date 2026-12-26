---
name: capability-discovery
description: Verify lookup and rejection after catalog or dispatcher changes.
---

# Exact capability lookup

The property ranges over the installed catalog, all its proper prefixes
that are not IDs, and a foreign ID. CLI fixtures cover invocation and refusal.
A successful lookup establishes discoverability only. The compiled controls
compare Imports usage with the CLI parser and Operations discovery with the
configured dispatcher. The workflow check rejects absent, empty and all-skipped
or all-todo selections even when Node reports a successful process.

After [building](../verify/SKILL.md), run `node --test dist/test/capabilities/capabilities.test.js`.
In a disposable build, allow prefix matching in `capabilityIndex`.
Require an unexpected action in the negative case.
Restore the implementation and rerun. Verify [bindings](coverage.json) with
`node scripts/check-formal-bindings.mjs`.
