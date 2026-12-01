---
name: module-verification-structure
description: Verify synthetic Module compilation, admitted input identity, release binding, and the extracted kit doctor and drive.
---

# Module verification structure

Run the [Module verification workflow](../verify/features/module-verification.md)
against a built distribution. The structural check requires Node 24. Compare two
compilations after reordering the packet. Verify the runner against the
independently retained release anchor before invoking it. Verify the emitted
doctor outside the checkout using the retained manifest digest. Keep expected fixture authority
outside the request. Install the fixed runtime, fixture and run owner inside the
export's verification directory before driving the shared runner.

Run pstack `statechart` with `StructuralKit.tla`, `normal.cfg` and `view.mjs`.
Compare `chart.mmd` and require all invariants plus deadlock checking to pass.
The caller-fixture control must violate `KitRequiresInstalledFixture`.
The changed-kit control must violate `HealthyRequiresMatchingKit`.
The absent-drive-authority control must violate
`DriveRequiresInstalledAuthority`.

| Model action | Product check |
| --- | --- |
| Observe inputs | `AcceptedSyntheticFixtureOwner.authorize` checks installed fixture identity. `VerificationModule.fromParsedPacket` rejects competing selectors. |
| Compile | `compileModuleVerification` binds the installed release, emitted plan, runtime and files. |
| Inspect the export | The portable doctor compares emitted bytes with the separately retained compilation digest. |
| Drive the export | The portable drive binds the run packet's kit digest to the inspected export and uses the shared runner's independent admission. |

The model tracks one fixture, one release and one extracted kit. It represents
each exact binding by an equality class. Compiled fixtures check physical bytes,
deterministic ordering and refusal across public entrypoints. A passed structure
check establishes kit integrity. Read back the run proof and the process
settlement separately. Correctness of review and candidate readiness require
their own evidence.
