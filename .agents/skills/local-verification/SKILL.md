---
name: local-verification
description: Verify Academic OS PR proof selection, model and runtime evidence, or GitHub App publication.
---

# Repository verification status

Run the [protected delivery journey](../verify/features/local-verification.md). The repository
owns check selection and runs the compiled runtime cases and TLC. The org controller
rechecks current GitHub coordinates, matches the protected policy and publishes the App check.
When the report names host cases, run `repo-verify --host-runtime` and compare the exact
case list and revision coordinates before the squash.

Run `PYTHONPATH=scripts python3 -B -m unittest scripts/test_repository_profile.py scripts/test_verify_pr.py`.
Require refusal for stale coordinates, omitted owners or cases, failed runtime checks,
all-skipped runtime checks and a model log that reports the wrong invariant. The legacy
runner fixtures preserve checks for failed or incomplete quality results.

Run `bin/academic-os repo-models --subsystem local-verification --output "$aos_models"`
in owned private external scratch. The normal config must satisfy `FreshCleanPass`,
`CompleteModels` and `CompleteRuntime`. Require `broken.cfg` to violate `FreshCleanPass`,
`omit-models.cfg` to violate `CompleteModels` and `omit-runtime.cfg` to violate
`CompleteRuntime`. Render `view.mjs` against the normal config and compare the
[chart](chart.mmd).

The model covers one attempt, an intervening head or base change, ordinary check results,
model and runtime evidence admission, and starting over. `Start` maps to candidate
admission, `Observe` to the repository checks and the evidence readers, and `Publish`
to the controller's fresh GitHub read and check result. The App trust boundary, offline
sandbox and GitHub enforcement require independent live readback. Refresh
[coverage.json](coverage.json) after changing covered sources.
