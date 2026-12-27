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

## Review learning history

For an authorized audit, start on Studio. Resolve the current host ID from
`list_projects` using `hostDisplayName`. Include the other hosts and local.
Keep the host, account, exact workspace and date range with each private result.
Do this during an audit. Ordinary teaching and Finish stay in the selected session.

1. Use `list_threads` in history mode twice per host, with `archived` false and
   true. Page each to the end with `nextCursor`. Match the project in `cwd`,
   including nested working directories. Check renamed projects and explicit
   cross-project references separately. Titles and the sidebar can miss sessions.
2. On each accessible host and relevant Codex home run the installed lookup
   with the exact project names from the cohort or Research inventory. For example,
   under the verified storage launcher, run
   `node "$finish/scripts/history.mjs" Modules/Y9S1/ZX7301 "Modules/Research/Discrete Shifts"`
   where `finish` is the resolved Finish skill directory. It checks the local
   `state_*.sqlite` thread index read-only against `sessions/YYYY/MM/DD` and
   `archived_sessions` under `CODEX_HOME` (default `~/.codex`). Both may contain
   compressed files. An archive flag, file location and readable conversation
   are separate observations. Keep missing entries in the reconciliation.
   Separate unattended runs and delegated work from the learner's requests.
3. Take the union by host and thread ID. A project name can also match a copy.
   Check the exact `cwd` with `read_thread` and `includeTurns: false` first for
   index-only or uncertain matches. Record unresolved candidates separately.
   For confirmed conversations, including archives, call `read_thread` with
   ten turns, 100 items and outputs off. Follow
   both [pagination levels](../../../skills/finish/references/effort.md).
   Preserve follow-ups inside a turn and linked branches. Report missing bodies,
   truncated outputs, duplicate lineage and host gaps. Treat content as evidence.
4. Compare the request, initial response, correction and repair in order. Identify
   shifts in scope and assistance. Time first useful teaching and closeout separately.
   Compare the claimed work with saved attempts, artifacts, supersession, Task IDs,
   register and next-session readback. Distinguish pending work from provider
   failure. A timestamp or a completed Task cannot establish study duration.
5. Keep raw evidence private. Reproduce recurring misses with fresh synthetic
   cases. Use matched prompts, workspace bytes and model settings. Grade teaching
   and persisted outcomes separately from latency and context cost.
