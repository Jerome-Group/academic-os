---
name: research-import-binding
description: Verify canonical Research Definition reads and separation of course collections from Research project roots.
---

# Research Definition and course collections

Only the ordinary, closed version-4 JSON Definition authorizes reading Research
controls. The mounted reader checks it again after reading controls and refuses
if it becomes unavailable, invalid or nonordinary, or its digest changes.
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
  dist/test/cli/imports-file-cli.test.js
```

The fixtures exercise rejected canonical paths, an unchanged read, Definition
disappearance, redirection and digest change, root entry kinds with a bound Definition,
seed and audit without a project-root mirror, and verified original and
explicitly equivalent Research receipts. They use synthetic mounts.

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
and private binding already agree. `checkResearch` in `curation/file.ts` uses
that routed course to check receipts. The chart omits terminal stutter.

The model covers one mounted read and root audit, or one routing decision. It abstracts JSON
parsing, Definition and inventory reads, identity diagnostics and hashing.
It cannot observe a change restored before the reread. It excludes races
between metadata and byte reads, stability of other files, receipt validation, and live importer
or course collection behavior. Refresh the source bindings after covered
changes.
