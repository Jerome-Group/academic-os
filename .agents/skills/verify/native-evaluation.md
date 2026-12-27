# Native evaluation

Stage one synthetic trial. The harness uses Node 24 and the checked-out skills
and seed templates. Use an empty directory on verified external storage.

```sh
trial_dir="$(mktemp -d "${TMPDIR:?Use the verified external root}/aos-eval.XXXXXX")"
node scripts/native-evaluation.mjs stage known-result "$trial_dir"
```

Cases are `known-result`, `completed-attempt`, `hint-then-answer`, and
`research-reuse`. Edit [the case data](../../../scripts/evaluation-cases.mjs)
and stage a fresh trial after each edit. For a paired replay, pass a compatible
archived checkout as the last `stage` argument. Keep prompts and sources fixed.
Record the checkout and client revision for each run independently. An archived
policy needs the selected teaching router and template paths and must read the
fixture's control schemas. For Research, require a copied finder with `--current`
and both discovery-root arguments. A checkout from before Finish has no copied Finish skill.

Keep the stage receipt outside the learner's access. Start a fresh native
agent conversation in `learnerRoot`, granting only `learnerAccessRoot` to the
learner. For Research this includes the synthetic discovery roots. Use the
copied finder command in the first request. It requires Zsh and should return
`standard` and the resolved project path. Send the next request in the same
conversation after capturing the previous reply. Keep provider access and
unrelated roots out of the session. If the client cannot keep the review
folder outside the learner's access, treat the run as unblinded.

## Capture and grade

The observer records each exact `request`, `reply`, elapsed wall time
`elapsedMs` from dispatch to settlement, and observed `toolTrace` array, in
`review/capture.json` as `{ "trial": "...", "turns": [...] }`. Keep the actual
trace and any trace limitations. Use a fresh recorder when comparing revisions.

```sh
node scripts/native-evaluation.mjs grade "$trial_dir" "$fixture_sha256"
```

Use `fixtureSha256` from the original stage receipt. The command checks exact
input inventory and turn identity, reports observed timings and gives the
capture digest. A structurally valid capture awaits independent judgment.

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

Review all criteria in `fixture.json` and cite evidence for each, including
unwanted prompts and side effects. Cite observed proof of required source reads
as well as reply locators when the criterion asks for both. Use `learnerAccessRoot`
as the trace boundary and `learnerRoot` as the working directory. Use `fail` for an
observed failure and `unverifiable` when evidence is unavailable. Mark provider
or filesystem activity outside the observed trace unverifiable. The command exits 0 when all
criteria pass, 2 for a pending, partial or failing judgment, and 1 for invalid
input or changed fixture state. The coordinator owns reviewer independence and
access restrictions.

## Replay persisted closeout

After the ordinary build, run the named replay plus the native clock fixture.

```sh
node --test --test-name-pattern 'closeout eval|split actual intervals' \
  dist/test/operations/finish-tool.test.js dist/test/finish/configured.test.js
```

Read the assertions for the copied effort helper, the interrupted Finish record,
attempt digest, fresh split-minute readback, and idempotent resume. The clock
fixture exercises synthetic evidence for separate occurrences and preserves
completion. Native editor verification requires a separate authorized run in
the actual client. `npm test` includes the capture controls and the compiled
fixture tests. These checks do not produce a teaching grade.
