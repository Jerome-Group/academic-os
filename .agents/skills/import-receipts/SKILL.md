---
name: import-receipts
description: Verify local NTULearn receipt admission for manual and scheduled import.
---

# Import receipts

Follow [verify](../verify/SKILL.md). Run in owned scratch with private fixture
permissions.

```sh
node --test dist/test/imports/schedule.test.js dist/test/cli/imports-file-cli.test.js dist/test/cli/offering-readiness-cli.test.js
bin/academic-os repo-models --subsystem import-receipts --output "$new_output"
```

Check grace, missed coverage, catch-up, a future schedule, a changed course
inventory and a publication change during reads. Check that disconnected
morning leaves staged work untouched, manual filing can use verified saved
material, and a passed partial receipt releases only its verified subset to
manual filing. Check that refusal stays visible and incomplete evidence does
not become current. Replace the schedule after observation but before
the first native filing checkpoint. The scheduled attempt must leave
the Source Map, register and copy untouched. Manual filing can retry. Readiness observes receipts only for selected Module
targets. With a nonempty selection, schedule comparison still uses the whole
course inventory.

Compare [the chart](chart.mmd) with `ImportReceiptFreshness.tla` using Pstack
statechart, `normal.cfg` and `view.mjs`. The model covers admission of one bound
site's receipt editions. Timely groups complete, catch-up and partial schedules
that cover a completed site. Held groups the other unavailable coverage
states outside pending and missed. The view omits terminal stutters.

`ignore-freshness.cfg` must violate `CurrentRequiresVerifiedScheduledCompletion`.
In an isolated compiled copy, add `due === "missed"` to the timely condition in
`inspectSite`. The scheduled-start test must reject the false current result.
Restore the compiled copy and rerun.

`observeImports` selects the mode, checks schedule identity and confirms
publication stability. `inspectSite` checks binding, receipt, manifest and
bytes before admission. `fileImports` consumes released editions. The model
groups failed receipt checks as invalid and does not model other sites,
gallery routes, publication races across routes, filing checkpoints or writes, or live
upstream acquisition.
