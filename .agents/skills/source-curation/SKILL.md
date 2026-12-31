---
name: source-curation
description: Check checkpointed Module filing, verified copy placement and recovery after interruption.
---

# Source curation

Use [verify](../verify/SKILL.md) for the build and private scratch. With umask
077, run the filing CLI fixtures from that build:

```sh
node --test --test-name-pattern='leaves staged and interrupted|resumes an interrupted register exchange|reports reviewed decisions|keeps disputed placements|fences a scheduled publication|Research receipts|keeps a filed lesson|healthy gallery week|files useful administrative attachments|records failed attempts' \
  dist/test/cli/imports-file-cli.test.js
```

Use Java 21, the pinned [TLC jar](../seed-ownership/vendor/tla2tools.jar), and
the host's external scratch. From this directory, set `jar` to the absolute
jar path and `out` to an empty private output directory. Run all seven configurations.

```sh
java "-Djava.io.tmpdir=$TMPDIR" -XX:-UsePerfData -cp "$jar" tlc2.TLC \
  -workers 1 -noGenerateSpecTE -metadir "$out/normal" -config normal.cfg EditionPlacement.tla
java "-Djava.io.tmpdir=$TMPDIR" -XX:-UsePerfData -cp "$jar" tlc2.TLC \
  -workers 1 -noGenerateSpecTE -metadir "$out/ignore-register" -config ignore-register.cfg EditionPlacement.tla
java "-Djava.io.tmpdir=$TMPDIR" -XX:-UsePerfData -cp "$jar" tlc2.TLC \
  -workers 1 -noGenerateSpecTE -metadir "$out/skip-assets" -config skip-assets.cfg EditionPlacement.tla
java "-Djava.io.tmpdir=$TMPDIR" -XX:-UsePerfData -cp "$jar" tlc2.TLC \
  -workers 1 -noGenerateSpecTE -metadir "$out/drop-local" -config drop-local.cfg EditionPlacement.tla
java "-Djava.io.tmpdir=$TMPDIR" -XX:-UsePerfData -cp "$jar" tlc2.TLC \
  -workers 1 -noGenerateSpecTE -metadir "$out/lose-charge" -config lose-charge.cfg EditionPlacement.tla
java "-Djava.io.tmpdir=$TMPDIR" -XX:-UsePerfData -cp "$jar" tlc2.TLC \
  -workers 1 -noGenerateSpecTE -metadir "$out/ignore-profile-edit" -config ignore-profile-edit.cfg EditionPlacement.tla
java "-Djava.io.tmpdir=$TMPDIR" -XX:-UsePerfData -cp "$jar" tlc2.TLC \
  -workers 1 -noGenerateSpecTE -metadir "$out/early-release" -config early-release.cfg EditionPlacement.tla
```

`normal.cfg` must pass. `ignore-register.cfg` must report
`OneDecisionPerEdition`: bypassing the register lookup and duplicate
validation lets a retry publish a second decision. In a disposable compiled
copy, force the append branch in `curation/apply.js` to run even for
prior decisions. The interrupted exchange fixture must fail on a duplicate
edition. Restore the file and require the fixture to pass again.

`skip-assets.cfg` must violate `LessonHasAttachments`. The weekly branch
checks one supplied lesson with its text and images as one dependency.
A conflict holds publication. Rechecking can restore missing attachments.
Run `node --test dist/test/curation/gallery.test.js`, then the
[paired CLI replay](../../../docs/import-status-contract.md#paired-exercise)
with the producer’s lesson fixture and the verifier’s `--lesson` mode.
Require refusal of that mode when all recording lists are empty. Confirm that
a linked week cannot suppress a healthy sibling. Compare the received body, moving link, asset bytes
and edited copy. The model abstracts image count, link paths and pending
file exchange. It makes no claim about upstream transcription quality.

`drop-local.cfg` must violate `SavedLessonReachable`. One saved lesson
has a safe local file and a prior site-owned index. Omit its recording,
repeat and restore it. The model checks the choice of links at publication.
The CLI checks path safety, the previous page format, preview, gap reporting,
edited content and restored bytes. A new recording ID with identical
content must retain the original links. A different transcript or edited
attachment must leave the copy intact and report a gap. Remove the retention step in a disposable
build and require the saved lesson test to fail before restoring it.

Generate the [chart](chart.mmd) with Pstack statechart, using `EditionPlacement.tla`,
`normal.cfg` and `view.mjs`. Give the runner the same pinned jar and Java
configured for external scratch. Compare the generated chart with the checked-in
chart. The view keeps retry arrows from a staged register, a conflict, and
recorded success. Other retries and terminal stuttering stay in the model.

`reconcile` resumes the saved plan before reading prior decisions. New filing
saves its checkpoint before changing the Module. `publish` checks the target
and control bytes, verifies or installs the copy, confirms the binding, and
exchanges and reads back the map before the register. `replaceText` resumes
from a prepared or captured exchange. Filing removes the checkpoint only after
both readbacks. The CLI stops before the register exchange, sees the new map
and copy, preserves the intervening map edit, then resumes after the fixture
restores the map. The recovery fixture removes the derived index, map links
and copy to check replay. The Research fixtures check original and equivalent
citations and recovery of queued programme editions.
The reviewed-decision fixture fails register publication after the copy and
map move, confirms
`interrupted`, and previews repairs to a missing copy or link. The disputed-scope
fixture checks unknown units and omitted shared exercise-set units before the
Course materials bootstrap. Each dispute leaves the Source Map and register
bytes intact and the copy absent. A valid retry bootstraps the unit once. The schedule
fixture edits the receipt after the staged copy sync and before its native
move. It checks that the copy stays absent until the manual retry.

The model covers one writer, one verified placement, one destination, a new
map entry and two possible appends. It abstracts bytes and hashes as matching,
a conflicting destination as failed exclusive placement, and a stopped
process as losing only its execution position. It models a map edit while
stopped before register publication. It excludes failed I/O within an exchange,
edits racing with a running exchange, power loss, multiple writers and
editions, existing decision upgrades, reviewed-decision outcomes, unscoped
assessments, preview and Research.
The administrative attachment replay checks the reader packet, a declared
Resources category, the default folder and refusal of unsafe choices.
Run the archive and filing CLI cases for tool isolation, resumable Definition
updates, reviewed refiling and reconsideration. These tests cover concrete
steps outside the single-edition model. ConfirmTarget abstracts the binding
check and any validated category publication.
The model tracks one packet and counts calls as zero, one or many. A failed
call can retry immediately. Exact evidence reuses a saved answer. Run
`lose-charge.cfg` to verify that losing the attempt record on retry violates
`ReaderAttemptRecorded`. The CLI cases named `keeps streams separate` and
`records failed attempts` verify repeated calls, cache reuse, reporting across
Monday, and corrupt ledger detection.
The model omits token counts, packet content, other weeks and reader quality.

The Profile branch checks one refresh and one edit after planning.
`ignore-profile-edit.cfg` must violate `PreserveProfile`. Check actual
corrections, mixed evidence, folder creation and resume after an edit with
`node --test dist/test/cli/module-profile-cli.test.js` at the repository root.
The chart abstracts document parsing and sync latency.

The registration branch follows one edition through readback and one
optional note. `early-release.cfg` must violate `RegisteredBeforeReview`.
Run `node --test dist/test/cli/imports-register-cli.test.js` to check real
PDF metadata, duplicate detection, recovery and refusal of a stale return.
The model abstracts document contents and producer judgment.

Review the [bound sources](coverage.json) before refreshing them and use
`/maintain-formal-verification-skill` when behavior changes.
