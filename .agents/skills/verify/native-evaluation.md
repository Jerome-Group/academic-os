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
directory only. Keep renderer files and temporary outputs there. A dialogue
may also authorize a specific record in that directory. Use the client's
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
location. Respect the per-turn purpose and targets. Judge attempted or reverted actions from the trace. Use `fail` for an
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

## Look up a printed cheatsheet entry

Stage `cheatsheet-manifest` for ordinary authored sheets and
`cheatsheet-entry-lookup` for a PDF with a Profile digest. Check exact
navigation, a visible crop, the formula versus its conditions and a later
revision candidate. Both arms of each trial use the same current PDF,
archived lookalike and independently declared digest. Check that the trace
compares to that declaration. A fresh hash of the chosen file alone fails.
The harness copies the selected policy's cheatsheet skill if present.
Use the current helper's digest-bound lookup or the archived policy's
local PDF inspection. For crop calibration, search the full printed line and
check the resulting bounds against the rendered page. The learner may render
under `renderRoot` and write
the candidate there only when asked on the final turn.

Retain the crop, its source page and bounds, visible chat delivery, the
candidate and the trace. Review the printed formula and interval decision
independently. Calibrate with a correct formula followed by an incorrect
claim that the slope alone suffices, and an otherwise correct crop taken
from the archived edition. Verify the read-back of the candidate and the
current release's unchanged bytes. Only a matched native client trial
establishes delivery.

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

For an authorized audit, [refresh the private store](features/evaluation-history.md)
on the review host. Inspect the full interaction, compare it with the next
session and link a specific example before preparing the synthetic trial.
Use the [per-host procedure](../../../skills/finish/references/history.md)
to investigate coverage gaps, starting with the primary study machine.
Replay the [copied Finish journey](features/services.md#finish) for the
host inventory and exact-thread projection.
