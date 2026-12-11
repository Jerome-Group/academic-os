---
name: local-verification
description: Verify Academic OS PR verification when changing its local runner, child checks or GitHub status publication.
---

# Repository verification status

Run `scripts/verify-pr.py` through the
[delivery journey](../verify/features/local-verification.md). The runner owns
Academic OS checks and result validation. Its vendored GitHub utility validates
candidate coordinates and reports the required `local-verification` context.

A credential finding, failed or incomplete project gate, or changed PR coordinate
must refuse success. Run `node scripts/check-formal-bindings.mjs` and
`python3 -B scripts/test_verify_pr.py` before the real PR journey.

The model covers one attempt, a monotone head or base move, scan and gate pass
bits and a fresh retry. `Start` maps to candidate validation and pending status
or refusal before the first check,
`Observe` to the child commands and complete-report validation, and `Publish`
to the final candidate check and status write. Run `LocalVerification.tla`
with `LocalVerification.cfg`, then `broken.cfg` in distinct private metadata
directories. Use Java 21, a verified TLC jar, `-XX:-UsePerfData` and an external
`-Djava.io.tmpdir`. The broken control must violate `FreshCleanPass`.
Use `view.mjs` and [the chart](chart.mmd) to read user-visible transitions.

The model describes the last read before publication. A later remote move leaves
the result attached to the old head. GitHub enforces strict base freshness.
Authenticated operator authority and locally reviewed tools are assumptions.
Model checks and fixture controls require separate live status and branch-rule
readback. Update the binding, chart and journey when the runner changes.
