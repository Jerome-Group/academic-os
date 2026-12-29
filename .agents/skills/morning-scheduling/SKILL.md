---
name: morning-scheduling
description: Verify the daily record index, retry, and date-dependent work.
---

# Morning checks

Run `node --test dist/test/routine/run-morning-routine.test.js` after a build.
On the second run, an unchanged register can produce new due work without
a content read. Require a visible gap for a bad file and a retry after repair.
The fixtures cover an empty Module cohort with active Research, a competing
writer, transaction rollback and deletion of the derived database. Check that a
stale provider receipt or broken study record leaves due Tasks visible.
Use separate Operations and Morning settings for the same pull. Changing
unrelated client settings must retain freshness. Switching the reader or
project root must invalidate the previous binding, including on cache hits.

Run `bin/academic-os repo-models --subsystem morning-scheduling --output "$new_output"`.
Compare [the chart](chart.mmd) to `MorningScheduling.tla` using `view.mjs` and
`normal.cfg`. The `skip-clock.cfg` control must violate `DueWorkSurvivesReuse`.

Run `mask-failure.cfg`. A missing register during an access wait must violate
`WaitingNeedsAccessEvidence`. Replay `dist/test/imports/paired.test.js` and
`dist/test/routine/morning-routine-launchd-runner.test.js`. Empty access alone
may wait. A second gap must surface, and a child exiting 2 without a report
must fail even after a wait. Check only one alert on repeated failure.

The model follows one open item across repeated runs with or without a cached
observation. It abstracts time to whether that item is due. It does not model
filesystem durability, provider delivery, or the contents of a project.
