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
Use [readback](#verify) after a commit. Omit unknown IDs.

Batch the selected procedure, Definition, mapped sources and artifact checks. Match `definitionSha256` to the reviewed Definition. Check `latestRecord.path` and its bytes against `latestRecord.sha256`. Verify scope and sources for `prior-record-legacy`. Use matching mounted records and sources for independent academic work if the cursor cannot be verified.

Read `pending` and `recent` for this activity. Pending receipts span all sessions. Add `sessionId` only for a known session's recent results and scoped record cursor, including mounted corrections. Without a work cursor, the latest record spans the target. The record cursor is independent of receipt pages. Same-day measured work follows its final spell. Page relevant results using `recentOffset`, `pendingOffset` or `taskOffset` and returned counts. For a known Task ID leave `taskOffset` zero. Task count and freshness describe the whole register. An empty filtered result establishes absence only when `tasks.freshness` is `fresh` and the offset is zero.

## Commit

Use the successful startup report and one reviewed input below. Save the input
as private JSON in `input`. Replace all example values with checked facts.
The helper supplies the commit action, canonical target, Definition digest,
work cursor and verified citation hashes. Resolve any prior-record conflict
and inspect again before composing. Use fresh private files for every output.

Keep verified `sha256` values on citations, including the attempt receipt.
For remaining files, run this once with the exact relative paths at the
start of their review. Inspect those versions. If any file changes, review
the new version and update its evidence before retrying.

```sh
(umask 077; set -C
  node "$finish_skill/scripts/compose.mjs" --snapshot "$academic_root" \
    "$source" "$tex" "$pdf" > "$snapshot"
) || exit "$?"
```

Stop if the snapshot failed or the path was occupied. Use only this fresh
snapshot when composing. Omit its argument when every citation
has a checked digest. The helper rechecks the Definition, prior record and
cited files. It sends nothing.

```sh
(
  umask 077
  set -C
  node "$finish_skill/scripts/compose.mjs" "$academic_root" "$report" "$input" \
    ${snapshot:+"$snapshot"} > "$commit_request" ||
    exit "$?"
  finish_code=0
  {
    academic-os finish --config "$config" --request "$commit_request" --json >&3 || finish_code=$?
  } 3>"$commit_report" || exit "$?"
  jq -c '{outcome,failure,error,issue,observations,task,clock,
          receipt:(.receipt | {sessionId,activityId,digest,phase,record,taskLink})}' \
    "$commit_report" || exit "$?"
  exit "$finish_code"
)
```

For Operations, save the JSON text of the startup report, run just the composer
line, and send the emitted JSON text as `request_json`. Finish validates the
mounted inputs again. Retain the emitted request and reuse its exact IDs,
effective work date and intent on retry. Use the configuration and entry
point that returned startup.

The inputs below give the routine shape directly. Copy a matching reviewed
`actual` unchanged, preserving the evidence grade and separate spells. Include
file locators, exact relative paths, Research Source IDs where applicable, and
both members of an inspected TeX/PDF pair with `inspected: true` on its PDF.
Cite mapped Module material in `sources`. Put the learner's own study notes in
`artifacts` with role `notes`. A timer belongs in `actual`.
Artifact roles are `attempt`, `walkthrough`, `solutions`, `concepts`,
`feedback`, `notes`, `cheatsheet` and `other`. List omitted required outputs
and remaining work in `outstanding`. Preserve exact checked academic coverage.

### Module tutorial

```json
{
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
    "scope":{"units":["01 Sets"]},
    "status":"partial",
    "openTask":{"listId":"example-list","taskId":"example-task-id"},
    "covered":"Checked the first proof.",
    "next":"Attempt the second proof.",
    "sources":[{"file":"20 Tutorials/Example tutorial.pdf","locator":"Question 1"}],
    "artifacts":[
      {"path":"70 Learning/20 Tutorials/Example tutorial/Example tutorial_Attempt.pdf","role":"attempt"},
      {"path":"70 Learning/20 Tutorials/Example tutorial/Study notes.md","role":"notes"},
      {"path":"70 Learning/20 Tutorials/Example tutorial/Feedback.tex","role":"feedback"},
      {"path":"70 Learning/20 Tutorials/Example tutorial/Feedback.pdf","role":"feedback","inspected":true}
    ],
    "outstanding":["The second proof remains open."]
  }
}
```

### Research session

Use `research-exercises` for the `20 Exercises` cursor. Set the reviewed basis
to `source`, `owner-question`, or `supervisor-assignment`.

```json
{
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
    "scope": {"thread":"example-thread","basis":"source"},
    "status": "partial",
    "openTask": {"listId":"example-list","taskId":"example-task-id"},
    "covered": "Checked the first implication together.",
    "next": "Check the reverse implication.",
    "sources": [
      {"file":"10 Source Materials/20 Core Sources/example.pdf","locator":"Lemma 2, p. 4","sourceId":"example-source"}
    ],
    "artifacts": [
      {"path":"20 Supervisor Meetings/2027-01-08 Example/10 Learning/01 Examples/Walkthrough.tex","role":"walkthrough"},
      {"path":"20 Supervisor Meetings/2027-01-08 Example/10 Learning/01 Examples/Walkthrough.pdf","role":"walkthrough","inspected":true}
    ],
    "outstanding": ["The reverse implication remains open."]
  }
}
```

### Task effect

Choose the Task effect from the reviewed scope.

- **Partial or parked record.** Omit `task`. Use `record.openTask: {listId, taskId}` only for an exact open Task verified in the selected mounted register. Reuse the exact startup entry and list ID. If the ID was missing or off-page, inspect that ID with the same cursor before committing. A title alone does not establish the link. For `record-open-task-unverified`, reconcile the exact Task or correct the unallocated intent without the association.
- **Complete record.** For an evidenced full Task and authorized completion, set `task: {name: "complete", listId, taskId}`, `status: "complete"` and `outstanding: []`. Omit `record.openTask`. See the [settled plan example](planning.md#close-the-same-planned-activity).
- **Already completed Task or effort-only tracking.** Use `task: {name: "track", listId, taskId}` with `actual`. Preserve completion and follow [historical effort](effort.md#historical-tasks) for separately scoped past work.

## Verify

Use the original bound inspect request and its matching work cursor without
startup controls. If the Task ID was verified later, add it to a private
copy of the original request and use that copy as `request`. Keep a fresh
private `readback` file. The CLI example reopens the exact published record,
checks its digest and reinspects the activity in one call.

```sh
(
  umask 077
  set -C
  record_path=$(jq -er '.receipt.record.path' "$commit_report") || exit "$?"
  record_sha=$(jq -er '.receipt.record.sha256' "$commit_report") || exit "$?"
  observed=$(shasum -a 256 < "$academic_root/$record_path") || exit "$?"
  if [ "${observed%% *}" != "$record_sha" ]; then
    printf '%s\n' 'Published record digest changed. Reconcile the exact receipt and mounted bytes.' >&2
    exit 2
  fi
  finish_code=0
  {
    academic-os finish --config "$config" --request "$request" --json >&3 || finish_code=$?
  } 3>"$readback" || exit "$?"
  jq -c '
    def receipts: map({sessionId,activityId,digest,phase,record,taskLink});
    {outcome,failure,error,issue,observations,latestRecord,tasks,effort,pendingTaskOperations,
     recent:(.recent // [] | receipts),pending:(.pending // [] | receipts)}
  ' "$readback" || exit "$?"
  exit "$finish_code"
)
```

For Operations, verify the published bytes and submit the original bound
request without `workspace_context`. Inspect both outcomes, the exact receipt,
artifact bytes, exact Task status and freshness, and pending effects. Read the
full privately retained receipts when acting on them. Preserve manual edits
and require native editor readback for Task clock effects.

If a bound readback reports `definition-changed`, first verify the exact
publication's path and bytes against its receipt and independently account for
the expected Definition change. Then retry read-only with the canonical
`target` from the successful startup report and the same exact `recordCursor`
and verified Task ID. Stop on unexpected drift, ambiguous identity, or
superseded controls. For all other failed readbacks, reconcile the reported
failure before any retry. Follow [recovery](recovery.md) when publication is
pending or no verified record receipt exists.

## Other commit shapes

Without the helper, send the same input with `action: "commit"`, the canonical
`target`, `definitionSha256`, cursor fields in `record.scope`, and exact
`sha256` on each citation. Use [schema lookup](#schema-lookup) for fields
outside the routine shapes.

An assignment needs its exact `assignmentBrief` bound in sources. For a complete
tutorial or exercise set, cite the mapped questions and declared units'
supporting sources. For Final Review, use the canonical title, exact issued
questions file, inspected Solutions and Concepts pairs, and the paper-specific
Task binding from `tasks_final_study`. Set `record.studyEvidence: "reviewed"`
only for a finished review of the selected paper. For a finished practice
attempt, set `record.studyEvidence: "attempted"` and cite the exact issued
questions and original attempt artifact. Complete only the matched Attempt
Task in the configured list. A title shared by multiple papers needs exact
assessment provenance. Check the same Task and paper in Final Study after
closeout. Preparation and partial work use their own evidence values.
Keep artifacts in the named work folder,
removing the `_Questions` suffix from its filename stem when creating it. Use
`unaided` only for exact unaided evidence. Omit a retained plan and use its
settled digest as `supersedes` for that activity.

For exact Owner-reported minutes without supported endpoints, use the effort
helper's `{"kind":"reported","date":"2027-01-08","timezone":"Asia/Singapore","minutes":25,"ownerTurn":"owner:example-turn"}`
as `actual`. The minutes stay unplaced.

## Retire a final Task

Use this after the owner explicitly directs administrative retirement of an
exact outstanding practice or Final Review Task, or explicitly confirms the
retirement of an already-completed one. Keep the precise owner evidence
reference private and include only its opaque reference in the request.
Use the exact scoped commit shape with a fresh activity ID and one evidence
reference per Task. The compose helper accepts the same reviewed inputs,
including `record.studyEvidence` for study and `retirement` for retirement.
When composing, take the exact issued questions target and record area from
the startup cursor and put only `units: []` in the input's `record.scope`. Supply
the reviewed SHA-256 yourself for a legacy retirement predecessor.

- Use `record.scope.area: "40 Past Papers"`, the exact issued questions path as
  `target`, `units: []`, and an exact citation of that file with SHA-256.
- Use `kind: "past-assessment"` and `retirement.mode: "attempt"` for practice.
  Use `kind: "final-review"` and `retirement.mode: "review"` for Final Review.
- Provide `retirement.ownerRef` and `retirement.studyEvidence` of `unknown`,
  `preparation`, or `partial`. Use `record.status: "partial"` or `"parked"`,
  and give precise supported coverage and any still-open academic gaps.
- Set `retirement.action: "close-open"` and `task.name: "complete"` for an
  exact outstanding Task in the active Module. Set
  `retirement.action: "record-completed"` and `task.name: "track"` for an
  already-completed Task. Both require the exact `task.listId` and `task.taskId`.
- A historical correction can include `retirement.predecessor: {path, sha256}`
  for a same-paper, same-mode record. Existing Task and list IDs must agree.
  Ambiguous predecessors and typed completed study evidence require separate
  reconciliation. Finish appends a new numbered record and preserves old bytes.
- Omit plan, actual effort, clock corrections and duration. The retirement
  receipt describes the status and record. Existing clock evidence stays with
  its original receipt. Resume the same activity and verify its record digest
  and Task status or existing completion timestamp before reporting settlement.
- For a bad predecessor digest before allocation, correct it on the same activity
  with the exact prepared digest as `supersedes`. For a provably unsent stale
  plan, keep the request identical and set `supersedes` to that plan's receipt
  digest. Never revise settled retirement or change authority on retry.

`tasks_final_study` exposes matching records separately from Task registration.
A legacy `status: complete` supplies no academic credit on its own. The resolver
requires structured study evidence and preserves the observed Task mode.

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
