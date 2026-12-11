# Teaching and cheatsheet releases

Agents locate declared learning materials and use the shipped cheatsheet runtime to prepare, audit, fit, verify and package a release.

## Sub-features

- [Learning-material availability](../../learning-material-availability/SKILL.md) checks Source Map gaps,
  observed file kinds and the distinction between missing and incomplete evidence.
- Native exercise selection resolves a module-level Source Map block with explicit multi-unit scope, tutorial pattern and materialized source hashes, without recording coverage or completion.
- Installed router instructions preserve Module and Research-project ownership boundaries.
- The `learn` router also accepts an explicit absolute personal teaching-folder path with existing materialized controls.
- The copied `learn` reader opens the exact selected Source Map and its ordered units on macOS.
  Valid legacy authority also yields ordered units.
- The pinned Teaching Procedure prepares and opens the complete Final Review artifacts before the 30-minute discussion. Its authored checks assert the ordering and the handoff from question-level Learning evidence to cheatsheet selection. The Tasks and Operations journey verifies resolution and exact closeout.
- Worked-solution checks cover the assignment route and the shared standard for tutorial, assignment, past-paper and Final Review writeups. Compile the seeded solution template and compare a synthetic multi-part question in the PDF against its issued source. Inspect the complete working and added explanation separately.
- Cheatsheet preparation qualifies source manifests and coverage.
- Release verification and packaging preserve bytes and expose incomplete semantic review.

## How to get to it (user POV)

Use `learning materials`, `learning exercise --root <module-root> --target <block> --json`, or the captured index's cheatsheet operations.
The `learn`, `cheatsheet` and `research-project` routers remain user-invoked. Verification does not start a teaching session.

## Driving it with the compiled CLI

Preconditions: the parent skill's build and fresh doctor succeeded. TeX, `kpsewhich` and Poppler executables, including `pdftocairo`, are installed.

```sh
npm run cheatsheet-runtime:check > "$aos_proof/teaching-runtime-check.txt" 2>&1
node dist/src/cli.js capabilities verify --workflow teaching --json --log "$aos_proof/teaching.json"
```

Require both the synthetic workflow and cheatsheet journey to pass.
For the copied `learn` route, require `npm run learn-runtime:check` and
`node --test dist/test/skills/learn-source-map.test.js dist/test/skills/learn-boundary.test.js`
on macOS. The fixture copies the shipped directory, removes developer tools from PATH, and invokes
the documented reader from a separate directory. Check selected and legacy unit order, exact
digests, unsupported and changed authority, retained YAML refusal, and untouched fixture inputs.
The selected success case retains older pins that name the Academic OS CLI for this read.
The authority-change fixture replaces one selector while the generated reader opens its selected
records. See the [copied Source Map proof](../../module-record-migration/SKILL.md#copied-source-map-readback).
Learning-material tests and preparation API/shipped-helper fixtures assert Source Map order, including numeric keys.
The isolated shipped helper test binds a complete canonical generation and its mapped source bytes.
It preserves typed unknown assessment facts and refuses mismatched control bytes, mixed authority
and identity-only generations even when retained legacy controls are present.
Require the same-head readback tests to refuse overwritten or removed selected and bound materialized
inputs after scanning mapped sources. An unrelated unreadable directory remains an inventory gap.
The router test checks that create/revise reach this scoped preparation step and existing-release
checks start from the manifest. See the [canonical readback model](../../module-record-migration/SKILL.md#canonical-cheatsheet-preparation).
Portable-build fixtures reject host-local inputs and caller search-path dependencies and ignore user latexmk configuration; recorded inputs remain bound to the release and trusted TeX distribution.
CLI journeys assert gap reporting, human/JSON output, read-only behavior, sibling retention and symlink refusal.
Source Map assertions preserve accepted legacy paths. The exercise CLI journey selects a cross-unit review block and refuses unknown units, unavailable, linked or empty sources. Its output names `units`, never an invented single governing `unit`.
Native selection needs no generated candidate or configuration file; generated `module activity` keeps its separate control-evidence boundary.
The subprocess journey invokes the shipped cheatsheet runtime through preparation, audit, fitting, verification and review packaging.
It checks the selected Source Map path and digest, the mapped notice digest and an unmapped annotated lecture.
It audits the JSON manifest and checks its exact bytes in the review package.
Historical controls verify and package a flowing 8 pt open-book guide and reject an exact two-page dense sheet with underfilled columns.
The compiled manifest fixture also verifies and packages an exact canonical template through the current CLI defaults.
Compile the dense template emitted by the shipped CLI. Require two A4 pages with four filled
columns, a visible semantic legend on both pages, repeated color-backed section bars and
column-aligned entry and exit cues. Inspect both pages and compare the fixture's measured bounds.
Check that each legend color occurs below the guides on both specimen pages. Find the tutorial
badges, printed question and solution, proof moves, checks and answers. Require inline native math.
It checks stale sources, interrupted authoring, staged regeneration, explicit reference presentation, frozen mathematics preservation and package retries.
Run the helper doctor through the same executable discovery as verify/package-review.
The navigation fixture compiles the complete shared specimen and checks all eight actual column starts
against the printed orientation/continuation guides; full-page and enlarged-column review remains separate.
Require retained build identity, AUX/log, visible-font XML, full XML including hidden/off-page text and page renders
from a fresh module-relative evidence directory. Every inspected artifact must name the current
TeX/PDF hash; inspect a targeted mutation's actual semantic failure, restore, then require a pass.
The semantic-interface fixture compiles nested breakable blocks, typed example/exercise references,
run-in proof stages, configurable navigation and native body sizes without blank paragraphs.
The shared emphasis fixture reads text and vector graphics from compiled color and monochrome PDFs.
It checks bold/ink assignments, statement/proof/solution underlines, equivalent solution labels and
boxed results at native 4 pt. For second-pass procedure changes and mutation replay, use
[Cheatsheet review](../../cheatsheet-review/SKILL.md).
A package CLI fixture checks exact 16 MiB binary source bytes and provenance.
Publication function tests check partial evidence and preservation of concurrent bytes.

Native cross-unit exercise selection uses `learning exercise --root <module-root> --target <block>
--json`. It validates the Source Map, exact unit references, ordinary materialized source files
and SHA-256 bytes, and returns the tutorial pattern without writing coverage. Its CLI regression
is `test/cli/learning-exercise-cli.test.ts`; generated `module activity` remains a distinct surface.

## Gotchas

Fit observations distinguish measured, manual and unknown evidence; fixture inputs remain synthetic.
Source enumeration, prior-content preservation, mathematical sufficiency, selected proof checks,
layout and portability are separate verdicts. Reviewers independently read sources and inspect every
full page plus enlarged columns at the frozen PDF hash. A count, keyword hit or label is not that review.
Installed rollout proof requires per-host file hashes, finder/schema, client catalog and an installed
runtime synthetic journey. A repository-only journey or a schema response cannot establish those.
Do not overwrite module-editable TeX while refreshing pinned procedures.
Compilation and source hashes do not establish mathematical correctness or acceptable rendered pages.
The journey intentionally leaves semantic review unreviewed. Preserve that result.
Router document assertions do not measure the quality of a model-led teaching session.
The personal teaching-folder route has router-text and installed Source Map reader assertions.
An interactive Teaching session and live Module adoption require separate evidence.
Router finder execution assertions require macOS and skip on other platforms.
Missing TeX, `kpsewhich` or Poppler prevents release verification. Record the attempted command and missing executable.

Learning materials accepts legacy or selected JSON controls. Selected reports name the selector
and Source Map path/digest, or explicit absence, and preserve ordered unit declarations. Retained
YAML does not fill a selected role; corrupt selection and unsupported native authorities remain
Module-scoped failures. Follow the learning-material-availability authority chart and compiled CLI case.
