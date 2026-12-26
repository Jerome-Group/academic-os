---
name: research-seed-intake
description: Verify initial Research-project seed manifest intake after changes to policy selection, exact inputs or Research planning.
---

# Research-project seed intake

One admitted intake uses a closed manifest policy and source bytes matching the stated digest.
The loaded payload enters the ordinary Research seed plan as UTF-8 text or binary bytes.

## Run

Build through [verify](../verify/SKILL.md). Use owned external fixture trees.

```sh
node --test dist/test/seed/load-research-project-initial-files-manifest.test.js dist/test/seed/create-research-project-seed-plan.test.js dist/test/cli/research-project-cli.test.js
```

Require both supported policies to preserve exact bytes. Check that additive
UTF-8 files keep literal template syntax and unresolved fixed templates block seeding. Require duplicate manifest keys, changed
digest, missing content and incompatible policy to refuse. In an owned compiled copy, bypass the
source digest comparison. Require the existing digest-mismatch assertion to fail, then restore
and rerun.

Run pstack `/statechart` on [ResearchSeedIntake.tla](ResearchSeedIntake.tla) with `normal.cfg` and
`view.mjs`, then compare [chart.mmd](chart.mmd). `ignore-digest-mismatch.cfg` must violate
`AdmissionRequiresExactSource`.

## Source and bounds

`loadResearchProjectInitialFilesManifest` uses strict JSON, closed shapes, unique paths, ordinary
materialized sources and an exact byte digest. `createResearchProjectSeedPlan` interprets the
admitted policy and enforces the permitted destination rules.

The model abstracts one file, availability and hash equality. The compiled fixtures cover mixed
text/binary files, relative source resolution, versioned plan and final seeded byte readback.
Use [seed ownership](../seed-ownership/SKILL.md) for retained plan, mounted publication and
interrupted resume. Verify the real mounted materialization and account separately.

Refresh [coverage.json](coverage.json), model and chart after covered changes.
