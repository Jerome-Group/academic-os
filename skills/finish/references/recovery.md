# Recover an interrupted Finish

Use the current report or [inspect](operations.md#inspect) pending receipts across all sessions for the target, paging only as needed. Match the activity, original intent digest, record allocation and Task effect. Keep the receipt privately and continue independent work. A matching durable receipt is the checkpoint. Create a workspace checkpoint only if the original intent and pending effects lack a durable checkpoint.

When the required directory is missing or unsafe, park publication and leave the paths and nearby copies untouched. Wait for the Owner or authorized storage recovery to restore the original directory. Inspect the original coordinates and restored record history, then resume the unchanged receipt.

```json
{"action":"resume","target":{"researchProject":"example-project"},"sessionId":"example-session","activityId":"example-learning"}
```

Resume the original coordinates after fixing the identified prerequisite. Use the original effective work date after midnight. An unknown create keeps its occurrence reservation. Reconcile it against the exact operation, Task List, and provider before another create. Use the [Task reconciliation procedure](native-task-clock.md) for exact Owner-confirmed adoption or `pendingTaskOperations` with no Finish receipt. Use an explicit correction with `supersedes` set to the prior intent digest when actual evidence or a published claim genuinely changes. Preserve the superseded record and known Task ID.

A prepared record can be corrected with its exact `supersedes` digest and the same record scope and Task effect while its publication remains unallocated and the revision has reached no Task work. If allocation already exists, restore prerequisites and replay the same intent. An allocated Final Review or Attempt keeps its original Task link decision and effort evidence. Reconcile live Task status separately. If the private Finish ledger is incompatible, preserve it and resolve `finish-journal-unavailable` before retrying.

A failed Task preflight with `stale-snapshot` preserves the original exact
plan. To use the freshly inspected preimage, explicitly supersede that
receipt's digest with the same exact Task effect. Finish retires the old plan
only when the operation journal proves a send was impossible. Unknown sends
keep their original reserved identity until exact reconciliation.
