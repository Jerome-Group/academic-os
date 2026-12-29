---
name: research-import-binding
description: Verify canonical Research Definition reads and separation of course collections from Research project roots.
---

# Research Definition and course collections

Only the ordinary, closed version-4 JSON Definition authorizes reading Research
controls. The mounted reader checks it again after reading controls and refuses
if it becomes unavailable, invalid or nonordinary, or its digest changes.
Optional meeting notes and shared controls require ordinary, contained,
materialized UTF-8 files. Missing or linked optional files leave absent
controls for conformance checks.
Import routing requires the configured Research target and its declared course
ID to match the private collection. Filing checks receipts within that routed
course. The binding grants no project-root
`NTULearn` directory. A local directory requires classification. A file,
symlink or other entry of that name fails the root placement rule.

## Run

Build through [verify](../verify/SKILL.md) in owned external storage, then run:

```sh
node --test dist/test/mounted/research-project-authority.test.js \
  dist/test/conformance/validate-research-project-definition.test.js \
  dist/test/conformance/plan-research-project-conformance.test.js \
  dist/test/cli/research-project-cli.test.js \
  dist/test/cli/imports-preflight-cli.test.js \
  dist/test/cli/imports-file-cli.test.js \
  dist/test/cli/research-filing-cli.test.js \
  dist/test/skills/research-project-boundary.test.js
```

The fixtures exercise rejected canonical paths, an unchanged read, Definition
disappearance, redirection and digest change, root entry kinds with a bound Definition,
seed and audit without a project-root mirror, and verified original and
explicitly equivalent Research receipts. They use synthetic mounts. The copied
router fixtures check the standard candidate list, named local lookup, and the
current standard and local project roots. They refuse distinct named matches,
linked controls and competing Module authority. Only the selected standard
project's Definition establishes its identity and scope on the current-root
path. The standard chat packet admits an ordinary closed version-4 Definition
whose declared folder matches the selected root before reading the Profile or
router. It rereads the observed controls before returning them, and scopes the
procedure only on an exact stock match. Both scopes include the shared practice
boundaries. The fixture verifies refusal for malformed, duplicate-key, wrong-folder
and linked controls, and covers the edited-router and edited-procedure fallbacks.
The live router and agent compare the exact Profile and Definition for agreement
on project scope.

Replace the optional control reader with a permissive pathname and UTF-8
read in an owned compiled copy. Require the linked-control and malformed
UTF-8 fixtures to fail, then restore and rerun.

Run the repository's formal verifier for [coverage.json](coverage.json).
To regenerate [chart.mmd](chart.mmd), run the Pstack statechart command in
owned external scratch. Set `STATECHART` to the installed skill's `scripts/statechart`:

```sh
"$STATECHART" ImportBinding.tla --config normal.cfg --view view.mjs --out CHART_DIR
```

| Config | Expected result |
| --- | --- |
| `normal.cfg` | 20 reachable states, no violations |
| `ignore-binding.cfg` | `RoutedCourseMatchesDefinition` |
| `ignore-closing-kind.cfg` | `ReturnedControlsRequireStableAuthority` |
| `ignore-closing-digest.cfg` | `ReturnedControlsRequireStableAuthority` |

## Source and bounds

`ReadDefinition` and `RecheckDefinition` model the two calls to
`readResearchProjectAuthority` and the digest comparison in
`readResearchProjectControls`. `ReadControls` abstracts successful
intermediate reads. `ClassifyRoot` models the `NTULearn` case of
`rootPlacementFindings` in `planResearchProjectConformance`, with one
root entry. The other root entries are conformant. `ResolveOwner` models the
identity and course ID gate in `imports/targets.ts`, assuming the inventory
and private binding already agree. `fileResearch` checks one edition,
preserves edits and resumes a copy whose register update was interrupted.
Require `ignore-citation.cfg` to violate `RegisteredRequiresReceipt`.
Replay the exchange and compare the copy, prior citations and Task bytes.
The chart omits terminal stutter.

The model covers one mounted read and root audit, or one routing decision. It abstracts JSON
parsing, Definition and inventory reads, identity diagnostics and hashing.
It cannot observe a change restored before the reread. It excludes races
between metadata and byte reads, stability of other files, receipt validation, and live importer
or course collection behavior. The copied router fixtures exercise the shell
entry point and scoped paths. The model does not simulate agent route selection.
Refresh the source bindings after covered changes.
