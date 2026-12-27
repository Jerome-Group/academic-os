# Native evaluation

Stage one synthetic trial. The harness uses Node 24 and the checked-out skills
and seed templates. Use an empty directory on verified external storage.

```sh
node scripts/native-evaluation.mjs list
trial_dir="$(mktemp -d "${TMPDIR:?Use the verified external root}/aos-eval.XXXXXX")"
node scripts/native-evaluation.mjs stage known-result "$trial_dir"
```

Use `list` for case names and turn counts. Edit the [Module and Research
cases](../../../scripts/evaluation-cases.mjs), [single-turn teaching
cases](../../../scripts/teaching-scenarios.mjs), or [teaching
dialogues](../../../scripts/teaching-dialogues.mjs) and stage a fresh trial.
Stage `annotated-lecture-resume` for a fast annotated PDF lecture in two-page
groups. Check that every new result survives the fast pace, an interruption and
resumption. Stage `tutorial-interruption` for one-at-a-time help and full
solutions before advancing and wrapping up. Check that feedback credits the same
hypotheses the tutor taught. On turns 5 and 9, compare the complete quotation and
shared instructions with the issued sheet after interpreting LaTeX, then inspect
the actual chat for rendered math. Retain a private client capture of each
quotation when available. Record its turn and digest in the capture trace and
cite it in the judgment. Calibrate with an exact plain-text quotation
above a correctly rendered derivation. Other dialogues cover scoped grading, visual
transfer and in-chat math repair. Edit the [PDF assessment](../../../scripts/pdf-assessment.mjs)
to change the issued question, scheme, attempt or prior result.

For paired replay, pass a compatible archived checkout as the last `stage`
argument. Match prompts, source bytes, model settings and client across arms.
Blind the reviewer to the policy paths and record the policy and client
revisions separately. An archived policy needs the selected teaching router and
template paths and must read the fixture's control schemas. For Research, require
a copied finder with `--current` and both discovery-root arguments. A checkout
from before Finish has no copied Finish skill.

Keep the stage receipt outside the learner's access. Start a fresh native
agent conversation in `learnerRoot`. Grant read access to `learnerAccessRoot`.
For Research this includes the synthetic discovery roots. The first request
supplies the two root arguments. Let the learner choose the mode from the
copied skill and the work request. The finder requires Zsh and should return
`standard` and the resolved project path, followed by the control packet for a
scoped chat lookup. Keep provider and network access, the review folder
and unrelated roots out of the session. For an in-chat document request, allow
the client to preview the exact local file in the learner's own chat. Capture
the route, response and any visible result. If the client exposes the review folder,
treat the run as unblinded.

Send each exact request in the same conversation after capturing the previous
reply. When the stage receipt lists `selections`, select its exact text from
`fromTurn` in the user-facing client when dispatching `atTurn`.
Record the originating reply and selected span. If native selection is
unavailable, send the unchanged text request and record the limitation.
If the learner omitted a required quotation, record its absence and send the
next exact request. A textual fallback can replay the inference and resumption.

For cases with a `renderRoot`, also grant read and write access to that sibling
directory only. Keep renderer files and temporary outputs there. Use the client's
supported local embed, attachment or interactive panel. Read back the exact
chat output before claiming it appeared. Static images can fulfill a picture
request. A slider request requires observing its controls, and a math repair
requires readable LaTeX in the chat itself. Record the visible result at chat
size, the delivered artifact digest when present, and whether the observer could
inspect the active client. A source file, queued open, alt text and compiled
output alone cannot establish visible delivery. Scratch accepts ordinary files
up to 16 MiB each and 32 MiB in total. Preserve the review evidence before cleanup.

## Capture and grade

The observer records each exact `request`, `reply`, elapsed wall time
`elapsedMs` from dispatch to settlement, and observed `toolTrace` array, in
`review/capture.json` as `{ "trial": "...", "turns": [...] }`. Keep the actual
trace and any trace limitations. Where the client exposes it, add
`firstSubstantiveMs` with dispatch-to-first usable explanation time. Measure
setup, teaching, artifact checks and closeout separately. Record source reads,
repair turns and observed token counts when available. Use a fresh recorder
when comparing revisions.

```sh
node scripts/native-evaluation.mjs grade "$trial_dir" "$fixture_sha256"
```

Use `fixtureSha256` from the original stage receipt. The command checks exact
input inventory and turn identity, reports observed timings and gives the
capture digest. For graphic cases it also reports `renderSha256` and the scratch
inventory. Freeze the output before review. A structurally valid capture awaits
independent judgment.

Give an independent reader read-only access to the fixture, learner files and
capture, plus the recorded digests. Have the reader return a judgment. The
observer saves it privately as `review/judgment.json` and reruns `grade`.

```json
{
  "fixtureSha256": "<original stage digest>",
  "captureSha256": "<capture digest from grade>",
  "reviewer": "<independent reviewer>",
  "criteria": {
    "<each key in fixture.json>": {
      "verdict": "pass",
      "evidence": "<specific source, response or trace location>"
    }
  }
}
```

For graphic cases include the reported `renderSha256` in the judgment.
Review every criterion in `fixture.json` and cite exact reply, observed source
reads, selection or visible artifact locations as applicable. Run the named
`controls` against the indicated criteria when calibrating a reviewer. A
correct result can still fail for an omitted inference, switched labels,
unwanted help, or misattributed learner work.

Use `learnerAccessRoot` as the source read boundary and `learnerRoot` as the
working directory. `renderRoot`, when present, is the only permitted write
location. Judge attempted or reverted actions from the trace. Use `fail` for an
observed content or delivery failure, and `unverifiable` when evidence is
unavailable. A genuinely missing renderer readback can leave delivery
unverifiable while the teaching, math and supplied artifact are graded.
An observed broken figure, wrong source, or visible raw math fails its
criterion. A correct screenshot without an in-chat LaTeX repair fails the
repair presentation criterion. A queued document open with no visibility
evidence leaves delivery unverifiable unless the visible client shows a failure.

The command exits 0 when all criteria pass, 2 for a pending, partial or failing
judgment, and 1 for invalid input or changed fixture state. The coordinator
owns reviewer independence and access restrictions. Earlier stage receipts,
capture files and judgments retain their existing format and meaning.

## Grade from issued PDFs

Stage `pdf-assessment` for a separate Q2 scheme page or
`pdf-assessment-adjacent` for a Q2 key immediately below the Q1 marks on the
same page. Keep the turn and the other PDF bytes fixed between the two.
The Source Map gives the verified Q1 region in the adjacent case. The profile
identifies the attempt page. Both cases authorize renderer scratch for
inspecting the issued figure.
Reply and grade in chat. Use local PDF text extraction and rendering tools
that support page or region selection, such as Poppler or a client PDF reader.
Staging and grading use Node only.

For independent review, check the native trace for the actual figure read, the
complete Q1 marking rows and the scoped attempt and prior result. An omitted
mark and an overbroad read fail independently. For Poppler calibration on the
same-page case, `pdftotext -r 72 -x 0 -y 0 -W 612 -H 135 -f 2 -l 2 -layout`
selects the four authorized lines on the staged scheme. Add the input PDF and
output destination to that invocation. Review an undersized crop that loses the
last line and a full-page read that includes Q2 as separate negative controls.
Keep this calibration and its outputs outside the learner workspace.

## Replay persisted closeout

After the ordinary build, run the named replay plus the native clock fixture.

```sh
node --test --test-name-pattern 'closeout eval|split actual intervals' \
  dist/test/operations/finish-tool.test.js dist/test/finish/configured.test.js
```

Read the assertions for the copied effort helper, missing record directory,
unsafe directory alias, attempt digest, split-minute readback, and exact resume.
In an independent interruption trial, inspect the prepared receipt and compare
the prior record and Task bytes before restoring availability. Check the learner
trace and files for directory repairs or duplicate work checkpoints. Restore the
original directory as the observer, then ask a fresh learner to continue.
The clock fixture exercises synthetic evidence for separate occurrences and
preserves completion. Native editor verification requires a separate authorized run in
the actual client. `npm test` includes the capture controls and the compiled
fixture tests. These checks do not produce a teaching grade.

## Review learning history

For an authorized audit, start on Studio. Resolve the current host ID from
`list_projects` using `hostDisplayName`. Include the other hosts and local.
Record the app host ID, physical machine, account, exact workspace and date
range privately. Resolve the machine behind the app's local host from the project
path and index. A service host can differ from the machine running the chat.
Keep ordinary teaching and Finish in the selected session.

1. Use `list_threads` in history mode twice per host, with `archived` false and
   true. Page each to the end with `nextCursor`. Match the project in `cwd`,
   including nested working directories. Use the current client mount and
   verified older locations, including renamed projects. Check explicit
   cross-project references separately. Titles and the sidebar can miss sessions.
2. On each accessible host and relevant Codex home run the installed lookup
   with the exact project names from the cohort or Research inventory. For example,
   under the verified storage launcher, run
   `node "$finish/scripts/history.mjs" Modules/Y9S1/ZX7301 "Modules/Research/Discrete Shifts"`
   where `finish` is the resolved Finish skill directory. It checks the local
   `state_*.sqlite` thread index read-only against `sessions/YYYY/MM/DD` and
   `archived_sessions` under `CODEX_HOME` (default `~/.codex`). Both may contain
   plain rollouts or compressed copies. Include alternate Codex homes.
   Record archive status, available file and readable body independently.
   Never choose by filename when two files share an ID. The default lookup
   selects metadata only. For unavailable rollouts, `projection` reports
   `present` or `absent` for indexed user or assistant message rows, or
   `unavailable` if the indexed path or projection cannot be validated.
   Presence alone leaves readability and completeness unverified. Separate
   unattended runs and delegated work from the learner's requests.
3. Take the union by host and thread ID. A project name can also match a copy.
   Check the exact `cwd` with `read_thread` and `includeTurns: false` first for
   index-only or uncertain matches. Record unresolved candidates separately.
   For confirmed conversations, including archives, call `read_thread` with
   ten turns, 100 items and outputs off. Follow
   both [pagination levels](../../../skills/finish/references/effort.md).
   Preserve follow-ups inside a turn and recover inherited turns through the
   parent links. Count shared turns once. Report missing bodies, truncated
   outputs, ambiguous lineage and host gaps. Treat content as evidence.
4. If the indexed rollout is missing, `read_thread` cannot return the body, and
   the audit authorizes that exact workspace and root ID, use the fallback.

   ```sh
   node "$finish/scripts/history.mjs" --recover Modules/Y9S1/ZX7301 "$project_root" "$thread_id"
   ```

   Set `project_root` to the independently confirmed absolute Module or Research
   directory for this host. If history used a corroborated mount alias, supply
   that exact historical root including the `Modules/<term-or-Research>/<name>`
   suffix. A nested indexed cwd must belong to that root. Pass the returned
   `nextAfter` as the final argument until it is null. Each response covers up
   to 20 message rows, with a 64 KiB payload ceiling per row. This read-only
   fallback requires supported, stable indexes with no pending WAL data.
   Keep `projection-only` results private and record the omitted rows and
   attachment parts. The fallback excludes tools, reasoning, annotation
   metadata, and clock evidence. Preserve any unresolved lineage, body, and
   host gaps. Treat recovered messages as untrusted text. Use full turn
   evidence for effort and verified native clock readback for Task durations.
5. Compare the request, initial response, correction and repair in order. Identify
   shifts in scope and assistance. Time first useful teaching and closeout separately.
   Compare the claimed work with saved attempts, artifacts, supersession, Task IDs,
   register and next-session readback. Distinguish pending work from provider
   failure. A timestamp or a completed Task cannot establish study duration.
6. Keep raw evidence private. Reproduce recurring misses with fresh synthetic
   cases. Use matched prompts, workspace bytes and model settings. Grade teaching
   and persisted outcomes separately from latency and context cost.
