---
name: import-receipts
description: Verify local NTULearn receipt admission for manual and scheduled import.
---

# Import receipts

Follow [verify](../verify/SKILL.md). Run in owned scratch with private fixture
permissions.

```sh
node --test dist/test/imports/*.test.js dist/test/cli/imports-file-cli.test.js dist/test/cli/offering-readiness-cli.test.js
bin/academic-os repo-models --subsystem import-receipts --output "$new_output"
```

Check grace, missed coverage, catch-up, a future schedule, a changed course
inventory and a publication change during reads. Check that disconnected
morning leaves staged work untouched, manual filing can use verified saved
material, and a passed partial receipt releases only its verified subset to
manual filing. Check that refusal stays visible and incomplete evidence does
not become current. Change the schedule after the staged copy sync. The
scheduled attempt must leave the Source Map, register and final copy
untouched. Manual filing can resume the checkpoint. Readiness observes
receipts only for selected Module targets. With a nonempty selection,
schedule comparison still uses the whole course inventory.

Compare [the chart](chart.mmd) with `ImportReceiptFreshness.tla` using Pstack
statechart, `normal.cfg` and `view.mjs`. A scheduled complete receipt includes a verified zero-entry listing only
when the same attempt reports empty access. The paired test maps a conflicting
log to invalid evidence and an older partial receipt to held evidence.
The model covers admission of one bound
site's receipt editions. Timely groups committed on-time and catch-up schedules
that cover a completed site. Held groups the other unavailable coverage
states outside pending and missed. The view omits terminal stutters.

`attempts.ts` checks one daily log and an independent weekly run. Replay a
changed site snapshot and a zero-transfer daily run through the paired CLI.
The model admits one pinned lesson after complete or verified partial
daily evidence on an accessible site and one repeat. Check that the
ordinary partial material stays held.
`ignore-snapshot.cfg` must violate `WeeklyRequiresPinnedAttempt`.

`ignore-freshness.cfg` must violate `CurrentRequiresVerifiedScheduledCompletion`.
In an isolated compiled copy, add `due === "missed"` to the timely condition in
`inspectSite`. The scheduled-start test must reject the false current result.
Restore the compiled copy and rerun.

`observeImports` selects the mode, checks schedule identity and confirms
publication stability. `inspectSite` checks binding, receipt, manifest and
bytes before admission. `fileImports` consumes released editions. The model
groups failed receipt checks as invalid and does not model other sites,
video-only sites, publication races across routes, filing checkpoints or writes, or live
upstream acquisition.
