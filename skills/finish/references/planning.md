# Plan and place next work

Use the configured [Finish operations](operations.md) for transport, the scoped inspection and stable activity coordinates. Follow the live procedure and Owner authorization before applying a plan.

Use the owner’s explicit duration or interval when given. If duration or Finish reservations need review, add `forecast` to the scoped inspect. Set the ordered offset horizon to cover every candidate window, up to 31 days. Include `estimate` when duration is missing. Set its `date` to the proposed Task day and supply the accepted activity `kind`, plus `workload` or `ownerMinutes` when specified.

```json
{"action":"inspect","target":{"semester":"Y2S1","module":"EXAMPLE"},"forecast":{"horizon":{"start":"2027-01-09T09:00+08:00","end":"2027-01-09T10:30+08:00"},"estimate":{"date":"2027-01-09","kind":"tutorial","workload":3}}}
```

With empty comparable history and no Finish reservations, the report contains this forecast.

```text
{"forecast":{"estimate":{"kind":"minutes","date":"2027-01-09","minutes":36,"basis":"workload"},"reservations":{"complete":true,"coverage":{"start":"2027-01-09T09:00+08:00","end":"2027-01-09T10:30+08:00"},"observedAt":"2027-01-08T22:00:00.000Z","busy":[]}}}
```

Use `estimate.minutes` for placement and carry `estimate.basis` onto the placed interval plan before submitting it. This keeps an inferred duration from becoming an explicit historical sample. Use the observed native duration for a date-only move. A forecast is read-only and does not book work. Use only the next accepted steps and retain reading or proof before dependent exercises. Keep deadlines in their owning Calendar procedure.

Before creating or changing upcoming Task time, run the installed offline helper with a private JSON input:

```sh
node "$finish_skill/scripts/place.mjs" < "$placement_input"
```

Set `now` to the current authorized instant and `timezone` to the native editor's named zone. In `availability`, supply complete `calendar`, `nativeTasks`, and `reservations` views of the candidate horizon with `observedAt`, `coverage: {start, end}`, and `busy: [{start, end}, ...]`. Use Calendar free/busy or event reads across all relevant active calendars and visible timed Tasks in the [selected Chrome editor](native-task-clock.md). Use `forecast.reservations` directly for Finish, including prepared holds and overlapping claims across targets. If its `complete` flag is false, request a narrower horizon. Include fixed, assigned, or hand-edited commitments. Check the coverage before marking a view complete. Capture each view in the five minutes ending at `now`.

For a move, identify the exact Task and observe its current start and end in the editor. In the native view, omit only that identified Task's current slot. If a Calendar event read also includes the same Task by identity, omit that copy. Use an identified Calendar event read when a free/busy aggregate could conceal another event on the same interval. For the previously witnessed Finish placement, set `forecast.replacing` to `{sessionId, activityId, digest, listId, taskId, before}` using the current fully witnessed plan receipt and the observed native interval before recording the new placement intent. This removes that slot's matching booked interval and witness before reservations are merged. Other Tasks, split continuation slots, Calendar events and prepared holds stay busy. Supply that tailored snapshot for one work item with its exact Task ID as `id`. Refresh an incomplete result and reconcile any changed or pending placement before moving it. Use the current plan receipt as `supersedes` when submitting new intervals for the same activity. Use the native preparation and approval guard for a manual edit.

Give each `work` item a stable `id`, its approved whole `minutes`, and explicit `windows: [{start, end}, ...]` in dependency order. Choose daily or overnight windows from the latest request, actual study constraints, and deadlines. List separate study windows for a multi-day search. Bound rehearsals to suitable dates near the presentation and date-specific work to that native day. Pass an owner-requested fixed interval as `exact: {start, end, timezone}` and pass `minimumMinutes` only for an explicitly authorized split. Use offset timestamps throughout, at native wall-clock minute precision for windows and exact intervals. For a planned `clock.slots` candidate, honor its `date`, use `minutes` or the current native duration when `preserveDuration` applies, and keep an exact candidate fixed. Actual time follows [native Task timing](native-task-clock.md) using evidence of the actual endpoints.

For example, if the reviewed work is a 35-minute tutorial after a prerequisite and the only authorized study window is 09:00–10:30 Singapore time, include this member in `work`:

```text
{"id":"example-tutorial","minutes":35,"windows":[{"start":"2027-01-09T09:00+08:00","end":"2027-01-09T10:30+08:00"}]}
```

Read the result before creating or rescheduling. Each proposed `plan` contains exact intervals for the Finish planning request. An unplaced item keeps its previous schedule and blocks its dependents. An earlier fully placed prerequisite remains a proposal. Report the shortfall or missing view and refresh before retrying. If a plan is already pending, reconcile the receipt and use its exact valid slot, or use the supported correction path before changing its bound plan. Keep the observed duration on a date-only move. When an authorized split finishes earlier than a contiguous slot, propose that split so the dependent work can start sooner. Recheck availability and the exact Task before applying each proposal, then prepare, edit and witness the clock through the [native Task timing procedure](native-task-clock.md). Apply split continuations separately and preserve their gaps.

```json
{
  "action": "plan",
  "target": {"semester":"Y2S1","module":"EXAMPLE"},
  "definitionSha256": "0000000000000000000000000000000000000000000000000000000000000000",
  "sessionId": "example-session",
  "activityId": "example-lecture",
  "date": "2027-01-08",
  "kind": "lecture",
  "title": "01 Sets",
  "evidenceRef": "example-module:example-session:example-lecture:plan-turn",
  "plan": {
    "kind": "intervals",
    "basis": "override",
    "intervals": [{"start":"2027-01-09T09:00+08:00","end":"2027-01-09T09:35+08:00","timezone":"Asia/Singapore"}]
  },
  "task": {"name":"create","listId":"example-list","sourceOccurrenceId":"example-sets-lecture","title":"01 Sets","doDate":"2027-01-09"}
}
```

The example assumes the helper proposed 09:00–09:35 and the Owner supplied 35 minutes. Replace all example identities with the current ones. For closeout, use the same target, session, and activity. Set `supersedes` to the settled plan receipt’s digest and omit `plan` to retain the original plan. Use the exact Task ID from the plan’s readback. Check Task, record, and clock outcomes separately.

## Close the same planned activity

A Module lecture planned above can be closed with a checked source, inspected Notes pair, and measured actual work. Substitute verified paths and digests and the exact settled digest.

```json
{
  "action": "commit",
  "target": {"semester":"Y2S1","module":"EXAMPLE"},
  "definitionSha256": "0000000000000000000000000000000000000000000000000000000000000000",
  "sessionId": "example-session",
  "activityId": "example-lecture",
  "date": "2027-01-09",
  "kind": "lecture",
  "title": "01 Sets",
  "supersedes": "1111111111111111111111111111111111111111111111111111111111111111",
  "evidenceRef": "example-module:example-session:example-lecture:finish-turn",
  "task": {"name":"complete","listId":"example-list","taskId":"example-task-id"},
  "actual": {
    "kind":"measured",
    "intervals":[{"start":"2027-01-09T09:05+08:00","end":"2027-01-09T09:30+08:00","timezone":"Asia/Singapore","evidence":{"source":"timer","ref":"example-measurement"}}]
  },
  "record": {
    "scope":{"area":"10 Lectures","units":["01 Sets"]},
    "status":"complete",
    "covered":"Worked through Definitions 1 and 2.",
    "next":"Work through Example 3.",
    "sources":[{"file":"10 Learning Materials/10 Lecture Materials/Example.pdf","locator":"Definitions 1 and 2","sha256":"2222222222222222222222222222222222222222222222222222222222222222"}],
    "artifacts":[
      {"path":"70 Learning/10 Lectures/01 Sets/Notes.tex","sha256":"3333333333333333333333333333333333333333333333333333333333333333","role":"notes"},
      {"path":"70 Learning/10 Lectures/01 Sets/Notes.pdf","sha256":"4444444444444444444444444444444444444444444444444444444444444444","role":"notes","inspected":true}
    ],
    "outstanding":[]
  }
}
```

Use the [native clock prepare and witness examples](native-task-clock.md#prepare-and-witness-example) after this commit.
