# Configured Finish

Use Academic OS `academic_finish` with `{request_json: JSON.stringify(request)}`. On the Mini, save each request and full result in private files:

```sh
academic-os finish --config "$config" --request "$request" --json > "$report"
```

Read MCP JSON text even on `isError` and CLI JSON even on exit 2. Check `outcome`, `failure`, `issue` and `observations`. Pending or conflict can still return an accomplished effect and a receipt. Keep the full report in private evidence. Read only the fields needed for the current decision.

- Use **inspect → commit → readback** for the ordinary closeout below.
- A matching pending receipt or uncertain prior send requires [recovery](recovery.md) before any dependent write.
- Schedule accepted next work using [planning and placement](planning.md).
- Any Task clock effect requires [native Task timing](native-task-clock.md) on the authorized Mac mini, including completed Tasks. A pending clock does not prevent independent academic work.

## Inspect

When the live controls are already reviewed or startup is unavailable, inspect
with an exact configured `target` as in the [inspect examples](../SKILL.md#first-configured-call).
For readback, repeat the original inspect without requesting the startup controls. Omit unknown IDs.

Batch the selected procedure, Definition, mapped sources and artifact checks. Match `definitionSha256` to the reviewed Definition. Check `latestRecord.path` and its bytes against `latestRecord.sha256`. Verify scope and sources for `prior-record-legacy`. Use matching mounted records and sources for independent academic work if the cursor cannot be verified.

Read `pending` and `recent` for this activity. Pending receipts span all sessions. Add `sessionId` only for a known session's recent results and scoped record cursor, including mounted corrections. Without a work cursor, the latest record spans the target. The record cursor is independent of receipt pages. Same-day measured work follows its final spell. Page relevant results using `recentOffset`, `pendingOffset` or `taskOffset` and returned counts. For a known Task ID leave `taskOffset` zero. Task count and freshness describe the whole register. An empty filtered result establishes absence only when `tasks.freshness` is `fresh` and the offset is zero.

## Commit

Reuse reviewed sources, attempts, outputs and timeline while their bindings stay current. Submit one activity per commit. Reuse the same `sessionId`, `activityId`, effective work date and request on retry. Qualify `evidenceRef` with target, session, activity and the reviewed Owner turn. Retain the original Owner turn separately in reported effort. Copy the helper's matching `actual` unchanged, including separate spells and uncertainty. Omit `plan` when retaining a settled plan. Use the settled plan's digest as `supersedes` for that activity.

Use `record.scope.target` for the exact Module work name or issued final questions path. An assignment also needs `assignmentBrief` bound in sources. For a complete tutorial or exercise set, cite the exact mapped questions with a locator and use the declared units and their relevant supporting sources. For Final Review, use the canonical title, exact issued questions file, the inspected Solutions and Concepts pairs and the paper-specific Task binding from `tasks_final_study`. Keep paper artifacts in the named work folder using the question filename stem with the `_Questions` suffix removed when creating it. Use exact relative paths and digests, with Research Source IDs when applicable. Use `inspected: true` on reviewed PDFs in their TeX/PDF pairs. List missing outputs and unresolved work in `outstanding`. Use `unaided` only for exact unaided evidence.

Choose the Task effect from the reviewed scope:

- **Partial or parked record.** Omit `task`. Use `record.openTask: {listId, taskId}` only for an exact open Task verified in the selected mounted register. A title alone does not establish the link. For `record-open-task-unverified`, reconcile the exact Task or correct the unallocated intent without the association.
- **Complete record.** For an evidenced full Task and authorized completion, set `task: {name: "complete", listId, taskId}`, `status: "complete"` and `outstanding: []`. Omit `record.openTask`. See the [settled plan example](planning.md#close-the-same-planned-activity).
- **Already completed Task or effort-only tracking.** Use `task: {name: "track", listId, taskId}` with `actual`. Preserve completion and follow [historical effort](effort.md#historical-tasks) for separately scoped past work.

### Module tutorial

This partial tutorial has one open Task and two measured spells. Substitute
current reviewed identities, paths and digests.

```json
{
  "action":"commit",
  "target":{"semester":"Y2S1","module":"EXAMPLE"},
  "definitionSha256":"0000000000000000000000000000000000000000000000000000000000000000",
  "sessionId":"example-session",
  "activityId":"example-tutorial",
  "date":"2027-01-08",
  "kind":"tutorial",
  "title":"Example tutorial discussion",
  "evidenceRef":"example-module:example-session:example-tutorial:finish-turn",
  "actual":{"kind":"measured","intervals":[
    {"start":"2027-01-08T09:00+08:00","end":"2027-01-08T09:12+08:00","timezone":"Asia/Singapore","evidence":{"source":"timer","ref":"example-first-spell"}},
    {"start":"2027-01-08T10:00+08:00","end":"2027-01-08T10:18+08:00","timezone":"Asia/Singapore","evidence":{"source":"timer","ref":"example-second-spell"}}
  ]},
  "record":{
    "scope":{"area":"20 Tutorials","target":"Example tutorial","units":["01 Sets"]},
    "status":"partial",
    "openTask":{"listId":"example-list","taskId":"example-task-id"},
    "covered":"Checked the first proof.",
    "next":"Attempt the second proof.",
    "sources":[{"file":"20 Tutorials/Example tutorial.pdf","locator":"Question 1","sha256":"2222222222222222222222222222222222222222222222222222222222222222"}],
    "artifacts":[
      {"path":"70 Learning/20 Tutorials/Example tutorial/Example tutorial_Attempt.pdf","sha256":"3333333333333333333333333333333333333333333333333333333333333333","role":"attempt"},
      {"path":"70 Learning/20 Tutorials/Example tutorial/Feedback.tex","sha256":"4444444444444444444444444444444444444444444444444444444444444444","role":"feedback"},
      {"path":"70 Learning/20 Tutorials/Example tutorial/Feedback.pdf","sha256":"5555555555555555555555555555555555555555555555555555555555555555","role":"feedback","inspected":true}
    ],
    "outstanding":["The second proof remains open."]
  }
}
```

### Research session

This partial learning record binds a mapped source and an inspected walkthrough.
Use the exact existing meeting, area, thread and unit. For exercises use
`research-exercises` with `20 Exercises`. Copy the matching effort helper output.

```json
{
  "action": "commit",
  "target": {"researchProject":"example-project"},
  "definitionSha256": "0000000000000000000000000000000000000000000000000000000000000000",
  "sessionId": "example-session",
  "activityId": "example-learning",
  "date": "2027-01-08",
  "kind": "research-learning",
  "title": "Example derivation",
  "evidenceRef": "example-project:example-session:example-learning:finish-turn",
  "actual": {"kind":"measured","intervals":[
    {"start":"2027-01-08T09:00+08:00","end":"2027-01-08T09:12+08:00","timezone":"Asia/Singapore","evidence":{"source":"timer","ref":"example-first-spell"}},
    {"start":"2027-01-08T10:00+08:00","end":"2027-01-08T10:18+08:00","timezone":"Asia/Singapore","evidence":{"source":"timer","ref":"example-second-spell"}}
  ]},
  "record": {
    "scope": {"area":"10 Learning","meeting":"2027-01-08 Example","thread":"example-thread","unit":"01 Examples","basis":"source"},
    "status": "partial",
    "openTask": {"listId":"example-list","taskId":"example-task-id"},
    "covered": "Checked the first implication together.",
    "next": "Check the reverse implication.",
    "sources": [
      {"file":"10 Source Materials/20 Core Sources/example.pdf","locator":"Lemma 2, p. 4","sha256":"2222222222222222222222222222222222222222222222222222222222222222","sourceId":"example-source"}
    ],
    "artifacts": [
      {"path":"20 Supervisor Meetings/2027-01-08 Example/10 Learning/01 Examples/Walkthrough.tex","sha256":"4444444444444444444444444444444444444444444444444444444444444444","role":"walkthrough"},
      {"path":"20 Supervisor Meetings/2027-01-08 Example/10 Learning/01 Examples/Walkthrough.pdf","sha256":"5555555555555555555555555555555555555555555555555555555555555555","role":"walkthrough","inspected":true}
    ],
    "outstanding": ["The reverse implication remains open."]
  }
}
```

For Owner-reported minutes with no supported endpoints, use the effort helper's
`{"kind":"reported","date":"2027-01-08","timezone":"Asia/Singapore","minutes":25,"ownerTurn":"owner:example-turn"}`
as `actual`. The minutes stay unplaced.

## Verify

Read the exact `receipt.record` paths and digests, then reopen the saved bytes. Reuse the returned numbered record. Reinspect the exact Task with the same work cursor and verify status from current provider and register readback when authorized. Keep evidence for each result and pending effect. Mounted records distinguish intervals, unplaced durations and unresolved overlap. Keep raw timer references and provider notes private.

For a CLI transcript, keep full private JSON and project a first read without printing unrelated register and effort histories:

```sh
jq -c '{outcome,failure,issue,observations,definitionSha256,latestRecord,page,
        tasks:(.tasks | {listId,freshness,issue,count,entries}),
        task,
        receipt:(.receipt | {sessionId,activityId,digest,phase,record,taskLink}),
        recent:[.recent[]? | {sessionId,activityId,digest,phase}],
        pending:[.pending[]? | {sessionId,activityId,digest,phase}]}' "$report"
```

Open the full pending receipt and native clock details when acting on them. A Task date or local effort record cannot establish the native clock.

## Plan and commit

Use [placement inputs](planning.md) for new plans or moves, including on the local route. Commit and verify as above.

## Schema lookup

Adapt the checked examples first. For a different shape, get the selected action once via `{action:"schema",for:"commit"}` (or `--schema --action commit` on CLI). Use `schema` in the MCP response. Resolve `#/definitions/…` in the returned draft-7 document. For example, display the exact `kind`, `actual` and `record` contracts in one CLI call:

```sh
academic-os finish --schema --action commit |
  jq -c '
    .definitions as $defs |
    def expand:
      if type == "object" and has("$ref") then
        $defs[.["$ref"] | split("/") | last] | expand
      elif type == "object" then map_values(expand)
      elif type == "array" then map(expand)
      else . end;
    .properties | {kind,actual,record} | expand
  '
```
