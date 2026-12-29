# Configured routine closeout

Adapt the matching checked input below. Open [other commit shapes](operations.md#other-commit-shapes)
only for specialized fields. Resolve a matching pending receipt before a new
write using [recovery](recovery.md).

## Review

Use exact reviewed source and artifact versions. Keep their verified `sha256`
values, including the attempt receipt. For any remaining citations, capture
their exact paths relative to the academic root before review:

```sh
(umask 077; set -C
  node "$finish_skill/scripts/compose.mjs" --snapshot "$academic_root" \
    "${citation_paths[@]}" >"$snapshot"
)
```

Use the snapshot only if this command succeeds. If a file changes, review the
new bytes and update its evidence before retrying. Keep verified prior-record
evidence and resolve inspection conflicts with a fresh startup.

## Commit

Save the reviewed JSON as `input` in your private run directory. Keep the
stable session and activity IDs, the actual work date and the exact checked
coverage. Copy reviewed `actual` unchanged, preserving separate spells and
basis. Omit it if unsupported. Use source locators and exact relative paths.
For an inspected TeX/PDF pair include both files and mark the PDF
`inspected: true`. Include Research Source IDs where applicable. Cite mapped
Module material in `sources`. Use role `notes` for the learner's own notes.
Use `outstanding` for missing requirements or remaining work.
For a future sheet change, put **Cheatsheet candidate** in `record.covered`
with the selected gap, source and precise cue or example. Retain any verified
sheet location. Respect a named destination and avoid duplicate notes.
A candidate alone leaves the release, study status and Tasks unchanged.

On the configured host, use the same executable and configuration as startup.
Use fresh private output paths for `commit_request` and `commit_report`.
Omit the snapshot argument when every citation has a reviewed digest.

```sh
bash "$finish_skill/scripts/configured.sh" "$finish_cli" commit "$config" \
  "$academic_root" "$report" "$input" "$commit_request" "$commit_report" \
  ${snapshot:+"$snapshot"}
```

The composer supplies the action, canonical target, Definition digest and
exact cursor, and checks citation and prior-record bytes. For a same-day Module
lecture or tutorial, it retains the verified prior record digest. Keep the
original request for retries. For Operations, run
`node "$finish_skill/scripts/compose.mjs" "$academic_root" "$report" "$input" ${snapshot:+"$snapshot"}`
and send its emitted JSON as `request_json`. Retain the request and full
result in private files. Read the report on exit 2 or MCP `isError`.
Check `outcome`, `failure`, `issue` and `observations`. Pending or conflict
can still return an accomplished effect and a receipt. Retry the exact intent.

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

### Module lecture

Use the current [walkthrough](artifacts.md#module-lectures) for the exact unit,
including when study stopped partway through it.

```json
{
  "sessionId":"example-session",
  "activityId":"example-lecture",
  "date":"2027-01-08",
  "kind":"lecture",
  "title":"Sets and membership",
  "evidenceRef":"example-module:example-session:example-lecture:finish-turn",
  "record":{
    "scope":{"units":["01 Sets"]},
    "status":"partial",
    "covered":"Distinguished membership from inclusion using singleton sets.",
    "next":"Resume at slide 6 on unions.",
    "sources":[{"file":"10 Learning Materials/10 Lecture Materials/Sets.pdf","locator":"Slides 1–5"}],
    "artifacts":[
      {"path":"70 Learning/10 Lectures/01 Sets/Membership.tex","role":"walkthrough"},
      {"path":"70 Learning/10 Lectures/01 Sets/Membership.pdf","role":"walkthrough","inspected":true}
    ],
    "outstanding":["Unions and intersections remain open."]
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

Use the full commit report and a fresh private `readback` path.

```sh
bash "$finish_skill/scripts/configured.sh" "$finish_cli" verify "$config" \
  "$academic_root" "$commit_report" "$readback"
```

This checks the published bytes, generates `$readback.inspect.json` from the
receipt and requires a matching fresh publication. In Operations, use
`node "$finish_skill/scripts/compose.mjs" --verify-record "$academic_root" "$commit_report"`.
Send that output as `request_json` without startup controls. Match the target,
Definition digest, session, activity, receipt digest, selection and record.
A newer record may now be latest. For an older receipt or a missing match,
use [readback recovery](operations.md#verify).

Check both outcomes, artifact bytes, exact Task status, freshness and pending
effects. Use [receipt recovery](recovery.md) for pending publication. Preserve
manual edits and verify both endpoints for every Task clock effect in the
[native editor](native-task-clock.md).
