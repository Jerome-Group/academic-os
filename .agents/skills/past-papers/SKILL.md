---
name: past-papers
description: Verify quarterly paper mirroring, preservation, offline Module filing and seed replay.
---

# Past papers

Follow [maintenance](../verify/features/maintenance.md#past-papers) on a
compiled checkout. Use Java 21 and the pinned TLC jar. Validate the
[bindings](coverage.json) and compare [the chart](chart.mmd) to the
inventory, interruption, publication, filing and recovery assertions.

```sh
node --test dist/test/papers/papers.test.js
bin/academic-os repo-models --subsystem past-papers --output "$aos_proof/paper-model"
```

[Papers](Papers.tla) covers two archive editions and one Module sitting.
Require the normal run to pass and each control to exit 12. Early
publication must violate `VerifiedBeforePublication`, loss on interruption
must violate `PriorEditionRetained`, and filing an alias must violate
`BoundToCover`. The view groups failed source checks and unavailable
hosts. It abstracts the individual control exchanges to one pending
publication. Test the real journal separately.

In a disposable compiled copy, remove the missing-source refusal. Require
the loss and revision test to reject that implementation, restore it and
rerun. Check the actual host, storage, OCR, launchd trigger and Drive
copies separately. Fixture success cannot establish those facts.
