# Place and verify Task time

Open the signed-in Google Calendar Task editor in Chrome through computer use. Use it for initial scheduling, rescheduling, duration changes and actual work, including completed Tasks.

Try the originating machine first. This is the computer where the Owner started the task, even when Operations runs elsewhere. If the editor works there, stay there. Use the Mac mini only if the originating computer or its signed-in editor is unavailable. If the task began on the Mini, it already is the first choice. If neither can open the intended account, leave timing pending and continue independent work.

Keep one writer. Before switching, stop any edits and carry forward the same journal, receipt, Task ID and slot. Recheck the account, list, native item, timezone and both endpoints. After an uncertain save, reread the same Task before another edit. If the intended interval is present, verify it without saving again. A conflict, ambiguous identity or manual change requires reconciliation. Never switch machines to bypass it. A public API date or note, local record or separate Calendar event cannot attest Task clocks.

1. Inspect the exact provider Task and list, the current Finish receipt, and the corresponding native item. Verify account, list, ID mapping, title, date, status, recurrence, and calendar timezone. Use the native details and editor; a date button alone does not reveal the end. Check for manual divergence. Preserve status, notes, and unrelated edits. Review the prepared or observed interval before replacing a prior interval. A later explicit Owner instruction can authorize replacing that exact observation. A prior
   witnessed plan can be replaced by its evidenced actual interval when the editor still matches
   the prior witness.
2. For the Finish `clock` action, use `stage: "prepare"` with the exact `target`, `sessionId`, `activityId`, receipt `digest`, `slot`, `taskId`, `source: "computer-use"`, `nonrecurring: true`, fresh `observedAt` and desired `interval`. A native interval contains `start`, `end` with offsets, and named `timezone`. Supply `before: null` for an all-day or unscheduled Task, or its observed current interval. For an approved replacement, use `replaceRef` and the conflict's exact `replacementObservation` token. Preserve observed duration for a date-only reschedule.
3. Match the prepare response to the current receipt digest, slot, Task ID, and intended interval before editing. Require the binding on that successful prepare response. A normal `native-clock-pending` issue after prepare means the witness remains due. A conflict or any other issue leaves the edit parked even if a historical binding appears in the response. Recheck the editor. If both boundaries already match, leave the Task unchanged and proceed to readback. Otherwise enter the agreed start and end. For actual work use the evidenced spell's dates and editable wall-clock minutes. Use separate dates for a supported cross-midnight span. After any edit save once. Reopen the same Task and verify both endpoints, the original completion status, and the exact identity. If the native day changed, including a first date, or the mirror is stale, refresh the exact register row with `tasks_read_register` or `research_tasks_read_register` and `task_id`. Confirm the returned Task ID, day and status. The register omits completion timestamps. Capture a fresh `stage: "witness"` using the same coordinates and verified interval with the prepare result's `clock.slots[].binding` for that slot and a new `observedAt`. For a completed original Task, compare `task.completedAt` across prepare and witness. For a completed continuation, compare the completion receipt with the provider readback. The binding also checks completion on replay. A prior witness is historical. Use fresh native and provider readbacks for a current claim.
4. Use the parent clock's exact `occurrenceId` as `source_occurrence_id` in `tasks_create` or `research_tasks_create` for the same list. Omit `do_date` and `timing_json`. Reuse the same create arguments after interruption. An unknown create outcome needs reconciliation before using a Task ID. If the parent is already completed, call `tasks_complete` or `research_tasks_complete` with the verified continuation Task ID and omit `timing_json`. This verifies status on the continuation. Prepare and witness its time through the parent slot using that Task ID. Preserve the original Task, the separate completion evidence, and the unscheduled gaps. The parent holds the actual effort.
5. If the clock reports `unsupported-native-interval`, retain every evidenced spell. A single closeout can prepare up to 128 native slots. If the editor cannot express the interval, the Task is recurring or assigned with restrictions, identity or write outcome is uncertain, or the machine/account is unavailable, retain the verified independent effects and the pending clock. Never reopen a completed Task just to enable editing. After an uncertain save, read the native item before editing again. On the next authorized session, retry on the same identity when the prerequisite is restored.

If the mirror records an unrelated manual note or deadline change after prepare,
reopen the exact Task. Repeat prepare with the freshly observed interval. If
an unwitnessed slot still shows its original or intended placement and its
identity and completion agree, use the renewed binding to witness. For a
previously witnessed slot, a changed provider version calls for a fresh native
readback. If the editor still matches both intended boundaries, renew the
binding and witness without editing. Any other placement requires fresh exact
Owner approval before replacement, including a return to all-day. A later
timing intent displaces the older plan while retaining its historical witness.
Before settling a split, verify the original Task and each slot's current
provider version and date. Register inserted
spells separately. When new actual evidence corrects a boundary of the same
split spell, supply its exact previous and corrected intervals in
`clockCorrections: [{before, after}]` on the superseding commit. Match each old
spell once. Unresolved changes preserve the original occurrences.

If the direct Tasks call was interrupted before a Finish receipt, inspect the
same target for `pendingTaskOperations` and resume using the listed session and
activity IDs. Follow `nextTaskOperationOffset` if needed. Resume uses the
stored original timing and reconciles the provider effect through exact
readback.

An uncertain create may be attached only after the Owner confirms the exact
provider Task ID and supplies an evidence reference. Use the original session
and activity IDs on `resume` with the nested object
`reconcileCreate: {digest, taskId, ownerRef}` inside the serialized `request_json`.
Use the receipt digest for a Finish create or the listed `planDigest` for a
pending direct operation.

For a direct Module or Research create without a handle, including a continuation,
repeat `tasks_create` or `research_tasks_create` with the original fields and
`source_occurrence_id`. For a caller-supplied immutable plan, repeat the original
plan with `tasks_apply_plan`. In both MCP calls, add the serialized argument
`{"reconcile_create_json":"{\"taskId\":\"example-task-id\",\"ownerRef\":\"example-owner-evidence\"}"}`
with the confirmed values. The CLI reads the inner JSON object from a file via
`tasks apply-plan --reconcile-create <path>`. Keep native timing
pending until you verify the exact editor after adoption.

A displaced prepare can still be an uncertain forecast hold. Reopen its exact
Task. If its interval differs from the held placement, use the old coordinates
and token in `stage: "release"`. Set `interval` to the held interval,
`observed` to the actual editor interval or null for all-day or unscheduled,
and provide a fresh `observedAt`. This records a readback without a browser
save. A later verified placement of that same Task also resolves the old hold.

When actual work needs fewer slots than the plan, check every
`clock.surplusContinuations` entry before matching the actual time. Recover a
missing Task ID through the original create. Confirm any prior cancellation
against the register and provider. Never cancel a Task merely to fit the new
schedule. For an authorized schedule clear, use the native editor, reopen the
Task and refresh the exact register row. Confirm the Task is unscheduled and
status and notes are preserved. Submit `stage: "release"` with the listed plan
digest, slot, Task ID, interval, binding if present, `observed: null` and fresh
`observedAt`. If the Owner retained a different placement, reread both endpoints
and supply that interval in `observed` and the exact approval in `retainRef`.
A restored occurrence can list both the original and replacement Task. For
each listed identity, reread the exact Task and submit a separate release
using that entry's binding if supplied. Release records readback only.
Use the normal lifecycle workflow for cancellation. If the exact Task cannot
be identified or safely read, preserve it and leave the actual timing pending.
For `native-clock-surplus-unavailable`, restore read access and inspect again
before acting. A reopened surplus appears in pending receipts even when its
parent activity is older than the recent page. Resume the actual receipt
after every listed identity has a verified disposition.

## Prepare and witness example

This updates the Module example's completed Task from its witnessed plan to its measured interval. Use the actual commit receipt digest and fresh native observations.

```json
{
  "action": "clock",
  "target": {
    "semester": "Y2S1",
    "module": "EXAMPLE"
  },
  "sessionId": "example-session",
  "activityId": "example-lecture",
  "digest": "5555555555555555555555555555555555555555555555555555555555555555",
  "slot": 0,
  "taskId": "example-task-id",
  "source": "computer-use",
  "nonrecurring": true,
  "interval": {
    "start": "2027-01-09T09:05+08:00",
    "end": "2027-01-09T09:30+08:00",
    "timezone": "Asia/Singapore"
  },
  "stage": "prepare",
  "before": {
    "start": "2027-01-09T09:00+08:00",
    "end": "2027-01-09T09:35+08:00",
    "timezone": "Asia/Singapore"
  },
  "observedAt": "2027-01-09T10:00:00+08:00"
}
```

After saving and reopening the Task, use the binding from that prepare response.

```json
{
  "action": "clock",
  "target": {
    "semester": "Y2S1",
    "module": "EXAMPLE"
  },
  "sessionId": "example-session",
  "activityId": "example-lecture",
  "digest": "5555555555555555555555555555555555555555555555555555555555555555",
  "slot": 0,
  "taskId": "example-task-id",
  "source": "computer-use",
  "nonrecurring": true,
  "interval": {
    "start": "2027-01-09T09:05+08:00",
    "end": "2027-01-09T09:30+08:00",
    "timezone": "Asia/Singapore"
  },
  "stage": "witness",
  "binding": "6666666666666666666666666666666666666666666666666666666666666666",
  "observedAt": "2027-01-09T10:01:00+08:00"
}
```
