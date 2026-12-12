# Generated control publication

Use the index's `controls` actions to publish and read immutable Module generations.
Use the installed procedures below for fixed external catalog roles.

## Drive

Follow the parent launch and doctor steps. Use private Darwin fixtures on a supported
local filesystem. Run the publication profile for owner, native, and package changes.

```sh
bin/academic-os capabilities check --profile publication --json --log "$aos_proof/publication.json"
```

For publisher protocol changes, also run the `publication-formal` profile on a clean
committed checkout. Allow up to 60 minutes and inspect the original nested model
logs, source bindings, guarded runtime schedules, and teardown. Run seed proof
separately. [Control publication skill](../../control-publication/SKILL.md)

## Evidence

Retain the printed native and publication fixture paths. Compare current B and
pinned A through the extracted standalone reader. Retry A and compare its original
receipt and the unchanged ledger bytes. For acquisition, independently compare
source and admitted copy representation, and read back the sealed owner relation.
Use the guarded interruption fixture to check parent sync evidence. It does not
simulate power loss. Inspect sidecar metadata without opening SQLite sidecars.
Preserve links without following them.

The fixture uses fixed synthetic owners and trusted installed bootstrap bytes.
Account, filesystem, and cooperating-writer premises remain runtime obligations.
The scan and journal bounds do not establish lifetime memory or disk headroom.
A passing runtime profile supplies fixture evidence. Use the formal profile and
independent review for the other claims.

## External catalog preflight

Package the ordinary release in a separate installer-owned APFS location using
`npm run controls-publication:standalone -- <empty-installation> --catalog-probe-enrollment <private-file>`.
Keep catalog, runtime, checkout, and enrollment file disjoint. Bind installer-observed
paths (`runtime`, `catalog`, `mount`, `backingMount`, `image`) and lowercase
`host`, `account`, `volume`, and `backingVolume` UUIDs in the version 1 enrollment.
Run `node <installation>/publication.mjs inspect-external-catalog` twice.
Read back the same release digest and empty catalog, and require refusal after
replacing the catalog with an equally empty object. Restore the owned fixture.
[Preflight model](../../control-publication/ExternalCatalogPreflight.tla)

## External catalog bootstrap

After the exact empty probe, provision an empty 0600 ledger, empty 0700 namespace,
and the standard zero-byte SQLite sidecar under the private 0700 catalog. Retain
device, inode, and birth evidence. Build a distinct `--catalog-bootstrap-plan-enrollment`
package and run `plan-external-catalog-bootstrap` through `publication.mjs`.
Bind the exact starter and metadata digests in a separate
`--catalog-bootstrap-enrollment` package. Run `bootstrap-external-catalog` on the
owned fixture only. Interrupt after the first durable row, then verify same-object
recovery, byte-identical replay, and zero effects after replacement.
[Bootstrap model](../../control-publication/ExternalCatalogBootstrap.tla)

## Enrolled source policy and admission

Use the same bootstrapped catalog and a separately enrolled package for each role.
Run `plan-enrolled-source-policy` and `install-enrolled-source-policy` through
`host-deployment.mjs`. Use `--catalog-policy-plan-enrollment` for observation and
`--catalog-policy-enrollment` with the captured registration and source slot.
Compare unchanged bootstrap ledger bytes after planning. On replay, compare the selected policy and registration.
Run `plan-enrolled-native-source`, then `acquire-enrolled-native-source` and
`inspect-enrolled-native-source` through `publication.mjs`. Use `--catalog-acquisition-plan-enrollment`
with the exact initial policy prefix and `--catalog-acquisition-enrollment` with
the representation seal from the plan. Require no staged copy after planning.
Check unchanged state on stale-prefix and changed-source refusals.
[Source-admission chart](../../control-publication/external-catalog-source-admission-chart.mmd)

## Enrolled generated candidate

Use `--catalog-genesis-enrollment` after immutable source admission. Bind the
source admission and receipt, exact ledger digest and event count, fixed request,
and exact generated identity. Run `plan-enrolled-generated-candidate`,
`create-enrolled-generated-candidate`, and `inspect-enrolled-generated-candidate`
through the enrolled `publication.mjs` package. Interrupt the synthetic create
after reservation, then verify the same scaffold and owning records on retry.
An occupied unclaimed candidate or stale prefix must refuse before effects.
[Enrolled genesis chart](../../control-publication/external-catalog-generated-genesis-chart.mmd)

## Initial generated Contract 9 publication

Supply a complete `urn:academic-os:publication-bundle:2` with `schemaVersion: 2`
to `publish-generation --expect-absent` on an admitted generated candidate.
Read the exact `module-head:2`, `control-generation:2`, and selected controls
through the current and pinned package readers. Compare a cold retry's original
receipt and the unchanged ledger.
[Guarded genesis fixture](../../../../test/controls-publication/contract9-generated-genesis.test.ts)

## Owned native retained Evidence

Use `urn:academic-os:publication-bundle:3` with `publish-generation --expect-absent`.
Bind the native candidate, exact receipt, sealed member ordinal, raw path, length,
and SHA-256. Use a sealed 0700 directory chain and one-link regular 0600 member
owned by the effective UID. The owner resolves and retains the file at its
immutable hash path. Named placement has a separate approval route.
Check a substituted member refuses and exact retry settles from retained bytes.
[Guarded Evidence fixture](../../../../test/controls-publication/contract9-native-evidence.test.ts)

## Named placement and Contract 9

Run `controls prepare-named-placement` against the admitted private source and
generated target. Bind the archive template digest and exact operation. Submit
the frozen packet and installed signer's approval through `apply-named-placement`.
Use `retry-named-placement` for the same request and `inspect-named-placement`
with the exact settlement digest. Use `--subtree` for grouped vacant paths.
Source files must have a sealed mode of 0600 or 0644. A sealed 0755 ancestor needs
zero flags and an empty ACL. Preserve the donor's original receipt and metadata.

Use `--source-metadata` on inspection for the archived donor metadata only.
Use `--preserve-paired-source-metadata` only for a sealed quarantine and last-use pair
and repeat the option on retry. Upgrade readers before the first paired placement.
Read back the same stage identity after interruption and both attributes after
promotion. [Paired writer fixture](../../../../test/controls-publication/native-named-placement-paired-writer.test.ts)

Send `urn:academic-os:publication-bundle:4` to `publish-generation --expect-absent`
when named settlements exist. Bind each settled request and digest. Start with
empty Artifact and Source arrays for owner-derived records. Compare the selected
graph and replay, and require refusal after a settlement or placed file changes.
[Named placement fixture](../../../../test/controls-publication/native-named-placement-preparation.test.ts)

## Enrolled named placement

Use a separate `--catalog-named-placement-enrollment` package. Pin the catalog,
admission, candidate, exact ledger prefix, template, approval directory, and ordered
groups. Inspect with `inspect-enrolled-named-placement --group <1-6>` before
the group begins. If the owner reports busy, repeat after the active operation.
Prepare through
`publication.mjs prepare-enrolled-named-placement --group <1-6>`. Read back
the exact donor paths, operation digests, and destination before depositing the
matching signature. Run `apply-enrolled-named-placement` with the same group.
Interrupt after durable intent on a synthetic catalog,
and use `retry-enrolled-named-placement` for the same group.
Compare the settlement, physical readback, and ledger, with the head still absent.

## Enrolled initial Contract 9 publication

For the installed fixture, set `ACADEMIC_OS_ENROLLED_PUBLICATION_FIXTURE_PARENT` to
an existing private directory on the verified external-backed APFS image.
Use a Darwin Node build linked to shared SQLite. Run
`node --test dist/test/controls-publication/enrolled-contract9.test.js`.
A skipped case provides no installed-role evidence.

Use `--catalog-publication-enrollment` for the fixed bundle, catalog, candidate,
and settled ordered groups. Run `publication.mjs inspect-enrolled-contract9-generation`
before `publish-enrolled-contract9-generation`. In an owned installed fixture,
compare the selected graph, receipt, and unchanged placement prefix. Cold retry
must preserve the result and bytes. Require an unrelated catalog suffix to refuse
without effects. The mapped missing-enrollment test establishes that refusal
only. Run success and suffix checks against a separately enrolled catalog before
claiming that coverage.
