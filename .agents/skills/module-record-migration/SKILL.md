---
name: module-record-migration
description: Verify Module JSON projection, private staging, first selected activation, readback and Task refresh after changes to authority, ownership or recovery.
---

# Module JSON record migration

A conversion candidate needs one supported YAML source and an unused destination.
Returning a candidate when another destination or canonical selector exists can give later tooling two authorities.

## Preview

Follow [verify](../verify/SKILL.md) for the build and external scratch and evidence paths.
Drive the actual CLI through its fixture.

```sh
node --test dist/test/migration/module-records-cli.test.js
```

Check the independently specified source and candidate digests, numeric-looking unit declaration
order, repeat output, untouched inputs, missing controls, and refusal cases.

Copy the TLA+ model, configurations, and view into owned external scratch. Use pstack
`/statechart` with `normal.cfg`, the repository's pinned TLC from
[seed ownership](../seed-ownership/SKILL.md), and Java 21 with external temp and PerfData disabled.
Require all invariants and deadlock checking to pass. Compare the chart with [chart.mmd](chart.mmd).

## Failure controls

Run the model with `ignore-destination.cfg`. The source-authority and existing-target invariants
must fail. The shortest path sees both files and returns a candidate anyway.
In a scratch copy of `planModuleJsonRecords`, remove the target-presence refusal. Build and rerun the
compiled fixture. The ambiguous-target assertion must fail even though the next refusal still occurs.
Restore the original code and rerun the fixture and normal model.

## Source and bounds

| Model step | Product code |
| --- | --- |
| `ObservePaths` | `runMigrationRecordsCommand` calls `observeControlFiles` for the exact preview paths. |
| `PreviewRecord` | `planModuleJsonRecords` checks competing paths and calls `projectModuleRecord` only for the observed YAML bytes. |
| `Done` | The command prints the preview and exits. |

TLC checks seven observation categories for one record. The chart omits terminal loops.
The compiled fixture checks all four record types and observes the overall Module result.
This is a read-only preview. It leaves concurrent snapshot, approval, application, interruption,
rollback, domain authority, and provider parity to later migration verification.

## Canonical Definition preview

Run `node --test dist/test/migration/module-records-cli.test.js`. Check the exact
legacy Definition and typed identity hashes, retained-original proposal, older importer
citations preserved as unresolved text, repeat output and empty effects. Require refusal for the
wrong source hash or identity, each competing authority, and a fixture identity changed before the
closing read.
Check that the command leaves both inputs and competing records untouched.

Run pstack `/statechart` with [CanonicalDefinitionPreview.tla](CanonicalDefinitionPreview.tla),
`definition-preview.cfg` and `definition-preview-view.mjs` in owned external scratch.
Compare [definition-preview-chart.mmd](definition-preview-chart.mmd). The
`definition-preview-ignore-change.cfg` model must violate `PreviewRequiresEqualObservations`.
Replay the modeled identity change with the compiled CLI fixture and intact source checks.

| Model step | Product code |
| --- | --- |
| Observe | `printCanonicalDefinition` reads the legacy YAML, typed identity and competing paths. |
| Project | `projectCanonicalDefinition` verifies the expected digest, identity, sole authority and output schema. |
| Confirm and return | `printCanonicalDefinition` compares the second observations and returns an unadmitted preview or refusal. |

The model bounds one request with four source categories, three identity categories, one
competing-authority flag and one closing observation. It abstracts validation, byte comparisons
and observation ordering within each round. A preview can report a change that its two
observations expose. It grants no authority and has no application or recovery step.

## Private Textbook Register staging

Run `node --test dist/test/migration/textbook-stage-cli.test.js`. The fixture drives
`migration stage-textbook` with the preview digests and reads the artifacts independently.
Require the original YAML bytes and annotations, all extraction fields, extraction order,
canonical JSON bytes and private receipt to match. Repeat the command and check that it reuses
the saved file. Require refusal for an unsafe stage, stale source, invalid extraction and
conflicting staged records. The fixture interrupts a real child after it saves the original
and checks that the next invocation completes the same stage.

Run pstack `/statechart` on [TextbookStage.tla](TextbookStage.tla) with
`stage.cfg` and `stage-view.mjs` in owned external scratch. Require all invariants and
deadlock checking to pass. Compare the output with [stage-chart.mmd](stage-chart.mmd).
Run `stage-ignore-source.cfg` and `stage-skip-candidate.cfg` and require
`ReceiptBindsCurrentSource` and `ReceiptHasEveryArtifact` to fail, respectively.
In scratch, remove the pre-receipt `observeSource` call, rebuild and run the fixture named
“withholds the receipt”. Require the assertion that the receipt is absent to fail.
Restore the source and rerun the compiled fixture and both normal models.

| Stage step | Product code |
| --- | --- |
| Inspect and claim ownership | `stageTextbookRegister` binds source and candidate hashes, validates extraction shape and the private directory, and calls `withJournalMutationOwner`. |
| Retain payload and recover | `verifyStageFiles` requires an exact prefix. `writeStageFile` installs each record under the owner, then the caller syncs the directory. |
| Return receipt | `stageTextbookRegister` observes the source before writing the receipt and reads back the full artifact set before returning. |

The model checks one request with interrupted retries, a protected destination scope and sources
that can become stale or compete with JSON. It abstracts the hash, file-system ownership,
and durability primitives. The process fixture checks a killed child and a source change
between candidate and receipt. Staging writes private evidence only. Module activation and
eventual recovery from a machine or filesystem failure require separate checks.

Compare [coverage.json](coverage.json) with the named Git blobs before using the result.
The commit introducing the binding records the verified version. Refresh the bindings,
runtime proof, model and chart together. Use pstack `/maintain-formal-verification-skill` for stale proof.

## Selected record readback

Run `node --test dist/test/migration/selected-module-records-cli.test.js`. Verify the same
authority, digests and ordered Source Map units through the compiled command and configured
MCP dispatcher. Require refusals for damaged bytes, wrong role or offering, competing
selectors and a selector replaced during the read. A configured MCP target must refuse a
selector and Definition that agree with each other but declare the wrong semester. The
explicit-root CLI checks agreement within the pair.

Use pstack `/statechart` on [RecordSelection.tla](RecordSelection.tla) with `selection.cfg`
and `selection-view.mjs`. Reproduce [selection-chart.mmd](selection-chart.mmd).
`selection-ignore-change.cfg` must violate `SelectorMustStayCurrent`.
`selection-ignore-term.cfg` must violate `ConfiguredTermMustMatch`. In a scratch product
copy, remove the final authority reread or configured-term comparison and rebuild. The
corresponding fixture must fail. Restore the checks and rerun.

Run the canonical head cases in `dist/test/mounted/inspect-mounted-module.test.js`.
The mounted view must reject a replaced head, an omitted head and a head present only during collection.
Read a stable replacement generation afterwards. Run `selection-ignore-canonical.cfg`
and require `CanonicalHeadMustStayCurrent` to fail. Remove only the outer canonical
comparison in a compiled scratch copy and require all three mounted cases to fail. Restore and rerun.

| Selection step | Product behavior |
| --- | --- |
| Observe authorities | `readRecordAuthority` checks both selector paths and diagnoses competing or unreadable records before a fallback is reported. |
| Bind offering | `readMountedRecordSelection` checks the selector term against the configured target term when supplied. |
| Read selected hashes | `readSelectedModuleRecords` verifies the canonical envelope bytes, exact requested role, definition identity and relevant validators. |
| Confirm | `readMountedRecordSelection` rereads both selector paths and returns only under the original selector digest. |
| Confirm canonical view | `readModuleControlView` compares the initial, read and final head bytes and refuses an omitted canonical head. |

The model abstracts hash equality and individual record verification. It covers one observation,
a changed selector, head or generated member, and one missing canonical head. The fixtures check
actual bytes and declaration order.
Selector publication, Task refresh and installed host compatibility require their own
compiled and live readback.

## Copied Source Map readback

Look up `capabilities index --action "learn read-source-map" --json`. On macOS, run
`npm run learn-runtime:check` and
`node --test dist/test/skills/learn-source-map.test.js dist/test/skills/learn-boundary.test.js`.
The build bundles the shared authority and Source Map validators with the macOS file adapter.
The fixture copies that artifact and invokes it from an unrelated directory with an empty PATH.
Require exact generated, selected and legacy units and digests, including selected success with
older pinned CLI wording. Compare generated availability and referenced artifact paths. Require
selector replacement, changed generated members, unreadable and malformed controls, a FIFO and
competing authority to refuse. Check input bytes and identities after each ordinary read.

| Selection step | Copied reader |
| --- | --- |
| Observe and confirm | `src/learn/macos.mjs` opens materialized local files beneath the Module and checks their identities. `src/learn/source-map.mjs` rereads authority before returning. |
| Validate | `readControls` checks the selected generated graph. `readRecordAuthority` and `readSelectedModuleRecords` validate exact selected records. `readSourceMap` parses legacy YAML in declaration order. |
| Verify the copy | `scripts/build-learn-skill-runtime.mjs --check` compares generated bytes. The compiled `test/skills/learn-source-map.test.ts` fixture runs the copied bundle with ordinary input changes and refusals. |

Reuse [RecordSelection](RecordSelection.tla) and the [Source Map authority model](../learning-material-availability/SKILL.md#selected-source-map-readback).
They cover selection and fallback. The copied fixture covers the macOS adapter and shipped bytes.
Execution was verified on macOS 27.0 arm64 with OS-provided JavaScript for Automation and Foundation.
Older macOS releases, Intel Macs and live synced folders remain unverified.

## Module Context conversion preview

Run `node --test dist/test/migration/context-preview-cli.test.js` after building. The
configured CLI binds one legacy or selected offering to the original CONTEXT.md digest and
an ordered partition of its UTF-8 bytes. The fixture checks exact offsets across multibyte
text, CRLF, inline and paragraph terms, and a final line without LF. Confirm duplicate terms
stay unresolved. Preserve unsupported blocks as unresolved spans, including list syntax,
Setext headings, link references and blocks that may contain term-like examples. Replace the
source and selector to test refusal. Check the original Module and private state bytes and paths.

Run pstack `statechart` on [ContextPreview.tla](ContextPreview.tla) with
`context-preview.cfg` and `context-preview-view.mjs`. Compare
[context-preview-chart.mmd](context-preview-chart.mmd). The `context-preview-ignore-change.cfg`
and `context-preview-drop-span.cfg` controls must violate `PreviewRequiresCurrentInputs`
and `PreviewCoversEveryByte`. In a scratch compiled copy, omit the snapshot comparison and
require both drift tests to fail. Omit the final span separately and require the exact byte
partition test to fail. Restore the files and rerun.

| Step | Compiled behavior |
| --- | --- |
| Observe and refuse | `previewModuleContext` resolves the exact configured offering, detects competing authorities and validates the selected records or legacy Definition. |
| Partition | `projectContextPreview` checks captured authority and record bytes, then runs `contextPreviewSpans` over the exact source. |
| Confirm and return | `previewModuleContext` compares repeat target, authority and source observations before returning the digest-bound plan. |

The chart bounds one invocation, one source or authority replacement and one omitted span.
The fixture checks lexical projection and metadata/digest comparisons. Later writes, approval
of meanings and naming decisions, asynchronous provider changes, and migration remain outside
this preview.

## Typed Context candidate

After building, run the compiled Context fixture with the `compiled Context review`
test-name pattern. Require repeatable digests, exact UTF-8 spans and unchanged candidate,
Module and state trees. Check both accepted structure with unresolved material and a
candidate with every literal term accounted for. Require refusal for same-byte replacement
during observation, stale selection and source, missing or overlapping dispositions,
invalid evidence and injected approval.

Copy [ContextReview.tla](ContextReview.tla), `context-review*.cfg` and
`context-review-view.mjs` into external scratch. Use pstack `statechart` with
`context-review.cfg` and the pinned TLC. Compare [context-review-chart.mmd](context-review-chart.mmd).
The ignore-drift, ignore-spans and ignore-approval configurations must violate
`ReviewRequiresCurrentInputs`, `ReviewCoversEverySpan` and
`ReviewRequiresProposedDecisions` respectively. In disposable compiled output, bypass each
corresponding guard and require its fixture to fail. Restore and rerun.

| Step | Compiled behavior |
| --- | --- |
| Read and check | `readContextReviewCandidate` bounds and validates the private JSON. `reviewGraph` checks proposed status and typed edges. |
| Observe and compare | `observeContextReviewInputs` rechecks the mounted source. `bindContextReview` compares the offering, authority, source and plan. |
| Account for each span | `coversPreview` checks each exact range and disposition. The report preserves the unresolved count. |

The model bounds one request and one invalid condition. The CLI fixture provides byte-level
evidence. Review reports are unadmitted and determine shape and provenance only. Judgment
of proposed decisions and any subsequent approval, publication or migration require separate work.

## Context record proposal

Add `--records` to the compiled typed candidate command. Repeat a complete
candidate and compare its proposal bytes. Recalculate the canonical digests
for the proposal and both records. Compare the selected authority and every
source span with the observed fixture. Keep proposed decision status.
Snapshot the fixture tree before and after the command. Exercise source and
selector drift, unresolved spans and caller-supplied approval.

Run pstack statechart on `ContextRecordProposal.tla` with `proposal.cfg`,
`proposal-view.mjs` and `proposal-chart.mmd`. The matching bypass must break
`ProposalRequiresCurrentReview`, `ProposalRequiresCompleteCoverage` or
`ProposalIsUnadmitted`. Restore the normal configuration and rerun.
The model abstracts the review and proposal authority. Use the compiled
command for byte bindings and filesystem observations. The transition fixture feeds the captured
controls, offering and candidate bytes to `compileContextRecordProposal`. The CLI calls this
compiler with the verified Definition academic year after mounted readback. Require matching
proposals, exact candidate digests and the corresponding decisions. Refuse a missing or
different academic year, changed Context or duplicate observations. Missing or invalid selected
records raise `OperationalError` with `invalid-target`. The compiler returns unadmitted data.
Its caller owns capture consistency and any host admission.

## Context transition check

Build and run `node --test --test-name-pattern 'Context transition binds'
dist/test/migration/context-preview-cli.test.js`. The fixture prepares a current selected
Contract 9 proposal and a separate canonical graph. Require exact plan, proposal and head
digests with unadmitted authority. Snapshot both roots around the command.

Require refusal for a same-offering graph missing a proposed term, a changed or foreign-scope
decision, unreviewed supersession, omitted selected-record history, missing or altered Context
intervals, competing selectors, an unsafe destination and a changed input during readback.
The candidate graph holds the full Context, original selector, each selected record and each
evidence interval at the publisher's immutable retained-input hash path. Recompute slice hashes
from the archived full Context.

Run `ContextTransitionCheck.tla` with `transition-check.cfg` and the corresponding view.
Compare [the statechart](transition-check-chart.mmd). Require
`transition-ignore-records.cfg`, `transition-ignore-archives.cfg`,
`transition-ignore-readback.cfg`, and `transition-grant-authority.cfg` to break the corresponding
record, archive, readback and authority invariants. Rerun the passing configuration.

| Model phase | Compiled check |
| --- | --- |
| Proposal | `checkContextTransition` recomputes the selected offering's proposal and matches its digest with the versioned plan. |
| Graph | `observeTransitionHead` and `observeTransitionGraph` read one selected canonical head and the closed graph it binds. |
| Records | `checkRecords` compares exact proposed terms and accepted decision bodies, local scope and supersession. |
| Archives | `checkArchives` reads the original records and every Context range under its expected hash and size. |
| Readback | `checkContextTransition` repeats the original authority and named destination file assertions before reporting. |

The finite model abstracts each check to a Boolean. The compiled command makes bounded
observations of ordinary files. Publication must acquire the host owner, verify accepted
operations and revalidate the owned source and destination before selecting a head.

## Selected Task Register refresh

Run the compiled CLI pull and MCP/Task-store integration fixtures.

```sh
node --test dist/test/cli/tasks-refresh-cli.test.js dist/test/tasks/selected-task-register-store.test.js
```

Require stable task and list IDs, status, date and provenance. Read the new selector and
exact payload bytes separately. Check that the old payload and YAML remain byte-identical
and a repeated pull preserves the selector inode. The stale-selector MCP fixture must
report a confirmed provider change with stale local state. A later pull observes the same
Task ID and fresh register with one provider mutation across both calls.
The interrupted-write fixtures kill a process after partial intent or candidate bytes.
Require an unchanged retry to succeed from the old selector and verify the new record.
The exclusive-install fixture kills after the candidate name is linked. Require retry to
keep the exact candidate inode and remove only its verified temporary link.
For the first Task Register, observe the intent-directory and role-directory parent
syncs before the selector rename. The bounded model groups those barriers in the retained state.

Run pstack `/statechart` on [TaskRegisterSelection.tla](TaskRegisterSelection.tla) with
`task-selection.cfg` and `task-selection-view.mjs`. Compare [task-selection-chart.mmd](task-selection-chart.mmd).
`task-selection-ignore-change.cfg` must violate `SelectionRequiresCapturedAuthority`.
`task-selection-skip-candidate.cfg` must violate `SelectionRequiresDurableCandidate`.
Compile a scratch product copy with the captured-selector comparison bypassed.
Require both the stale store rejection and MCP stale-report assertions to fail. Restore the
source and rerun the compiled cases.

| Step | Product code and evidence |
| --- | --- |
| Observe and refuse changes | `createModuleTaskRegisterStore` checks the observed selector again with the Module owner held. Native publication and competing authorities refuse. |
| Retain before selection | `publishTaskRegister` syncs temporary writes and uses exclusive linking for new names under the Module owner. A killed child leaves any partial temporary bytes unselected and the old selector visible. |
| Retry and read back | `refreshTaskTargetSnapshot` pulls the provider state and writes against a newly observed selector. The store rereads its selected digest before the refresh reports fresh. |

The chart assumes an already confirmed provider change and bounds one competing selector
change and one interruption. It reduces file, directory and owner barriers to checked steps.
The fixtures exercise those steps on a local filesystem with simulated provider data.

## Configured offering admission

Run `node --test dist/test/tasks/selected-task-register-store.test.js dist/test/migration/record-activation-cli.test.js`.
The wrong-term fixtures require refusal before a Task provider request or activation plan is
retained. The ownership lock may be acquired without creating either effect. Require the exact
legacy source and selector bytes to remain intact on refusal.

Run pstack `/statechart` on `ConfiguredOffering.tla` with `offering.cfg` and `offering-view.mjs`.
Compare [offering-chart.mmd](offering-chart.mmd). `offering-ignore-term.cfg` must break
`AdmissionNeedsConfiguredTerm`. A scratch copy that ignores the configured term in the mounted
Task read or activation stage must fail its corresponding compiled fixture. Restore and rerun.

`createDeferredTaskRegisterStore` passes the resolved target to the store, which uses its semester
when first reading provider list identity and after publishing. `buildActivationPlan` checks the
Definition term before retaining a private plan. `applyModuleRecords` checks the stored selector
term against the configured target before retaining records or publishing. The model checks one
route and one term comparison. Dates, private file durability, and record identity apart from the
term remain the responsibility of the separate activation and selected-record checks.

## Import and learning consumers

Run `node --test dist/test/migration/selected-consumers.test.js` after building the application
and `npm run cheatsheet-runtime:build`. The synthetic Module deliberately retains different
YAML: selected importer roots include an additional destination, and selected Source Map units
`10`, `2` supply exercise and cheatsheet sources absent from the retained map. Require exact
immutable record paths and digests through import status, exercise selection, preparation API
and shipped helper; require candidate order `10`, `2`. Damage, remove and compete with the
selected map and require every consumer to refuse. Run the existing import status, exercise
and cheatsheet preparation suites to retain YAML-only compatibility evidence.

`readSelectedControls` uses the modeled mounted selection before projecting into the existing
Definition and Source Map validators. [consumer-chart.mmd](consumer-chart.mmd) shows the consumer
boundary. The formal selection chart ends when verified records are returned; it does not prove
projection semantics, source-file hashing, consumer output, or a concurrent multi-file snapshot.
The compiled consumer fixture supplies those bounded projection and output assertions.
Record envelopes and selectors use the two schema projections emitted by
`generate-control-types.mjs`; `record-schema-registry` owns their shared validators. The path
guard and authority constant stay dependency-light so read-only consumers avoid initializing
the unrelated canonical control and activity registries.

## Canonical cheatsheet preparation

Build the shipped helper and run `node --test dist/test/cheatsheet/prepare.test.js`.
Require exact canonical head, generation, control and mapped source digests. An unrelated
unreadable directory remains an inventory gap. Retired generations stay unopened.
The shipped helper fixture removes the selected manifest, changes the Profile, and removes a
bound materialized input during three independent source scans. Each same-head change must refuse.

Run [CanonicalCheatsheetPreparation.tla](CanonicalCheatsheetPreparation.tla) with
`cheatsheet-readback.cfg` and `cheatsheet-readback-view.mjs`. Compare
[the chart](cheatsheet-readback-chart.mmd). Run `cheatsheet-ignore-input-readback.cfg` and require
`PreparationBindsCurrentInputs` to fail. Replay the ordinary-file changes in the compiled test.

| Model step | Product boundary |
| --- | --- |
| Validate | `readMountedCanonicalGeneration` follows the selected manifest and lets `readControls` validate the graph and request materialized fragment inputs. |
| Scan | `prepareCheatsheet` hashes mapped sources and records inventory gaps. |
| Read back | `revalidate` compares the exact observed authority, generation and bound materialized inputs before returning evidence. |

The model covers one observed change between initial validation and final readback. Exact bytes
and safe paths are checked by the compiled fixture. A successful report supplies bounded
observations of a read-only operation. It establishes neither a transactional snapshot nor
assessment or release approval.

## First selected activation

Run `node --test dist/test/migration/record-activation-cli.test.js` after rebuilding.
The compiled `migration stage-records` command accepts one exact configured semester and Module.
Its private `stateRoot/module-record-activations/<plan-sha256>/` holds raw originals, candidates,
source metadata and optional-presence assertions. `plan.json` is installed last. Apply requires
that exact digest through `migration apply-records --plan-sha256`; it uses the same canonical
Module-root owner key as Task refresh. Preserve the stage and `apply-intent.json` after an
interruption. Resume with the original digest. `receipt.json` records the verified before/after
source assertions and selected digest. Never substitute a regenerated plan for a missing stage.

Run pstack `/statechart` on [RecordActivation.tla](RecordActivation.tla) with `activation.cfg`
and `activation-view.mjs` in external scratch. Compare [activation-chart.mmd](activation-chart.mmd).
Require `SelectionBindsCurrentSource`, `SelectionRequiresRetention` and deadlock checking to pass.
`activation-ignore-source.cfg` and `activation-skip-retention.cfg` must violate their respective
source and retention invariants. A product control bypassing `checkCurrent` must fail the compiled
“withholds selection” fixture; restore the source and rerun the fixture after that control.

| Activation step | Bound product behavior |
| --- | --- |
| Stage and keep plan | `buildActivationPlan` projects exact original bytes, validates the complete proposed selection and compares repeated metadata/presence observations; `stageModuleRecords` retains originals and candidates privately before the immutable plan. |
| Apply and retain | `applyModuleRecords` checks the confirmed plan, reacquires the Task writer's Module owner, verifies the private artifacts and compares current sources before exclusive immutable installation. |
| Select and read back | Candidate bytes are reread from their installed paths, sources and configuration are checked again, and the first selector is installed exclusively. Final selected readback and source assertions precede the retained receipt. |
| Interrupted repeat | Exact retained bytes and owned temporary hard links are reconciled by `retainExactFile`; an already selected exact plan is reread without replacing its selector inode. |

The model bounds one source/authority change and one interruption. It abstracts checksums,
SQLite exclusion, materialization, directory identities and filesystem durability. Process fixtures
exercise those barriers on synthetic local trees, including source metadata changes, native and
legacy JSON conflicts, stage corruption, shared-owner contention and killed children. Legacy YAML
and optional absence are preserved. This evidence does not establish cross-provider atomicity,
consumer parity, installed-host behavior or permission for live Module activation.

## Module audit and morning planning

Run `node --test dist/test/migration/selected-audit-readiness.test.js` and retain the existing
Module inspect, audit, cohort, offering-readiness and Codex Module-session suites. The fixture
uses deliberately stale retained YAML. Require equivalent portable/configured selected reports,
all native validators, exact immutable finding paths, Task/Textbook absence parity, ordered units
`10`, `2`, and pinned Markdown/Curation JSONL byte preservation. Audit and cohort reports identify
the selector digest and selected record paths. A selector changed while adjacent controls are
observed must refuse; remove `readModuleControlView`'s final authority comparison in a scratch
compiled copy and require that assertion to fail, then restore and rerun.

Run the mounted inspector and learning-materials CLI cases for a symlinked admin ancestor.
The inventory-based audit view omits controls under a known unusable admin entry and preserves
the existing missing-control diagnostic. The direct selected reader still refuses that ancestor.
No file behind the unsuitable entry supplies control bytes in either report.

[The audit chart](selected-audit-chart.mmd) extends the consumer boundary after the unchanged
RecordSelection model. Morning planning persists its audit and work order using selected inputs,
then dispatches an authority-aware, bounded Maintenance assignment. Require the selected prompt
and validated outcome, not merely preflight planning. Full `module validate` still requires native
module-data generation2 coverage. Selector publication and selected Task/Textbook writes remain
outside unattended authority. The [maintenance proof](../maintenance-curation/SKILL.md) owns
selected dispatch, before/after authority reconciliation, protected-change detection and its bounds.
Selected reads do not establish live provider freshness or a transactional multi-file snapshot.

## Canonical Context conformance

Run `node --test dist/test/controls/module-inspect-cli.test.js`. Require the configured
and portable readers to name the selected Terms and Decisions and report the two Context
findings only for a complete native Contract 9 graph. Compare the exact synthetic tree
before and after both missing and retained Markdown cases. Legacy, four-record and native
Contract 8 keep the Markdown requirement.

Run `node --test dist/test/controls-publication/contract9-generated-genesis.test.js`.
Use the guarded published graph in a configured synthetic mount. Require explicit target and
active-cohort audits to report partial coverage with a separate structural outcome. A missing
required physical path must appear as a real deviation. Require a known legacy deviation to
take precedence over an otherwise conformant partial Contract 9 result in a mixed cohort.
Compare selected bytes, retained YAML
and private history before and after. An unsupported inventory source or incomplete graph must
not qualify for structural audit.

Run [CanonicalContextConformance.tla](CanonicalContextConformance.tla) with
`canonical-context-conformance.cfg` and [its view](canonical-context-conformance-view.mjs)
on the pinned TLC. Compare [the chart](canonical-context-conformance-chart.mmd).
`canonical-context-trust-version.cfg` must reach `ContextRequiresValidatedSelection`.
`canonical-context-equate-audit.cfg` must reach `ScopedContextDoesNotGrantFullAudit`.
`canonical-context-ignore-inventory.cfg` must reach `StructuralAuditRequiresMountedCoverage`.
`canonical-context-record-partial-history.cfg` must reach `PartialAuditDoesNotRecordHistory`.
The model covers six authority outcomes, five read entry points and two inventory states.
The compiled cases exercise mounted selection, unchanged files, hash and role failures,
physical deviations and no history record for partial audit.

## Selected Definition, Source Map and Textbook updates

Run `node --test dist/test/migration/selected-record-update-cli.test.js` after building.
Require compiled preview, apply, owned repeat, stale selector, candidate digest, role,
invalid semantics, shared-owner exclusion, Textbook history retention and interrupted
candidate installation, post-rename retry and competing-selector checks. The action never
writes Task records. In a scratch copy, disable the Textbook extraction-prefix guard,
rebuild, and require the history-refusal fixture to fail. Restore and rerun.

Run pstack `/statechart` on [SelectedRecordUpdate.tla](SelectedRecordUpdate.tla) with
`update.cfg` and `update-view.mjs`. Compare [update-chart.mmd](update-chart.mmd).
The three `update-*.cfg` controls must violate `SelectionBound` or `SelectionRetained`.

| Model step | Product boundary |
| --- | --- |
| Own | `withModuleRecordOwner`, shared with activation and Task publication owner path |
| Validate | `updateSelectedRecord`: both digests, configured offering, complete selected validation and extraction prefix |
| Retain | `retainExactFile`: intent and candidate kept before selector replacement |
| Select | `replaceMountedFile`: repeated authority check before rename |
| Reread | `readMountedRecordSelection`: exact selector digest and complete selected validation before receipt |

Bounds: one cooperating writer and one changed authority, candidate or semantic input.
The model abstracts hash collision resistance, filesystem primitives and role preservation;
the compiled fixture exercises actual retained records and process interruption. This does
not prove external writers obey the owner, physical crash durability or native/provider parity.
Refresh `coverage.json` source blobs whenever these boundaries change.

## Missing learning workspace completion

Run `node --test dist/test/migration/learning-workspace-cli.test.js` after building.
`module workspace stage` retains exact templates, existing identities and hashes,
missing paths, selected offering and candidate bytes. `module workspace apply
--plan-sha256 <digest>` shares the Task/record owner and creates only planned missing
directories and repository-authored files. Require stable stage digests, unchanged
custom files, selector and Definition, exclusive names, intact candidates,
shared-owner refusal and inode-preserving retry.
Full preflight and final readback cover every planned entry. Each creation reproves
only its destination, planned ancestors and selected authority; repeat that proof
after alias staging before linking. The synthetic full-workspace measurement must
keep an unrelated preserved file to three materialization checks, rather than one
scan per creation.

Kill after a candidate link; require recovery through the retained alias identity.
Kill after directory creation before its identity claim; require refusal with the
unclaimed directory preserved. Do not adopt or remove that directory automatically.

Run `WorkspaceCompletion.tla` with `workspace.cfg` and `workspace-view.mjs` through
pstack statechart in owned external scratch. Compare `workspace-chart.mmd`.
`workspace-ignore-change.cfg` must break `CreateRequiresCurrent`;
`workspace-skip-intent.cfg` must break `CreateRequiresIntent`.
`workspace-receipt-early.cfg` must break `ReceiptRequiresReadback`.
In a scratch compiled copy, disable the path comparison in `checkEntry`.
The occupied-name fixture must fail because earlier missing directories were created
before the conflict was refused. Redirect the per-entry intent to another name in
a scratch compiled copy; the mkdir/link hooks must refuse before the effect.
Move receipt retention before alias cleanup in a scratch compiled copy; the late
alias-replacement fixture must detect the false completed receipt. Normal late
alias or post-cleanup preserved-file changes must withhold that receipt.
Restore and rerun the fixture and normal model.

| Model step | Product boundary |
| --- | --- |
| Own, Retain | `withModuleRecordOwner`, complete `check`, retained apply and per-entry intents |
| Create, Claim | exclusive `mkdir` or retained-alias `link`, directory sync, byte readback and immutable identity claim |
| Interrupt, Resume, Refuse | claimed entries retain identities; unclaimed directories refuse; linked files recover only through the retained alias claim |
| Cleanup, Reread | owned aliases removed, then all preserved/created entries and selected authority verified before the receipt |

Bounds: one entry, one authority/path change and interruption. A durable file-alias
identity abstracts a recoverable file claim. The model does not prove syscall-race
safety against uncontrolled writers, power-loss durability, Drive sync or cohort rollout.
Definition version and selected authority remain unchanged. This action completes
missing workspace controls; native schema migration remains separate.

## Archived Context qualification

Drive the [archive Context fixture](../verify/features/module-record-migration.md#archived-context-qualification)
and the exact retained archived replay. Require the archived raw members, detached
Definition and closed Context compiler output to agree before projecting any
Terms or Decisions.

Run [ArchivedContextQualification.tla](ArchivedContextQualification.tla) with
`archived-context.cfg` and `archived-context-view.mjs`. Compare
[archived-context-chart.mmd](archived-context-chart.mmd). The two fault
configurations exercise an unrelated detached Definition and a different
reviewed proposal. The model checks three Boolean qualification facts for one
request. The ordinary CLI fixture covers those two refusals and archive custody
on supplied bytes.
