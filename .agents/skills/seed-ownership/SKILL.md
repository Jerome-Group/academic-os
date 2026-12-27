---
name: seed-ownership
description: Verify exclusive staging, publication, readback and interrupted seed recovery.
---

# Seed ownership

Use the [external fixture setup](../verify/SKILL.md) and a compiled checkout.
Run `node --test --test-concurrency=1 dist/test/cli/seed-cli.test.js dist/test/cli/journal-ownership-cli.test.js`.
On macOS, run `node --test dist/test/mounted/ensure-materialized.test.js`. The probe
must refuse a missing second path even when the first path is present.
Run `node --test dist/test/seed/seed-operation-journal.test.js` for the journal boundary.
Run `node --test --test-name-pattern 'journals a publication conflict' dist/test/mounted/seed-mounted-module.test.js`
for mounted replay. It removes the outcome after a durable failure, checks that preview
and an unapproved resume preserve the failure, completes with explicit resume, then compares
the repeated journal bytes. The journal test rejects truncated and mismatched receipts.
Run `node --test --test-name-pattern 'out of the mirror|orphaned private|writable state root' dist/test/mounted/seed-mounted-module.test.js`.
Check unchanged replay after the mirror replaces empty files, orphan, permission and
changed parent refusal, and recovery of a previously claimed mounted stage.
Run `node --test --test-name-pattern 'refuses a nested link' dist/test/mounted/seed-mounted-research-project.test.js`.
A link under the staged Research workspace must leave the destination absent.

Run `node --test scripts/seed-tlc-toolchain.test.mjs` from a clean committed
checkout with a Java 21 JDK to check the pinned offline artifact and its
isolated classpath. The CLI launch checks use a recording executable;
the classpath isolation check invokes Java.

Run `bin/academic-os repo-models --subsystem seed-ownership --output "$new_output"`.
Compare [the chart](chart.mmd) with `SeedPublicationBoundary.tla`, `chart.cfg`
and `seed-chart-view.mjs`. Require `chart-skip-claim.cfg` to break
`ClaimBeforeStageEffect`. The bounded model follows one stage and records
whether ownership and readback succeeded. The compiled process tests cover
same-host exclusion and recovery. The journal decoder and failure/outcome interruption
are exercised by the compiled tests. Concurrent external edits and provider
durability remain outside the model.
