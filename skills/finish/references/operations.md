# Finish operations

Use the configured Academic OS Operations tool `academic_finish` with `{request_json: JSON.stringify(request)}`. Discover one action’s schema from the same tool by sending `{action: "schema", for: "commit"}` as the request without a target. Select `inspect`, `plan`, `commit`, `resume`, or `clock`. On the Mini CLI use `academic-os finish --schema --action commit`. Save the same operation object to a private ordinary JSON file and run:

```sh
academic-os finish --config "$config" --request "$request" --json
```

Read the JSON inside MCP text content even on `isError`. Read CLI JSON even on exit 2. An invocation failure carries `failure`; a report may carry a receipt and an `issue` despite pending or conflict. Resolve prerequisites before replay.

## Inspect and resume

Use `{semester, module}` or `{researchProject}` as the entire `target`. Inspect once without a session filter when recovering effects across sessions. Pending receipts span the target's sessions. Page relevant results using the returned counts and `recentOffset`, `pendingOffset`, and `taskOffset`. Use `sessionId` to narrow recent results when known. The broad latest record follows the session date independently of receipt pages. Set `recordCursor: {area, target}` for the exact Module work name or paper questions path. For Research use `{area, meeting, unit}`. Add `sessionId` to limit that scoped cursor to the session and mounted corrections to its records. Same-day measured work follows its final spell. Check the selected record bytes against `latestRecord.sha256`. For `prior-record-legacy`, verify its scope and sources. If the cursor cannot be verified, use matching mounted records and sources for independent academic work. Reconcile the exact receipt before dependent effects. Only `tasks.freshness: "fresh"` establishes agreement with the published register.

Set `taskId` when you know the exact Task ID. The filter applies to
`tasks.entries` before `taskOffset`. Leave the offset at zero for one Task.
The Task count and freshness stay unfiltered. Treat empty entries as a fresh
absence only when the register is fresh and the offset is zero.

```json
{"action":"inspect","target":{"researchProject":"example-project"},"taskId":"known-task-id"}
```

```json
{"action":"resume","target":{"researchProject":"example-project"},"sessionId":"example-session","activityId":"example-exercise"}
```

Resume the original coordinates after fixing the identified prerequisite. Use the original effective work date after midnight. An unknown create keeps its occurrence reservation. Reconcile it against the exact operation, Task List, and provider before another create. Use an explicit correction with `supersedes` set to the prior intent digest when actual evidence or a published claim genuinely changes. Preserve the superseded record and known Task ID.

## Plan and commit

Use a stable pair of `sessionId` and `activityId` per activity. Bind each `evidenceRef` to the target, session, activity, and reviewed turn. A single wrap-up can cover several activities, each with a different qualified reference. A stable identifier or digest of that tuple works. Keep the original Owner turn separately in reported actuals. Reuse the same request on retry.

Use the owner’s explicit duration or interval when given. If duration or Finish reservations need review, add `forecast` to the scoped inspect. Set the ordered offset horizon to cover every candidate window, up to 31 days. Include `estimate` when duration is missing. Set its `date` to the proposed Task day and supply the accepted activity `kind`, plus `workload` or `ownerMinutes` when specified.

```text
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

Set `now` to the current authorized instant and `timezone` to the native editor's named zone. In `availability`, supply complete `calendar`, `nativeTasks`, and `reservations` views of the candidate horizon with `observedAt`, `coverage: {start, end}`, and `busy: [{start, end}, ...]`. Use Calendar free/busy or event reads across all relevant active calendars and visible timed Tasks from signed-in Chrome on the Mac mini. Use `forecast.reservations` directly for Finish, including prepared holds and overlapping claims across targets. If its `complete` flag is false, request a narrower horizon. Include fixed, assigned, or hand-edited commitments. Check the coverage before marking a view complete. Capture each view in the five minutes ending at `now`.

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

Use `action: "commit"` with `actual` and a `record`. The record contains `scope`, `status`, `covered`, `next`, `sources`, `artifacts`, and `outstanding`. Use `unaided` only for exact unaided evidence. Use the proper area and Module `units` or Research `meeting`, `thread`, `unit`, and `basis`.

Set Module `scope.target` to the exact work name from the active procedure, independently of the Task title. For an assignment, also supply `scope.assignmentBrief` and bind the issued brief in `sources`. For a final, use its exact issued questions path. Keep the paper’s artifacts together in its named work folder, using the question filename stem without `_Questions` if creating it.

For a complete tutorial or exercise set, cite the exact Source Map questions with a locator. Use the `questions` role in a typed block, or select the exact mapped legacy `_Questions` path. Cite relevant lectures, textbooks and background from the exercise set’s declared units.

Supply source paths, locators, digests, and Research Source IDs when applicable. Use exact relative artifact paths and digests. Mark the inspected PDF in each required TeX/PDF pair. Park missing pairs or evidence with a specific `outstanding` item. Read back the resulting record and digest. Reuse the service's numbered record instead of issuing another for the same scope. For Final Review use `kind: "final-review"`, the canonical title and issued questions file, the inspected Solutions and Concepts pairs, and the existing paper-specific Task binding from `tasks_final_study` inspection.

Use `task: {name: "complete", listId, taskId}` with a complete record covering the whole bound Task, supported by the Owner's direct request or standing closeout instruction and verified work. For an already completed exact Task or an effort-only observation, `task: {name: "track", listId, taskId}` with `actual` can preserve completion. Correct a confirmed historical activity only when its actual work is evidenced and specifically in scope. Past schedule fields carry no proof of actual work. Verify current provider status and the refreshed register even if a receipt shows prior settlement. Handle timing from the pending result using [native Task timing](native-task-clock.md).

For a record-only partial or parked closeout, use `record.openTask: {listId, taskId}` when the work evidence identifies one exact open Task. Use the selected target’s mounted register. A shared title cannot establish the association. Omit `task` for this request. The record carries the locally observed identity for continuation. Reinspect that exact ID before acting on it. A correction must agree with the prior Task binding and any recorded completion. Reconcile `record-open-task-unverified` or correct the unallocated request without the association when the match cannot be established.

Mounted records distinguish actual intervals, unplaced durations, and unresolved overlap. They carry the measurement or estimate basis. Keep raw timer references and provider notes private. Use current native clock readback for timing claims.

A Module lecture planned above can be closed with a checked source, inspected Notes pair, and measured actual work. Substitute verified paths and digests and the exact settled digest. For an activity's `kind`, use `lecture`, `tutorial`, `past-assessment`, `final-review`, `cheatsheet`, `assignment`, `research-learning`, `research-exercises`, `research-rehearsal`, `research-writing`, or `miscellaneous`.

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

A Research session commit with an Owner question and supported actual minutes can look like this.
Use the real Definition digest, verified coverage, and exact existing identifiers.

```json
{
  "action": "commit",
  "target": {"researchProject":"example-project"},
  "definitionSha256": "0000000000000000000000000000000000000000000000000000000000000000",
  "sessionId": "example-session",
  "activityId": "example-exercise",
  "date": "2027-01-08",
  "kind": "research-exercises",
  "title": "Example exercise discussion",
  "evidenceRef": "example-project:example-session:example-exercise:finish-turn",
  "actual": {"kind":"reported","date":"2027-01-08","timezone":"Asia/Singapore","minutes":25,"ownerTurn":"owner:example-turn"},
  "record": {
    "scope": {"area":"20 Exercises","meeting":"2027-01-08 Example","thread":"example-thread","unit":"01 Examples","basis":"owner-question"},
    "status": "partial",
    "openTask": {"listId":"example-list","taskId":"example-task-id"},
    "covered": "Checked the first implication together.",
    "next": "Check the reverse implication.",
    "sources": [],
    "artifacts": [],
    "outstanding": ["The reverse implication remains open."]
  }
}
```

This record leaves its Task open. The reported minutes stay unplaced until both actual
endpoints are supported.

A prepared record can be corrected with its exact `supersedes` digest and the same record scope and Task effect while its publication remains unallocated and the revision has reached no Task work. If allocation already exists, restore prerequisites and replay the same intent. An allocated Final Review keeps its original Task link decision and effort evidence. Reconcile live Task status separately. If the private Finish ledger is incompatible, preserve it and resolve `finish-journal-unavailable` before retrying.

A failed Task preflight with `stale-snapshot` preserves the original exact
plan. To use the freshly inspected preimage, explicitly supersede that
receipt's digest with the same exact Task effect. Finish retires the old plan
only when the operation journal proves a send was impossible. Unknown sends
keep their original reserved identity until exact reconciliation.
