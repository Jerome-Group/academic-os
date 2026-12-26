---
name: local-verification
description: Verify Academic OS PR proof selection, protected template integrity, and local delivery evidence.
---

# Repository verification and protected squash

Run the [protected delivery journey](../verify/features/local-verification.md).
The repository selects and executes the protected template check, compiled
runtime cases and TLC. Its squash preflight rechecks local proof logs and
current GitHub coordinates. Up to three runtime owners use distinct temporary
roots beside the prepared checkout. The runner settles them before admission and
records their evidence in selection order. When the portable report names
host cases, compare the exact host case list and revision before admission.

Run `PYTHONPATH=scripts python3 -B -m unittest scripts/test_repository_profile.py`.
Require appended protected and host cases to select their owners alongside current and
protected owners of changed files. Require full selection for removed, reordered, replaced
or duplicated cases, mixed global changes, unbound source changes and other schema edits.
Require refusal for stale coordinates, omitted owners or cases, failed and
skipped runtime checks, incomplete quality results, and the wrong invariant.
Run the actual template guard on a disposable candidate with shared text
changed or the common engineering guide removed. Require both refusals.
Restore the shared files, change only a designated local section, and require
a pass.

Run `bin/academic-os repo-models --subsystem local-verification --output "$aos_models"`
in owned private external scratch. The normal config must satisfy
`FreshCleanPass`, `CompleteModels`, `CompleteRuntime` and `CompleteTemplate`.
Require `broken.cfg`, `omit-models.cfg`, `omit-runtime.cfg` and
`omit-template.cfg` to violate those respective invariants. Render `view.mjs`
against the normal config and compare the [chart](chart.mmd).

The model covers one attempt, an intervening head or base change, ordinary
check results, template, model and runtime evidence admission, and a retry.
`Start` maps to candidate admission, `Observe` to the repository checks and
evidence readers, and `Admit` to the repo-local protected squash preflight.
The model treats completeness relative to the selected plan. The Git fixture exercises
selection from prior and candidate schemas and source ownership.
The proof assumes custody of the local checkout and evidence. GitHub checks
the reviewed head at squash. The merged parent and tree readback detects
a base race at the network boundary. Refresh [coverage.json](coverage.json)
after changing covered sources.
