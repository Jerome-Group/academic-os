# Direct repair authority

From the repository root, with Java 21 selected as for the parent skill, run
`node .agents/skills/seed-ownership/repair-authority/run.mjs`. Use the host's approved external
temporary root. Read `results.json` at the printed path. Require `bounded-model-passed`, an
exhausted positive configuration and four counterexamples with the named invariants below.
The launcher checks the mapped source hashes before using the parent skill's pinned TLC.

`coverage.json` binds the model and the ordinary synthetic runtime observations to the same product
revision. The runtime run built the CLI, passed 66 focused repair and selected-audit tests and
three capability tests, and ran the ordinary repair owner probe. Its losing contender issued
zero provider calls, with byte-identical journal readback. Run the mapped fixtures after source
changes before renewing this record.

## Source mapping

| Model actions | Product observations |
| --- | --- |
| `CheckPlan` | `verifyRepairPlan` in `src/repair/plan-repair.ts` compares the reconstructed plan and the supplied serialized payload to the retained digest. `runRepairCommand` also checks the saved plan before constructing the provider client. The compiled CLI refuses inconsistent synthetic curation evidence before provider calls. |
| `ObserveAdmission`, `BeginRecovery`, `ReadCompleted` | `inspectRepairPlan` reads current inventory and calls `requireLegacyRepairAuthority` before recovery and before completed replay. The Drive adapter and mounted inventory distinguish occupancy at the two central paths. The synthetic provider fixture exercises first apply and resume refusal. |
| `ObserveBeforeMutation`, `ApplyMutation` | `continueRepairPlan` refreshes inventory after recovery and compares it with admission. The CLI's Admin relocation additionally reads the source child slots in Drive and on the mount. The mounted fixture permits an approved prior retirement, then requires both slots clear before relocation. |
| `ObserveAuditSource`, `AuditDrive`, `RecheckDrive` | `verifyRepairSettlement` takes a combined observation and passes it to `verifyPostcondition`. `createGoogleDriveRepairClient` checks the projection and conformance against that supplied inventory. It rechecks the Drive-only digest after conformance. The provider fixture varies the observed Definition version and the active authority. |
| `ObserveSettlement`, `ConfirmSettlement` | `verifyRepairSettlement` reads Drive and the mount again, checks authority and compares the Drive-only digest with the audited observation. Apply appends verification and completion only after this read. Completed replay reports its status without appending. The executor fixture checks late Drive or mounted changes and exact completed journal bytes. |

## Bounds

One module, one plan, one representative recovery effect and one representative target effect.
Each run chooses apply, resume with recovery still available to perform, or completed replay. It
represents exact plan verification by one Boolean. A read chooses legacy, selected, generated, or
unavailable authority. Unavailable combines unreadable and competing occupancy. Contract
conformance is a separate pass/refusal observation. Digest identity is matching or changed
relative to the audited inventory. The model explores every combination within these bounds.
Preview, exact hashing, operation ordering and reconciliation, recovery internals, per-child
carrier checks, journal durability and ownership mechanics are outside these model bounds.

The effect invariant refers to the latest observation. Drive, the mounted filesystem and the
journal can change after the last read and before the next effect. The model assumes no external
change over that interval and makes no claim of provider-side atomicity. The runtime fixtures are
synthetic and use no live provider or coursework.

## Counterexamples

| Model setting | Shortest failing behavior |
| --- | --- |
| `plan` | `ExactBeforeEffects` fails when recovery follows an inconsistent plan. |
| `authority` | `LegacyBeforeEffects` fails when recovery follows an unsupported authority observation. |
| `drive-binding` | `CompletionUsesAuditedDrive` fails when the final Drive identity differs from the one audited. |
| `mounted-authority` | `CompletionRequiresLegacyMount` fails when final mounted authority is unsupported. |

Use `view.mjs` to display the positive and abstract counterexample traces with the statechart
tool. The [positive chart](chart.mmd) groups refusals and hides terminal stuttering. The four settings vary only the
abstract model. The ordinary compiled fixtures exercise supported behavior and refusal.

The parent seed ownership and control publication records still bind their earlier full proof
revisions. This supplementary model and ordinary runtime evidence supply a separate claim for
repair authority. Renewing either full record requires its own candidate, mapped runtime and
sensitivity evidence. Its active source checks continue to require the recorded bytes.
