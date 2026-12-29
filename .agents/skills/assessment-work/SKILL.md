---
name: assessment-work
description: Verify a Module coursework handoff through the CLI, copied assessment skill and bounded save and retry model.
---

# Verify coursework

Use the [teaching journey](../verify/features/teaching.md#coursework).
From a clean build under review, use Java 21, the pinned TLC jar and a
new private proof directory. Check the [bindings](coverage.json).

```sh
node --test dist/test/skills/assessment.test.js
bin/academic-os repo-models --subsystem assessment-work --output "$aos_proof/assessment-model"
```

The [model](Assessment.tla) bounds one case to two revisions, a competing
save, edits and interrupted publication. Require the normal run to pass. Check TLC exit 12 for
`skip-proof.cfg` violating `ReviewedBeforeSave` and `repeat.cfg` violating
`OneRevisionPerChange`. Require `partial.cfg` to violate `CompleteCheckpoint`. Compare the [chart](chart.mmd) with the observed
inspect, stale refusal, review, save, reopen and unchanged retry. The [view](view.mjs)
groups multiple edits in the same conflict state. It makes no claim about
sync order across machines, the quality of an answer or a live assessment.

In a disposable compiled copy, skip the reviewed digest comparison. Require
the chat-only retry assertion to fail on the mismatched plan. Restore it,
rerun, and verify the copied skill against the compiled command. Keep
reviewer judgments of fresh, isolated chats separate.
