---
name: research-import-binding
description: Verify Research-project optional NTULearn mirror ownership after Definition, inventory or importer-binding changes.
---

# Research import binding

A project-root `NTULearn/` mirror requires a valid closed v4 Definition, the exact configured
project identity and an ordinary directory. Both generic and URECA profiles use the same binding.
An absent mirror permits seeding before the first sync. Retained v3 controls remain readable
with their unbound semantics.

## Run

Build through [verify](../verify/SKILL.md) in owned external storage, then run:

```sh
node --test dist/test/conformance/validate-research-project-definition.test.js dist/test/conformance/plan-research-project-conformance.test.js dist/test/mounted/research-project-authority.test.js dist/test/skills/research-project-boundary.test.js dist/test/cli/research-project-cli.test.js
```

Require both profiles to seed a bound v4 project while its mirror is absent, audit an ordinary
mirror and preserve its imported payload and Definition bytes. File and symlink replacements,
undeclared roots, malformed IDs, open mappings, v3 bindings and wrong configured identity must
refuse. The CLI uses synthetic mounts and proves structural admission only.

Run pstack `/statechart`
with `ImportBinding.tla`, `normal.cfg` and `view.mjs` in owned external scratch. Compare
[chart.mmd](chart.mmd). `ignore-binding.cfg` must violate `MirrorRequiresBinding` and
`ignore-kind.cfg` must violate `MirrorRequiresDirectory`.

In an owned compiled copy, bypass the Definition gate in `planResearchProjectConformance`.
The undeclared mirror assertion must fail. Restore it, then replace the ordinary-directory check
with unconditional acceptance. The declared-file assertion must fail. Restore the product and
rerun the positive fixtures. Retain the failed assertion disagreement and restored pass.

## JSON authority

Canonical `10 Project Definition.json` selects all five named JSON controls. Present invalid or
nonordinary JSON authority fails closed. Staged JSON registers keep YAML selected until the
Definition cutover. Mixed active filenames produce structural drift while consumers read their
selected authority. The controls reader compares Definition kind and digest again before return.
The router discovers both families and uses the same precedence. A v4 Definition stored at the
legacy YAML path fails selected-format validation and grants no mirror. V3 flow YAML and JSON text
remain legacy records. The v3 seed uses contractVersion 3 and exact versioned compatibility
bodies from `seed-templates/research-project-v3/`, preserving the prior persisted plan digest.
The compiled v3 resume journey interrupts publication, resumes through the public CLI and
repeats without rewriting metadata. Its independent baseline digest comes from the pre-v4 compiler.

Run `AuthoritySelection.tla` with `authority.cfg` and `authority-view.mjs`, then compare
[authority-chart.mmd](authority-chart.mmd). `fallback-invalid.cfg` must violate
`InvalidNeverFallsBack`; `select-staged.cfg` must violate `StagingDoesNotSelect`.
The mounted authority fixture checks actual precedence, exact source/digest readback, strict JSON
refusals and retained legacy bytes. In an owned compiled copy, force legacy selection even with a
canonical Definition present. Its expected JSON authority assertion must fail. Restore and rerun.

## Source and bounds

| Model step | Product boundary |
| --- | --- |
| ReadDefinition | `validateResearchProjectDefinition` validates the closed shape, canonical course ID and configured identity. `readResearchProjectNtulearnCourseId` returns only a validated binding. |
| ObserveMirror | Mounted inventory supplies the exact `NTULearn` entry and kind. |
| Settle | `importMirrorFinding` requires the binding and ordinary directory. Root placement admits that declared name only. |

The import model covers six Definition outcomes and four mirror states for one audit. It abstracts
JSON/YAML parsing, filesystem enumeration and byte hashing. The authority model bounds three
canonical Definition states and one staged-register Boolean. It abstracts interrupted publication
and reports no crash durability or shared-owner guarantee. Compiled tests exercise those validators
and the public seed/audit CLI. It proves no importer configuration parity, authenticated provider
freshness, content completeness, curation or concurrent-write safety. Live verification compares
the private importer course ID and exact destination, then reads its inventory and receipts.

Refresh [coverage.json](coverage.json), this model and its chart with covered source changes.
