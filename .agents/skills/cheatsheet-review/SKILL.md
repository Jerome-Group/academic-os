---
name: cheatsheet-review
description: Verify changes to cheatsheet semantic emphasis, the second-pass review procedure or exact reviewed-PDF binding.
---

# Cheatsheet review

A revised PDF needs its own source and print checks. A lost underline can make a proof or solution
hard to find. An older review can certify the wrong sheet.

## Run

Use the project [verify skill](../verify/SKILL.md) for prerequisites and evidence. Run from the
repository root after building, with an owned temporary directory.

```sh
node --test dist/test/cheatsheet/{semantic-emphasis,manifest-coverage-fit}.test.js
```

Copy this directory's `CheatsheetReview.tla`, `CheatsheetReview.cfg` and `view.mjs` into owned
scratch. Use pstack `/statechart` to check and read the model with the repository's pinned TLC
and Java 21. Read the pinned tool identity from [seed ownership](../seed-ownership/SKILL.md).
Require both invariants and deadlock checking to pass. Retain the report and shortest paths.
Compare the output with [chart.mmd](chart.mmd).

## Coverage and mutations

- `CurrentChecks` models the source, fit, isolated build and two print passes in the pinned
  Cheatsheet Procedure. It tracks two PDF revisions, five observations after freeze, and one edit
  before or after freeze. An edit clears the observations. Set `SkipGrayscale = TRUE` in scratch
  to see acceptance succeed without the grayscale pass. Replay the missing-cue risk by replacing the
  shared preamble's `\uline{#2}` with `#2` in a scratch copy of the fixture layout. The compiled
  PDF fixture must fail on the statement underline even though the label remains bold.
- `ExactReviewedPdf` models `parseCheatsheetManifest` rejecting a passed review whose digest
  differs from the release digest. Set `AcceptStaleReview = TRUE` in a scratch config to see a
  delayed review of the first PDF accepted for the second. The manifest fixture enumerates both
  digests in both roles. Removing the exact-digest guard in scratch must make that fixture fail.

Restore the scratch inputs and rerun. The model checks the procedure's ordering and the parser's
digest rule within its bound. The parser cannot tell whether someone carried out a visual or
mathematical review. The compiled 4 pt fixtures check selective ink, priority underlines, short and
full highlights, whole statement labels, bold and underlined key terms, body cues in a worked
solution and proof, and text bounds in color and grayscale.
On a final, compare the highlight ranking with the past-paper evidence and the printed working
with its cited marking or teaching source. Check the rendered fills for stripes or seams.
Exercise the portable verifier with a missing explanation cue, a number-only highlight and a
color release with one grayscale page. Then inspect the actual module PDF by column and
continuation for body cues, labels and emphasis on the reviewed digest.

## Portable release boundary

Run the compiled `layout-evidence` and `portable-release` suites. The verifier
requires embedded fonts in both PDFs and a complete sequential render inventory
for each PDF. Read retained renders against the digests observed before copying.
The negative controls keep the real rebuild and remove page renders or report
an unembedded font in the released PDF.

## Source binding

Compare the Git blobs in [coverage.json](coverage.json) when you change the named surfaces. Update the binding only
after checking the new procedure, implementation and suites together.

## Manifest format boundary

After building the helper, run `node --test dist/test/cheatsheet/{manifest-json,authoring-evidence,authoring-package}.test.js`.
Require one exact JSON path, unique keys, fractional layout values and refusal of competing
manifests. Run the current template through default `verify` and `package-review`. Compare the packaged
manifest and construction inputs with their exact source bytes and verify the published
checksum ledger. Rebuild the package using its documented command and compare the PDF
text and render with the original.

Run `node --test dist/test/cheatsheet/prepare.test.js` to exercise the copied helper,
including refusal of invalid Definition evidence dates. Require historical-reference availability
and unknown assessment weight advisories to leave context discovery open. Require an unknown
permission or an unavailable file also mapped as a tutorial source to block it.
Run `node scripts/synthetic-cheatsheet-journey.mjs` to check preparation from a seeded Module,
the Source Map path and digest, the issued source and the exact manifest hash. The older layouts
exercise `--template historical` with the same JSON reader.

## Published-sheet lookup

Run `node --test dist/test/cheatsheet/locate.test.js`. The copied helper reads a two-page
release with distinct columns. Require a rounded origin to resolve to column
one and a phrase crossing two columns to miss. Check that the rendered passage
retains the heading, conditions and formula in its column, including with a
digest-only PDF. Check that repeated gutter evidence isolates a dense historical
sheet without asserting column numbers. On the sparse page require a cross-gutter
phrase to miss. Check the displayed dimensions, position and legibility of the
rotated passage. Replay a repeated label, an absent decision phrase and a wrong
PDF digest. Compare the release and manifest bytes after all calls. Read the
rendered passage to assess the printed method.

## Dense layout

Run the compiled `canonical-template` suite. Compile the issued dense source and require physical
four-column occupancy, the semantic legend and its painted backgrounds, full-width section bars,
and four entry and four exit cues on both A4 pages. Remove a legend or change a section color
in an owned copy. Require the exact template gate to refuse it. Inspect the two rendered pages
against the approved references and keep the rendered pages and exact source together.
Check the actual body fills for each legend swatch and inspect the tutorial badges and worked
solutions. The dense fixture refuses explicit display math and exercises consecutive run-in results.
The compiled `blank interior` control preserves filled edges and introduces an unoccupied body
band. Require portable verification to name the page, column and coordinates. Run its paired
non-text ink case to confirm that printed traces can occupy the same text-free band.
