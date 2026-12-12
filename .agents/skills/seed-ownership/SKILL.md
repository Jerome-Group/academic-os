---
name: seed-ownership
description: Check seed, repair journal, and curation register ownership after changes to their mutation callbacks, identity keys, persistence, cleanup, or interruption recovery.
---

# Check seed ownership

A retry must preserve unrelated academic files and previously confirmed register
appends. Exercise both Module and Research seeds with synthetic folders only.

## Run

Use a clean committed checkout, Node 24 or newer and a Java 21 JDK. Set `JAVA`
to the executable. The runner verifies its [offline TLC bytes](vendor/README.md).
Use the [private fixture setup](../verify/SKILL.md).

```sh
npm run seed-ownership:check
node --test dist/test/cli/seed-cli.test.js
```

Read the printed `results.json` and failed child logs. Require `passed` with the
guarded filesystem, competing owner, repair and curation schedules. Inspect the
preserved foreign bytes, losing writer refusals, provider call counts, register and
journal readbacks and child exits. Check fresh JSON selection and historical YAML
resume through the seed CLI. Model-only results leave runtime evidence outstanding.

## Read the claim

[Source and bounds](coverage.md) · [Curation](curation-coverage.md) ·
[Repair authority](repair-authority/coverage.md) · [Source hashes](coverage.json)

Compare [seed publication](chart.mmd) with `SeedPublicationBoundary.tla`, `chart.cfg`
and `seed-chart-view.mjs` using Pstack statechart. The claim bypass must violate
`ClaimBeforeStageEffect`. Inspect the syscall-swap and uncontrolled-writer traces
as limits on the safety claim. Kernel exclusion and process-death release require
the real process fixtures.

## Maintain

Compare changed callbacks, keys, roots and persistence steps against the guarded
bytes. Keep separate filesystem awaits visible. Replay refusal, retry and readback
before advancing `guardedRun`. Source hashes survive squashing. Match the current
product independently of historical proof.

`--product-root` selects a separate committed product checkout. Use
`--evidence-parent` for a private directory beneath the temporary root. For changed
sources use `npm run seed-ownership:check -- --candidate-revision <full-product-HEAD>`.
After a pass, record the captured hashes and revision, commit the binding, and run
the ordinary command. Check [parent ownership](repair-authority/coverage.md#parent-ownership-applicability)
when repair callers change.

For sandbox changes, build first. Run `node .agents/skills/seed-ownership/java-temp-probe.mjs`
and `node --test .agents/skills/seed-ownership/tlc-toolchain.test.mjs`. Keep the
owned extraction root private. Require outside writes, listening and outbound
connections to fail. The optional `TLC_OLD_JAR` exercises old-tool refusal.
