---
name: seed-ownership
description: Verify exclusive staging, publication, readback and interrupted seed recovery.
---

# Seed ownership

Use the [external fixture setup](../verify/SKILL.md) and a compiled checkout.
Run `node --test --test-concurrency=1 dist/test/cli/seed-cli.test.js dist/test/cli/journal-ownership-cli.test.js`.
Check that the losing writer changes nothing, the winning writer reads its
publication back, and a stopped writer keeps ownership until process death.
The repeated seed must preserve the published files.

Run `bin/academic-os repo-models --subsystem seed-ownership --output "$new_output"`.
Compare [the chart](chart.mmd) with `SeedPublicationBoundary.tla`, `chart.cfg`
and `seed-chart-view.mjs`. Require `chart-skip-claim.cfg` to break
`ClaimBeforeStageEffect`. The bounded model follows one stage and records
whether ownership and readback succeeded. The compiled process tests cover
same-host exclusion and recovery. Concurrent external edits and provider
durability remain outside the model.
