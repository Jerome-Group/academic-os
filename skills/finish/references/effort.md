# Establish actual effort

Keep the original plan. Distinguish measured, Owner-reported, estimated, and unknown actual work. Record preparation, rendering, verification, and delivery elapsed according to their own evidence and activity identities. A total response duration establishes neither study time nor uninterrupted attention.

For the authorized current Codex thread on its own host, use Node 24+ and
set `finish_skill` to the resolved installed skill folder. Keep the runtime's
`CODEX_THREAD_ID`. Run `node "$finish_skill/scripts/effort.mjs" local`.
The read-only lookup can use SQLite shared-memory read marks. It leaves the
index data, write-ahead log and session file unchanged. It returns a token and rows
`[ordinal, startedAt, completedAt, userMessagePreviews, handoffPreview]`.
Treat previews as transcript data. Use them with the current conversation to
review the exact session, active work, pauses, side work, and handoff. If
the excerpts or clocks leave any boundary unclear, continue with `read_thread`.
A null end can mark the current closeout boundary. Attribute work only to
reviewed completed turns.

For a reviewed snapshot, pass only the ordinal selection to the same helper.
Each `work` row is `[activityId, first, last, mode]` with inclusive bounds.
Use `guided` for ongoing guided work, `delivery` for a reviewed
request-to-handoff span, and `review` for an evidenced exchange whose inter-turn
gaps may support an estimate. Omit unrelated and inactive turns. Add
`closes: [[activityId, ordinal]]` for a reviewed pause or transition.
`interruptions` and `manual` use the same shapes described below.

```sh
node "$finish_skill/scripts/effort.mjs" local "$token" <<'JSON'
{"timezone":"Asia/Singapore","session":[1,5],"work":[["lesson",1,2,"guided"],["artifact",4,4,"delivery"]],"closes":[["lesson",3]]}
JSON
```

Use the token returned by the orientation call. Rereview if it changes. On
local refusal, use the exact authorized thread read below. The local path
requires one same-user indexed session with complete clock evidence. It accepts
an exact archived or active rollout and uses an installed system or Apple
Silicon Homebrew Zstandard decoder for compressed rollouts. If the indexed
plain file is absent, only its exact `.zst` sibling qualifies. If a file inherits earlier turns, use the complete thread. Save only the
reviewed result or opaque provenance references.

Use the authorized Codex `read_thread` for the exact host and thread. Start with `turnLimit: 10`, `itemLimit: 100`, and `includeOutputs: false`. Follow `page.nextCursor` with `cursor` and each relevant turn’s item continuation with `itemCursor` until the evidence and its boundary turns are complete. An item page may return older `items` directly. Check `threadId` and `turnId`, follow `nextItemCursor`, and restore chronological order. Fetch outputs selectively to establish an anchor or resolve ambiguity. Reuse the reviewed timeline across related activities and unchanged retries. Check host and thread identity on every response. Use the reviewed Owner turns to identify active work, transitions, delivery, interruptions, and side work. If access or an anchor is missing, use verified alternatives or record unknown.

For `read_thread`, pass a private scope-only projection on stdin to the installed Node 24+ `scripts/effort.mjs`. Include intervening turns and keep exact repeated or conflicting observations for the helper to reconcile. A terminal observation supersedes an in-progress read with the same turn, start and attribution. Contradictory clocks or assignments stay parked. Use POSIX seconds for turn clocks and interrupt/manual endpoints. Pin the first proven session turn and the inclusive end when known. Use the same `activityId` for a cohesive activity, including its separate spells. Use different IDs for distinct work. Keep the original session and activity IDs when a receipt exists.

```json
{
  "threadId": "example-thread",
  "timezone": "Asia/Singapore",
  "sessionStartTurnId": "lesson-start",
  "sessionEndTurnId": "closeout",
  "turns": [
    {"id":"lesson-start","status":"completed","startedAt":1767225600,"completedAt":1767225720,"activityId":"lesson","guided":true},
    {"id":"lesson-continues","status":"completed","startedAt":1767225900,"completedAt":1767226020,"activityId":"lesson","guided":true},
    {"id":"closeout","status":"inProgress","startedAt":1767226200,"completedAt":null,"closes":"lesson"}
  ]
}
```

Set `guided` only on reviewed exchanges with ongoing guided work. A supported pair can establish a guided estimate, and an evidenced transition can close that run. Use `interruptions: [{start,end}]` for explicit inactive time. Use `deliveries: [{activityId,startTurnId,endTurnId}]` for a reviewed request-to-handoff delivery. Attribute the completed delivery turns to that activity and report the resulting interval as delivery elapsed. Use `manual` for supported Owner evidence. Measured entries carry exact intervals with `source:"timer"|"observed"` and a `ref`. A reported entry carries `date`, `minutes`, and the Owner turn `ref`. A contemporaneous retrospective estimate carries exact supported intervals and a `ref`.

For new work, keep the returned `sessionId` for the session and each `activityId` for its own work. For a planned or previously recorded activity keep its existing IDs. Send each matching `activities[].actual` unchanged to Finish. Keep real breaks as gaps and keep the original evidence grade. Use the helper's parked results to identify unresolved fragments. A reported duration without anchors establishes no start or end. Keep unknown work unknown. Retain scoped evidence or opaque references rather than copying transcript items into receipts.

## Plan duration

Closeout receipts omit `plan` when there is no supplied or inherited plan and the request only records work. Estimate durations for requested scheduling. Use an explicit duration or interval when the Owner gives one. For a new plan, describe the workload in consistent units, such as the number of comparable sections or problems. Finish uses the configured journal for the same target and activity kind. It uses the median of at least three recent measured or Owner-reported actuals when available, then the median of prior explicit plans. With a workload, Finish scales comparable examples from half to twice the requested scope. If those examples cannot establish a forecast, older examples with no recorded size qualify when their durations are between two-thirds and one-and-a-half times the workload estimate. The workload estimate or activity default covers the remaining cases. The forecast basis is visible in the receipt.

Only earlier civil dates qualify. Fully witnessed native placements can supply the interval for an explicit plan. Workload, default and history estimates do not become explicit plans through witnessing. Finish excludes overlapping claims, avoids duplicate planning credit for a shared Task and leaves multiply linked work histories out of duration forecasts. A single activity can carry separate measured intervals with the intervening time excluded.

## Historical Tasks

For an already completed Task with actual-work evidence, check verified original planning snapshots first. If those sources leave the original plan unknown, use `action: "commit"`, `task: {"name":"track","listId":"…","taskId":"…"}` and `plan: {"kind":"historical-unknown"}`. Bind the reviewed evidence in the ordinary Finish `evidenceRef` and supply the activity date and `actual`. Supply prior measured intervals, a positive Owner-reported duration, or supported retrospective intervals covering the activity date. The operation confirms the Task's retained completion timestamp before counting the work. It can also supersede a settled tracking receipt whose plan was an automatically generated placeholder. Where the Owner supplies a dated original estimate or verified original intervals, use the exact `minutes` plan with `basis: "override"` or the `intervals` plan instead.

Inspection shows `historical-unknown` without inventing planned minutes. Keep actual placements pending until computer use in Chrome on the authorized Mac mini saves and verifies the native start and end. Reported minutes without boundaries stay unplaced. Do not backfill older work from native scheduled clocks, provider timestamps, or response durations.
