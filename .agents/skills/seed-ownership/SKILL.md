---
name: seed-ownership
description: Check seed, repair journal, and curation register ownership after changes to their mutation callbacks, identity keys, persistence, cleanup, or interruption recovery.
---

# Check seed ownership

New Module seed publication places the selected JSON authority after all four immutable
record payloads. Run `node --test dist/test/cli/seed-cli.test.js` for preview, publication,
legacy recovery and exact selector readback. Require an empty ordered Source Map, an
unbound empty Task Register, an empty Textbook Register and the approved Definition.
Check that the published tree has no legacy Module Admin YAML paths.

A seed writes through proved directory identities and deletes only unchanged artifacts its journal proves it created.
Otherwise a retry can write outside its approved folder or delete unrelated academic bytes.
Curation commands retain every confirmed register append while cooperating writers share one canonical owner.

Current guarded evidence is under `guardedRun` in `coverage.json`. The top-level revision retains the historical proof.

## Run

Use Node 24 or later, installed repository dependencies, and Java 21.
Set `JAVA` if the Java 21 executable is not `java`.
On this Mac, it is `/opt/homebrew/opt/openjdk@21/bin/java`.
The runner reads its vendored standalone TLC artifact offline and verifies its exact SHA-256.
`TLA2TOOLS_JAR` may select another copy of those same bytes; other versions refuse.
[`vendor/README.md`](vendor/README.md) records the exact prerelease provenance and upgrade boundary.

From the repository root, run:

```sh
npm run seed-ownership:check
```

Read the printed `results.json` and each failed child log.
Require outcome `passed`, four positive models, seven broken-model counterexamples, and both residual counterexamples.
Also require both positive curation configurations and all four curation counterexamples.
Require four protocol prerequisites, 34 filesystem schedules, all selected journal protocol tests with no skips, and the repair provider probe.
Require ten curation CLI schedules, including actual register and journal readback and zero surviving child PIDs.
Require the guarded fault fixtures to verify foreign-artifact preservation, losing-owner refusal,
zero competing repair provider calls, and retained Curation journal and register bytes.
`model-only` is a partial result. Read `results.json` even when the command exits successfully.
The runner retains checked source hashes, fixture journals, and TLC traces in a fresh OS temporary directory.
It uses synthetic Module and Research-project folders only.

To diagnose native TLC and Java temporary writes in the repository repair sandbox, build the repository and set `JAVA` if needed.
The diagnostic loads the compiled production sandbox policy. Then run:

```sh
node .agents/skills/seed-ownership/java-temp-probe.mjs
```

The probe uses the actual repository sandbox arguments and retains a fresh owned sibling fixture.
It requires default and outside-temp extraction refusals, owned-temp TLC execution, and all 19 runner model outcomes.
It also requires native Java outside-write, TCP listener and outbound connection refusals, and zero surviving child PIDs.
Its runner result remains `model-only`; passing this diagnostic does not complete the formal runtime gate.
The former 1.7.4 RMI listener refusal remains historical blocked evidence and is not a successful model run.
The diagnostic uses the Java source launcher, so it requires the Java 21 JDK.

For tool admission and manifest-neighbor controls, the JDK's `javac` and `jar` must accompany `JAVA`.
Run `node --test .agents/skills/seed-ownership/tlc-toolchain.test.mjs`.
Set `TLC_OLD_JAR` to an existing 1.7.4 artifact to include its real pre-model refusal alongside changed-byte refusal.

## Read the claim

[The coverage record](coverage.md) maps actions to source and states the model bounds and environment assumptions.
[The machine record](coverage.json) binds the active guarded sources and gives the historical proof its own revision.
[Curation coverage](curation-coverage.md) maps its distinct append order, identity key, bounds, and exclusions.
[Direct repair authority](repair-authority/coverage.md) checks saved-plan identity, observed authority, and final settlement in a separate bounded model.
The ordinary run compares exact source bytes, so a squash merge does not require the original product commit object.
Read every TLA+ result with pstack `statechart`, including its shortest paths and real-code replay.
The [seed publication chart](chart.mmd) shows durable claim, staging, publication, readback and cleanup.
Use `SeedPublicationBoundary.tla`, `chart.cfg` and `seed-chart-view.mjs` with the same pinned checker.
`chart-skip-claim.cfg` must violate `ClaimBeforeStageEffect` by writing before a recorded claim.
This chart reduces one operation to its lifecycle. The full configurations and compiled probes below
drive interruption, competing owners and the individual filesystem barriers.
Record its tool identity separately. Its interpretation does not replace the pinned runner gate.
TLC checks bounded models. Guarded compiled schedules exercise the corresponding TypeScript
behavior with interruption, foreign objects and competing owner attempts. Historical source
experiments describe only the revisions in their retained records.

The filesystem model assumes one journal owner and path substitutions between guarded operations.
Filesystem observation, creation, writes, syncs, journal persistence, and deletion remain separate actions.
The syscall-swap and concurrent-writer configurations must fail with their named counterexamples.
The uncontrolled-writer counterexample describes a missing owner, rather than the guarded public apply path.
The separate owner model checks two processes sharing one journal and two processes using independent journals.
Its kernel exclusion and process-death release are premises connected to compiled process tests, not proofs of SQLite or the operating system.

## Maintain

1. Retain the current guarded command result and diff covered files from `guardedRun.productRevision`.
2. Read each intervening commit and find any moved function or new writer of the same journal or roots.
3. Classify changes as unchanged applicability, model drift, an intended promise change or a product bug.
4. Update model actions from source. Keep filesystem awaits distinct and state bounds and exclusions.
5. Replay failures against source. Check model counterexamples and exact runtime refusal, retry and readback.
6. Record each outcome and advance `guardedRun` after the exact candidate passes. Keep the historical proof at its recorded revision.

For a separate checkout, `--product-root` selects the exact committed product source while keeping these verification files.
`--evidence-parent` selects an existing parent beneath an OS temporary directory.
The normal command rejects covered-source drift and uncommitted changes.
During maintenance, `--candidate-revision <full-product-HEAD>` runs a clean candidate and captures `sourceHashes` without changing the record.
After the candidate passes and the source mapping agrees, record its revision and exact hashes under
`guardedRun`. Commit verification separately, then run the ordinary command from the clean checkout.

For #718's two repair caller bindings, follow [parent ownership applicability](repair-authority/coverage.md#parent-ownership-applicability).
Retain scoped applicability evidence and its exact product revision.
