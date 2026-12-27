---
name: configuration
description: Verify local, cohort and service target discrimination.
---

# Configuration admission

The shape check covers all 32 subsets of the five target fields with valid
values. Separate cases exercise malformed bytes and private diagnostics.
Use synthetic configuration. Calendar horizons must be real ISO date-times with
an explicit offset. Parsing cannot establish access.

After [building](../verify/SKILL.md), run:

```sh
node --test dist/test/config/configuration-boundary.test.js \
  dist/test/cli/calendar-state-root-cli.test.js
```

Calendar setup checks canonical directory roots before provider access. The
fixture covers a valid external state alias, aliases into Drive, and files in
either root position.
In a disposable build, remove the conflicting-shapes refusal in
`validateConfig`. Require the mixed-target diagnostic assertion to fail.
Replace the instant validator with permissive JavaScript date parsing. Require
the offset and real-calendar-date case to fail. Restore the implementation
and rerun. Verify [bindings](coverage.json) with
`node scripts/check-formal-bindings.mjs`.
