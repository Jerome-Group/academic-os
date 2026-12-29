# Configured Finish

Use Academic OS `academic_finish` with `{request_json: JSON.stringify(request)}`. For the configured CLI, save each request and full result in private files.

```sh
academic-os finish --config "$config" --request "$request" --json > "$report"
```

Read MCP JSON text even on `isError` and CLI JSON even on exit 2. Check `outcome`, `failure`, `issue` and `observations`. Pending or conflict can still return an accomplished effect and a receipt. Keep the full report in private evidence. Read only the fields needed for the current decision.

- Use **inspect → commit → readback** for the ordinary closeout below.
- A matching pending receipt or uncertain prior send requires [recovery](recovery.md) before any dependent write.
- Schedule accepted next work using [planning and placement](planning.md).
- Any Task clock effect requires [native Task timing](native-task-clock.md), including completed Tasks. A pending clock does not prevent independent academic work.

## Inspect

When the live controls are already reviewed or startup is unavailable, inspect
with an exact configured `target` as in the [inspect examples](../SKILL.md#first-configured-call).
Use [readback](#verify) after a commit. Omit unknown IDs.

Batch the selected procedure, Definition, mapped sources and artifact checks. Match `definitionSha256` to the reviewed Definition. Check `latestRecord.path` and its bytes against `latestRecord.sha256`. Verify scope and sources for `prior-record-legacy`. Apply returned `fileMoves` once per original reference. Keep the old record intact and cite the current path in new work. Use matching mounted records and sources for independent academic work if the cursor cannot be verified.

Read `pending` and `recent` for this activity. Pending receipts span all sessions. Add `sessionId` only for a known session's recent results and scoped record cursor, including mounted corrections. Without a work cursor, the latest record spans the target. The record cursor is independent of receipt pages. Same-day measured work follows its final spell. If timing cannot settle the order, Finish can follow a single verified chain of lecture or tutorial records for the same work. Review unresolved ties against the original sessions. Page relevant results using `recentOffset`, `pendingOffset` or `taskOffset` and returned counts. For a known Task ID leave `taskOffset` zero. Task count and freshness describe the whole register. An empty filtered result establishes absence only when `tasks.freshness` is `fresh` and the offset is zero.

## Commit

Follow [reviewed input and commit](routine.md#commit). Use the other shapes
below when the reviewed work requires specialized fields.

## Verify

Follow [publication and Task readback](routine.md#verify).

For a legacy receipt without `selection`, verify its record bytes and inspect
the original cursor, session and exact Task against the reviewed Definition.
If a recent page is missing the receipt, use the offsets from the same session.
Match the full published identity and digest. Report an unverified result
when still absent. Never resend a commit to populate an inspect page.

If the Definition differs locally or readback reports `definition-changed`,
first verify the exact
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
For new names use the owning Module. Keep one printed year, or take the
first year of the source's academic year for S1 and the second for S2.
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
