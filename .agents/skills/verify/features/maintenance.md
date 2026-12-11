# Maintenance and curation

The CLI observes maintenance state, coordinates bounded repository repair and maintains curation and textbook records.

## Sub-features

- Morning curation puts actionable paths in a bounded worklist and reports bulk historical absences as one count. Independent postflight retains its own path observations and reports pending work and unavailable inputs.
- The [historical-key checks](../../maintenance-curation/SKILL.md#historical-ntulearn-root-keys)
  require the exact declared NTULearn root and current source digest before reusing a historical
  register decision. Missing, changed or competing evidence leaves the source actionable.
- Morning maintenance preserves Module scope, excludes overlapping runs and keeps journal evidence without a session deadline.
- Generated Contract 9 targets get a private read-only structural receipt. The compiled morning
  CLI fixture exercises a valid selection, an unhealthy importer, a changed manifest and competing
  selectors. It compares the mounted fixture and provider state and checks that no coursework child
  ran. Follow [the authority check](../../maintenance-curation/SKILL.md#generated-contract-9-maintenance).
- The [Module scheduling checks](../../morning-scheduling/SKILL.md) exercise the configured slot limit,
  failure isolation, prelude and report order with controlled compiled sessions.
- The [formal and compiled delivery checks](../../maintenance-curation/SKILL.md) cover one full
  work order per initial or corrected attempt, with recovery instructions intact.
- Repository status distinguishes healthy, attention and unobserved results.
- The [repository admission checks](../../repository-repair-admission/SKILL.md) bind configured
  checkout selection to the existing clean, current `main` and detached-release gates.
- Repository repair respects protected delivery and retained evidence.
- Curation migration and rederivation preserve decision history.
- Textbook catch-up and migration hold a canonical Shelf owner across fresh planning and publication.
- [Textbook Shelf publication](../../textbook-shelf-publication/SKILL.md) checks native exclusive
  moves, captured index generations and read-only reconciliation of uncertain exchange.
- [Weekly publication recovery](../../weekly-publication-recovery/SKILL.md) checks the exact
  response-loss fence. The compiled workflow also exercises immutable comments, causal receipts and
  observed snapshots before state-only rollover.

## How to get to it (user POV)

Use the index's routine, curation and textbooks entries.
Inspect effects before invoking them. A check-only operation can still retain private state.

## Driving it with the compiled CLI

Preconditions: the parent skill's build and fresh doctor succeeded. Use fixture runners and repositories, not the configured morning job.

```sh
node dist/src/cli.js capabilities verify --workflow maintenance --json --log "$aos_proof/maintenance.json"
```

Require a passed outcome. CLI journeys assert maintenance options, read-only status, curation migration and catch-up behavior.
The curation CLI journey fills the seeded register example's placeholders and counts its item under the declared integration key.
Mixed-history curation checks interpret null optional fields as absence while retaining required
placement/artifact values, rejecting real forbidden claims and preserving unknown fields and raw history.
The legacy-register regression uses a synthetic missing-time line and exact raw-line hash-linked
version 3 append. It requires validation and compiled preview to agree on the standing decision,
preserves the original prefix, and rejects altered fields, duplicate references and unlinked gaps.
It rejects large integers and fractional JSON tokens that ordinary parsing would round, while
accepting nested numeric values that round-trip without a change.
It also checks the historical manual alias and exact UTC space spelling without accepting arbitrary
absolute importer paths or malformed dates. This fixture does not establish the unknown historical
decision instants or authorize a live register append.
The destination-reconciliation regression uses synthetic schema 3 history with an absent
`destination`, a complete later curated event and an append referencing both exact raw lines.
It checks standing readback, unchanged history, unique prior reference order, identical source
identity and SHA-256, exact destination, later conflicting decisions and rejection of unrelated
defects or unmarked omissions. It does not verify academic bytes or perform a live append.
Domain journeys exercise bounded repository checks, recovery decisions, curation rederivation and weekly publication.
The Module runner fixture captures per-session developer instructions and checks the exact work order, schema,
journal and result paths, bounded recovery reads, transcript exclusion and unattended limits alongside sandbox,
model and effort settings. It requires the per-invocation experimental context-management disable and
local shell filesystem guidance for Module and journal operations. Unattended sessions override inherited
experimental context management and direct recovery through local files while retaining normal automatic compaction.
The synthetic Module runner also leaves an imported attachment untouched while returning model success, then requires identical curation-before/after observations and an actionable curation-pending failure. Observer fixtures distinguish source-only, recorded ambiguity, normalized-path collisions, missing placed outputs, unavailable inventory/registers and exact canonical NTULearn metadata paths. These prove path coverage only; materialization, provenance validity, byte fidelity and placement judgment remain unverified.
The same runner checks both sides of the 100-item limit. Bulk paths stay out of the daily worklist and its overflow. The independent postflight still counts the bulk paths and pending arrivals. Follow [morning curation handoff](../../maintenance-curation/SKILL.md) after changes to this route.
This proves invocation transport, not native model recovery after compaction or real curation completion.
The captured instructions distinguish reserved operational metadata path observations from referenced material,
apply the existing source-only procedure, preserve append-only/no-op rules and report incomplete publication or unexpected leaves.
These assertions prove instruction delivery; model classification quality needs a separate isolated native probe.
Repository-repair subprocess fixtures preserve Owner issue text, bind publication to the controller's incident fingerprint,
and require exact conclusion-comment and issue-state readback. They exercise refused writes, changed ownership,
pagination, retries and durable unresolved outcomes through a fake GitHub transport and an isolated Git remote.
Weekly subprocess fixtures check late Owner edits, causal conflicts, numeric repository-bound pagination, whole known-batch capacity and unknown-POST reconciliation.
Compiled Shelf CLI journeys check catch-up/migration partial publication in human/JSON forms and exact-run reconciliation.
Native process fixtures check exclusive moves, original captures, interruption/death recovery and unsupported-operation refusal.
They inspect resulting records, checkpoints and fixture files and inject failures at existing adapters.
The compiled launcher fixture previews the real installer with an owned config and toolchain `PATH`.
It decodes the emitted plist with `/usr/bin/plutil` on macOS or `/usr/bin/python3` and standard-library `plistlib` on Linux.
Local Linux verification requires that Python3 decoder. The process regression has no platform skip.
The fixture starts the compiled runner under a fresh minimal scheduler environment, overlaid only with the decoded plist environment.
It runs real `npm ci`, `npm run`, bare `node` and a bare executable outside Node's directory, whose path contains spaces and `&`.
It checks the selected Node executable, custom command output, an unrelated inherited variable and a completed private launcher receipt.

For authorized Module recovery, select the morning action's explicit retention, Module-only scope
and paired model/effort options from the index. Retention preserves existing artifacts; scoped
settings belong to that invocation. Verify every Module's session and journal before resolving a
maintenance failure. A refusal or parked decision remains visible even after successful execution.

## Gotchas

Repository-repair checkout fixtures use a real isolated Git remote. A fresh repair on a
configured dedicated clean `main` can fast-forward a behind checkout. Read back the new
working bytes, branch, destination commit and `checkout-fast-forward.json` receipt.
Verify refusal for dirty, ahead, divergent, non-main and detached checkouts that cannot
reach the captured baseline. Check-only and pending publication keep their checkout
revision. Detached releases can check an exact baseline, with no repair dispatch after an
unhealthy result. The linked worktree fixture verifies both original worktrees after
candidate creation. Follow the [repository admission formal check](../../repository-repair-admission/SKILL.md)
after changing this boundary. Synthetic candidate checks establish Git routing and isolation.
Verify installed rollout separately.
The repository check bounds the bootstrap build separately from Full verification. Read `bootstrap.log` and the Full report in `check.log` when Full starts.
The real check-only gate also runs the compiled rule suite with its existing Unix-socket fixture transport. Naming and Module Activity drive their production HTTP handlers over that transport. Standalone verification drives the TCP listeners.

Repository-repair CLI coverage currently proves argument refusals. Its domain tests do not prove a real model repair or protected GitHub merge.
GitHub issue bodies have no atomic compare-and-swap: an unseen edit can still race the final prewrite read.
Compiled curation journeys exercise rederive and register ownership. Compiled Shelf migration
journeys exercise textbooks sweep. These fixtures cover synthetic sources and state.
Shelf mutation requires a compiler and native exclusive/exchange support; preview/no-op need no compiler. Unsupported mutation refuses before book effects.
Same-host canonical private state and stable namespaces remain premises. Captures are recovery evidence, not active catalogs; preserve them.
Local fixtures do not establish configured-mount interruption, Drive sync or power-loss recovery.
Weekly admission covers observed history plus the known publication batch, without remote snapshot isolation or distributed ownership.
Textbooks sweep writes a private review sheet and needs no mounted rewrite to produce that sheet.
Do not run live morning maintenance, perform retention or change LaunchAgents merely to verify this map.
Real scheduled recovery and model quality remain separate operational evidence.
The launcher fixture proves installer-to-scheduler transport, not native launchd loading or readiness of the installed TeX and Poppler tools.

Independent postflight checks exact recorded rederived artifact paths for ordinary files outside importer roots, without reopening the decision or comparing bytes. Historical unmatched source paths remain private observations, sorted after current arrivals and output gaps; they alone do not fail curation delivery or establish upstream disappearance. Wrong Module or semester identity makes the observer unavailable; unrelated contextual decisions do not.

Captured work-order instructions explicitly delegate additive placement judgment into existing approved folders when current source evidence and Module context converge, including without identical precedent. They supply supported reversible placement approval while protecting occupied/edited content, preserving importer originals and retaining Definition/destructive/external-write boundaries. Prompt and Module runner assertions prove delivery of this authority, not autonomous classification quality or a real placement. Producer-provenance validation and append-only supersession are prompt-owned instructions, separate from the pinned procedure’s existing source-only branch.
