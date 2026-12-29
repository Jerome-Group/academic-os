---
name: academic-finish
description: Verify that Academic OS Finish preserves exact intent and partial results, reconciles Task sends without duplicates, and waits for verified native timing.
---

# Verify Finish custody and closeout

Build and follow the [Services journey](../verify/features/services.md#finish).
Run the repository model command from the clean source under review. Use Java 21,
the pinned TLC jar, and owned external scratch.

```sh
bin/academic-os repo-models --subsystem academic-finish --output "$aos_proof/finish-model"
```

Require the normal model to pass and inspect each mutant trace in the model
logs. The protected proof requires TLC exit 12 and the exact invariant name.

| Control | Missing guard | Required violation |
| --- | --- | --- |
| `replace-intent.cfg` | A replay can replace the selected activity intent | `BoundIntentPreserved` |
| `replace-snapshot.cfg` | A changed Task preimage replaces the prepared one | `BoundSnapshotPreserved` |
| `resend.cfg` | An unacknowledged create sends twice | `AtMostOneProviderSend` |
| `accept-unconfirmed-create.cfg` | Unknown create recovery settles without exact owner evidence | `SettledTaskHasExactReadback` |
| `wrong-readback.cfg` | Contradictory Task readback counts as settlement | `SettledTaskHasExactReadback` |
| `overwrite-manual.cfg` | A manual placement is prepared without exact approval | `ManualPlacementProtected` |
| `stale-witness.cfg` | A changed provider version keeps a prior native readback current | `AppliedRequiresNativeClock` |
| `date-only.cfg` | A verified date and Task receipt count as finished timing | `AppliedRequiresNativeClock` |

The [chart](chart.mmd) groups the [model](Finish.tla) by observable stage. It
omits same-stage refusals, re-reads, and repair of record, authority and Task
observations. Check those steps in the traces. Recreate the chart with the
installed Pstack `statechart` command.

```sh
TLA2TOOLS="$PWD/.agents/skills/seed-ownership/vendor/tla2tools.jar" \
  "$pstack/statechart/scripts/statechart" .agents/skills/academic-finish/Finish.tla \
  --config .agents/skills/academic-finish/normal.cfg \
  --view .agents/skills/academic-finish/view.mjs --out "$aos_proof/finish-chart"
```

## Bindings and limits

The copied Finish replay verifies reference discovery and runs the effort helper.
The local Codex evidence path resolves one read-only indexed session and reuses
the same projector. The replay checks identical provenance through the two
inputs, an active closeout boundary and a pause. It checks indexed compressed
replay through a trusted decoder and groups multipart user messages within the
existing preview bound. It refuses incomplete or linked archives, malformed
UTF-8, interruption, compaction, incomplete clocks and a stale review token.
A local segment with an inherited prefix needs the full thread. The copied
history lookup checks scope path components, archived sessions, missing files
and separate background runs without opening transcripts. Compact inventory
keeps user companions separate, omits unrelated parent IDs and counts
background runs, including 430 exec rows. Check output bytes, checkpointed lookup and refusal with a pending unpaired WAL.
The projected-history replay verifies metadata-only lookup, a bounded ordered text page for an exact
missing archived root, and refusal for a wrong workspace, delegation, links,
available rollouts and unknown projection storage. Its fixtures retain equal
SQLite bytes and distinguish absent messages from an unavailable projection.
These observations sit outside the custody transitions and supply no clock evidence.
The local route binds its checkpoints to the live workspace journal. The model
and configured runtime proof do not attest live local journal or editor behavior.

- `start-context.ts` batches read-only, target-bound controls and a matching
  prior record. The replay checks the same inspection on CLI and Operations,
  stock closeout excerpts, full custom procedure bytes, local preference fallback,
  and linked-control refusal. Stock presentation adds no authority. Startup adds no
  custody transition. The copied skill keeps the private CLI report and displays
  its controls in the first call. Its checked Research example keeps the
  inspect/recovery coordinates, two spells and the open Task association. The
  normal commit and native witness guards still apply. The startup helper reads
  a selected client Definition and supplies its identity and digest. Replay
  the same Module and Research inspection from another mount with and
  without startup controls. In both cases refuse a
  changed client digest before loading the scoped journal or Tasks. The model
  does not include this read-only startup selection.
- The copied `compose.mjs` prepares a regular commit from a successful startup
  and explicitly reviewed record inputs. The same replay publishes and verifies
  Module and Research records through CLI and Operations, reuses the two measured
  spells, and preserves the open Task and register bytes. It reinspects the
  publication through an exact bound request without loading startup controls.
  The copied lecture example requires sources and an inspected walkthrough pair
  for the selected unit. A partial or parked record may name a walkthrough
  blocker instead. Check the missing pair and wrong-unit refusals. The composer
  checks citations before the journal opens. Template use and the accuracy of
  the covered material require a separate teaching review.
  Inspect can use the prior record digest from a same-day lecture or tutorial
  to resume when timing alone leaves a tie. Check the configured replay across
  pages, exact retries and the refusals for drift, forks, unrelated work and
  overlapping intervals. The model binds the intent. Runtime checks establish
  the order of study records, outside the custody transitions.
  The copied routine examples also run through the composer. It checks Definition,
  prior record and cited digests. The controls change an inspected PDF after
  the review snapshot, omit evidence, and exercise missing and linked files,
  traversal, prior-record drift and duplicate keys. The copied CLI runner
  preserves private reports and exit status. It refuses occupied outputs and
  changed publication bytes. Verification derives a read-only session query
  from the published work cursor and exact Task when present. The replay
  rejects a write request in place of the report, a different cursor and a
  different session. These operations add no custody transition.
- `request-schema.ts` derives scoped discovery and safe invalid field paths
  from the checked Finish shape. The CLI and Operations fixture checks
  discovery without configuration, expands the compact full CLI schema to its
  inline equivalent, and rejects private values and field names.
- `run-finish.ts` and `journal.ts` bind the selected intent, read back the
  required publication before Task work, retain the exact Task plan, and
  checkpoint independently verified effects. `records.ts` and
  `record-state.ts` handle the publication/readback gap. The model allows
  interruption between those actions and the Task send and verification actions.
  The mapped runtime tests cover exact paper and tutorial artifact custody,
  legacy identifiers, split-work continuation, and an interrupted attempt
  publication recovered from fresh discovery of its unchanged original.
  Run the configured inspect reused-name case. The old record resolves to the same
  edition, the new record keeps its own Task, and missing, duplicate, stale or
  cross-edition mappings fail. Check that an exact paper resumes the working
  record alongside a historical appendix but refuses tied independent work.
  Reject mismatched replicas and independent attempt and review ties. Confirm
  a printed title follows the exact original citation. These are runtime guards.
  The numbered-record replay groups exact historical copies, resolves a numeric
  replacement within its work scope, and preserves unrelated original bytes
  and Final Review Task evidence. A mixed-source replay binds the issued paper by
  exact target and source, ignores comparison citations for paper and Task
  attribution, and exercises catalog-bound legacy editions and mode and unit
  differences. It checks refusal of intersecting candidates, a successor that
  omits the exact review paper or mode, and an allocated-number competitor.
  Configured Finish inspect and Operations replay the unbound case. Operations
  also checks that it blocks review completion and mode changes with zero Task
  writes, and that an exact replacement and unrelated papers remain usable.
  Configured Research resumes past old empty replacement markers and rejects
  malformed replacement lists. The model abstracts record contents, grouping and
  numbered allocation.

  The configured closeout replay keeps one prepared receipt when the record
  directory disappears or is replaced by a link. It checks untouched history
  and the original digest after restoring the ordinary directory. These are
  runtime observations of the existing publication prerequisite.
  The configured runtime explicitly supersedes invalid source evidence before
  record allocation, then exercises the same recovery after a prior settlement.
  It refuses to replace an allocated record and checks preservation of old bytes
  and one Task send. The model's changed-intent control is an unauthorized
  replacement. Explicit correction and byte-version replay are runtime checks.
  The read-only open Task association checks the exact mounted register row
  before record allocation. On correction it must agree with any inherited
  Task identity and completion evidence. The association adds no Task effect.
  Runtime replay checks same-title collisions, mounted split effort and basis,
  and byte preservation across a later register edit. The replay also checks
  that a closeout without a supplied or inherited plan emits no plan and adds
  no planned minutes. The model abstracts plan and record contents and live
  Task status.
- `finish-tasks.ts`, `task-execution.ts` and the guarded operation journal
  supply exact Task identity, provider and register readback, and conservative
  replay. File-journal replay checks the source reservation across same-owner
  reuse and changed storage. The model uses one immutable snapshot and one
  changed snapshot.
  Interruption after the durable uncertain checkpoint can leave zero sends.
  An unacknowledged create stays pending until exact owner-confirmed identity
  is validated against the preimage, provider and lifecycle. The model resumes
  directly at verified readback after a lost reply, with the original send count.
  Missing or conflicting evidence leaves the create pending. Zero sends leave
  no candidate within the model’s single-writer bound. Explicitly
  superseded unsent plans retain immutable original journal evidence. A
  completion retains the original
  Task identity and reconciles by readback without repeating the send.
  `task-timing-handoff.ts` retains the original timing and Definition reference
  before a direct provider send or a durable readback-only checkpoint. A bounded
  Finish inspection lists scoped recovery handles backed by recoverable Task
  operation records. Configured replay recovers a split after one provider
  write. The lost-create replay refuses missing evidence, a changed plan digest
  and an ID in the preimage, then recovers the original timing after exact
  owner-confirmed readback and checks that only one POST occurred. Readback-only
  replays preserve the completion timestamp and split actual, or the date-only
  schedule request, after an exact GET conflict or failed verified checkpoint.
  The exact-plan control provides the date in timing input, with only unchanged
  metadata in the provider plan. It refuses changed Definition bytes and a
  drifted provider date before recovering the original timing. These replays
  require zero provider writes. The prepared-edit control interrupts a
  change requiring a provider write and verifies that discovery omits it and
  explicit resume cannot send it. Split continuation completion keeps timing
  under its parent receipt. The model abstracts discovery and timing handoff.
  Configured inspect also tests exact Task projection beyond the first page,
  full-register freshness, and pending receipts for other activities.
  Witnessed exact-plan replay checks the full register against its existing
  provider observation and preserves the witness when another Task drifts.
  A fresh replay requires verified mirror agreement and sends no Task writes.
  The model abstracts mirror freshness as an observation.
  The configured Final Review replay checks exact issued questions, colliding
  Task titles, explicit review mode, and wrong-paper provenance. Publication
  includes a Task link only when the local Module register matches the
  selected review. Replay retains the originally pinned record bytes and actual
  effort both with and without the Task link. Restart
  checks refuse changed paper inventory or conflicting Task provenance before
  sending and resume once the original evidence is restored.
  The Operations replay requires an exact Source Map declaration for a legacy
  final. It checks both single-year conventions, explicit underscore ranges
  and duplicate or conflicting declarations. Distinct papers with a matching
  title require the exact questions path. Source Map parsing and paper identity
  are runtime checks outside the model.
  Storage checks refuse unsupported ledger versions on inspect and resume,
  preserving bytes and provider state. Hot rollback and interrupted
  initialization have separate fixture checks.
- Administrative retirement uses the same publication and status readback
  transitions without clock placement. Its exact owner reference, Task mode,
  legacy predecessor digest and typed study disposition are runtime guards.
  The configured replay refuses missing authority, actual effort, a wrong
  Task mode, a conflicting list and changed predecessor bytes. Verify the
  same session recovers an unallocated typo and an unsent stale snapshot,
  with unchanged effort and one unambiguous successor. An attempted paper
  needs its own artifact, matching Task and exact edition. A changed paper
  before send or a wrong Task must leave provider state untouched.
  The retirement replay verifies one status-only send
  and zero sends when recording an already-completed Task. The Operations
  resolver case checks that ordinary status and legacy complete headers grant
  no academic credit, and review evidence never changes the registered mode.
  The model abstracts record metadata and includes no academic credit state.
- Check the [native editor order](../../../skills/finish/references/native-task-clock.md)
  in the copied skill, configured Task creation and the served timing fields.
  Start on the originating machine. A Mini fallback reuses the exact receipt,
  preimage and Task. The model covers the shared prepare and witness transitions.
  It abstracts browser selection, account availability and the physical host.
- `task-clock.ts`, `clock-interval.ts` and `clock-storage.ts` require a
  current native binding, fresh readback, and all required slots. The model
  allows a manual replacement only after current exact approval. Its split case
  witnesses two slots in parent-first order under one Finish receipt. An
  observable timing conflict parks the current result and preserves past
  receipts. After a provider version change, reopen the native editor. A matching
  placement needs fresh readback. A changed one needs exact approval or restoration
  of the expected value. The model reopens the final slot.
  Configured replays also cover earlier slots, original Task status, retained
  continuation identities, notes edits, all-day reversion and superseded plans.
  Shorter actuals require verified disposition of unused occurrences. The tests
  resume an unknown create without sending again, preserve prior witnessed
  times through separate releases of restored identities, and block a first
  continuation send when the parent record changes or disappears. The configured
  replay checks pending counts and pagination after off-page provider drift.
  It checks that outages preserve local records, receipts and Task register
  observations. The model abstracts provider identity history and pending-page
  discovery. Editor observations are synthetic.
- Bounds cover one selected activity in five representative cases, zero to two
  clock slots, one relevant fault at a time and arbitrary retry length. The model
  abstracts authority and byte, provider and mirror checks as observations. The
  runtime cases exercise correction, competing clock claims and continuation
  admission. They check read-only forecasts against scheduled plans, including
  global prepared holds, future-sample exclusion and target privacy. The move
  control removes the owner's exact witnessed slot while keeping an unrelated
  coincident hold and rejecting a stale preimage. The helper controls preserve
  bounded effort on turn replay, park 129 native slots without truncating effort,
  and exercise ordered split placement across a repeated hour. Configured
  replay checks that an approved adjacent split survives an uneditable merged
  span, and a new editable overnight span uses one slot. An exact correction
  that makes an established actual split editable as one span preserves both
  identities through prepare, witness, and replay. The model leaves
  forecast allocation, concurrent recipients, alternate slot ordering, provider
  races after readback, filesystem durability, elapsed-time estimation,
  and physical editor behavior outside its scope. The continued validity of
  witnessed native times requires actual computer-use readback.

After covered changes, compare the product transitions and the model. Run the
normal proof, named controls and mapped replay before refreshing [coverage](coverage.json).
