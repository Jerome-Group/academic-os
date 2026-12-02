# Direct repair authority

From the repository root, use Java 21 and the host's approved external temporary root.
Run `node .agents/skills/seed-ownership/repair-authority/run.mjs`. Check the printed
directory's `results.json` for `bounded-model-passed`, an exhausted positive case, and
the eleven counterexamples below. The runner verifies the product source hashes and
uses the parent skill's pinned TLC.

[Coverage record](coverage.json) binds the model and guarded synthetic runtime evidence
to the product revision. The compiled suite covers recovery, journal ownership, conformance
and selected audit. The repair owner probe recorded zero contender provider calls and
byte-identical journal readback. The compiled capability index
advertised direct repair's legacy-authority prerequisite. Rerun these observations after
a covered product change.

## Source mapping

| Model actions | Product observations |
| --- | --- |
| `CheckPlan` | `verifyRepairPlan` recomputes and checks the saved plan digest. `runRepairCommand` checks the saved plan before provider setup. The compiled CLI refuses inconsistent synthetic curation evidence before provider calls. |
| `PinRoot`, `AcquireModuleOwner`, `ConfirmOwnedRoot`, `AcquireChangeSetOwner` | `resolveTarget` and `mountedRepairRootIdentity` identify the configured physical directory. `mountedRepairJournal` enters `withModuleRecordOwner`, rechecks the root, and enters the change-set journal owner. The compiled CLI refuses a non-directory and a competing Module owner with no provider calls. |
| `ObserveAdmission`, `BeginRecovery`, `ReadCompleted` | `inspectRepairPlan` reads current inventory and calls `requireLegacyRepairAuthority` before recovery or completed-journal verification. The Drive adapter and mounted inventory check occupancy at both central authority paths. The fixtures exercise apply and resume refusals. |
| `ObserveRecoveryWrite`, `ApplyRecoveryWrite` | After an empty lookup, the command checks the pinned Module root, direct authority slots and the exact Drive folder ancestry outside the live Module. Existing rows must match their parent, name and kind. The compiled CLI injects authority or moves a reused backup parent into live Module Admin during the lookup. It checks zero POSTs and an empty byte snapshot. |
| `VerifyRecovery`, `CheckRecoveryInventory`, `ObservePendingOperation`, `ApplyOperation` | `continueRepairPlan` verifies recovery, compares fresh inventory with admission, and observes legacy authority before each pending operation. Configured inventory rechecks the pinned root around observation. The executor refuses a second operation after a head appears, or when its journal-resolved parent moves outside the Module or is renamed to Module Admin and the destination would publish authority. Admin relocation separately checks both source child slots on Drive and the mount. |
| `ReverifyRecovery`, `ObserveAuditSource`, `AuditDrive`, `RecheckDrive` | `verifyRepairSettlement` supplies one combined observation to `verifyPostcondition`. The Drive adapter checks projection and conformance against that observation and rechecks the Drive digest. The synthetic adapter fixture changes the Definition version and authority. |
| `ObserveSettlement`, `ConfirmSettlement` | `verifyRepairSettlement` rereads the mount and Drive, checks authority, compares the audited Drive digest, and checks local artifacts. Repair checks retained ancestry around recovery verification. Byte snapshot validation precedes the full Drive readback. For retirement, the adapter verifies the source first and checks destination ancestry as its last provider observation before PATCH. The guarded provider fixture moves the retirement folder during the source read and observes zero PATCHes. Apply records completion after settlement, and completed replay preserves journal bytes. |

## Bounds

One Module, one plan, up to two new recovery writes, two pending target effects, and
one acquisition decision per owner. A recovery lookup that finds an existing item adds no write.
The application paths are apply, resume, and completed replay. Apply and resume share recovery. Exact plan identity, recovery verification, conformance,
and the post-recovery inventory comparison are Boolean observations. A target destination is
ordinary, an authority path, or unobserved. A recovery write destination is bound, moved, or
unavailable. Each authority read
distinguishes legacy, selected, generated, and unavailable. Unavailable includes unreadable
or competing entries. Each root observation distinguishes the pinned directory from a
replaced one. The Drive comparison distinguishes matching audited inventory from changed
inventory. The positive graph reaches apply and resume with two effects, and completed
replay with zero effects or journal appends.

The model assumes each observation holds through its next guarded effect. It leaves preview,
provider-side atomicity, exact hashing, byte-snapshot writes, Drive ancestry traversal, lock mechanics, path
traversal, operation reconciliation, and journal durability to separate checks. The
compiled fixtures use synthetic mounts and fake providers. Mid-run mounted root replacement
has abstract counterexamples. Compiled adapter cases check exact owned ancestry and retirement
refusal before PATCH. The compiled recovery refusal requires `ACADEMIC_OS_REPAIR_FIXTURE_SNAPSHOT_TMPDIR` on a verified separate
volume so the actual command reaches the Drive lookup with its storage checks active.

## Counterexamples

| Model setting | Shortest failing behavior |
| --- | --- |
| `plan` | `ExactBeforeEffects` fails when recovery follows an inconsistent plan. |
| `authority` | `LegacyBeforeEffects` fails when recovery follows unsupported authority. |
| `module-owner` | `ModuleAndChangeSetOwnersBeforeWrites` fails when recovery starts while only the change-set owner is held. |
| `recovery-authority` | `FreshLegacyBeforeRecoveryWrite` fails when new authority appears after a recovery lookup. |
| `recovery-root` | `PinnedRootBeforeRecoveryWrite` fails when the mounted root changes before a recovery write. |
| `recovery-destination` | `BoundDestinationBeforeRecoveryWrite` fails when a new recovery write follows a moved or unavailable parent. |
| `destination` | `SafeDestinationBeforeOperation` fails when a target write uses an authority or unobserved destination. |
| `second-authority` | `FreshLegacyBeforeEachEffect` fails when the second operation starts after a nonlegacy observation. |
| `second-root` | `PinnedRootBeforeEachEffect` fails when the second operation starts after the mounted root changes. |
| `drive-binding` | `CompletionUsesAuditedDrive` fails when the final Drive identity differs from the audited inventory. |
| `mounted-authority` | `CompletionRequiresLegacyMount` fails when final mounted authority is unsupported. |

The variants alter the model alone. The [positive chart](chart.mmd) uses `view.mjs` and
the runner's `positive.dot` graph. It groups nearby checks and omits terminal stuttering.

## Parent ownership applicability

For #718, compare `src/commands/repair-command.ts` and `src/repair/execute-repair.ts` with
the protected base. Follow both owner callbacks through continuation reads, recovery,
provider effects, local retirement, verification and journal settlement. Confirm the
shared owner, journal storage and drain, publisher code and model mappings retain their
base bytes. A change to any of those boundaries requires its owning verification route.

From a clean build, run the compiled repair CLI and repair executor, Drive adapter,
local inventory, planning, journal ownership and resume tests. Run the conformance and
selected-audit fixtures mapped in [coverage.json](coverage.json). Run
`node .agents/skills/seed-ownership/repair-owner-probe.mjs "$PWD" "$aos_proof/repair-owner"`
with a fresh private destination. Require zero loser provider calls, identical journal
bytes during contention, one target creation and owner completion. Confirm the compiled
cases refuse before continuation on both owner conflicts and retain pending appends
through callback settlement. Require the bounded model pass and all eleven counterexamples.

Record the checked revision, prior hashes and receipt digests in the parent
[seed ownership](../coverage.json) and [publication](../../control-publication/coverage.json)
coverage records. Compare covered source and test bytes when using a receipt from an
equivalent revision. Refresh only the two scoped active bindings after these checks
pass. Retain both full-proof sync revisions and the ordinary full gate requirements.
