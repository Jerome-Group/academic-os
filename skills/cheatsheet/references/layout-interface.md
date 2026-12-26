# Mathematics-cheatsheet interface

The Module's pinned Cheatsheet procedure owns authoring and review. These are the shared template's
macro signatures; a module-editable preamble may be older or locally adapted. Inspect that copy
before use. A Module-local template may be an immutable source of a frozen release. Keep that copy
and its compatible pair unchanged; use reviewed versioned upstream assets in the new artifact's
staging/support tree instead. Snapshot mutable style inputs before hashing them, then inline required
code into the self-contained release. Adopt an upstream change through the preservation workflow in `docs/machine-setup.md`
of Academic OS; existing release files do not change merely because the shared seed changed.

## Mandatory authoring template

For new/revised artifacts, run `scripts/cheatsheet-tool.mjs template --mode dense` or
`--mode open-book` from the resolved skill directory. Save stdout as the staged authoring TeX;
edit only between `ACADEMIC-OS-CONTENT-BEGIN` and `ACADEMIC-OS-CONTENT-END`. Set the assessment
identity with `SheetSetup` inside that content. The helper emits the complete self-contained
preamble and logo from the skill's `assets/`; the asset lock and helper are checked against the
same seed revision. `mathematics-cheatsheet.tex` remains a showcase, not an authoring starter.

Use `--template canonical` with `audit`, `verify` and `package-review` for new/revised work.
Those gates require the exact locked envelope and reject layout/definition changes in content.
A locked source is checked even without the flag. Use `--template historical` for unchanged historical verification/packaging; this verifies their existing evidence without claiming canonical-template adoption.
Content uses the helper schema's supported command and environment lists. Unknown controls,
style assignments, custom line-break spacing and TeX character-code rewriting are refused.
Use the existing semantic macros for emphasis and standard supported math for formulas.
Every role argument must be one literal role from the palette below. Supported aligned/gathered
environments accept only literal `t`, `c` or `b` positioning; other environment options are refused.
An additional command needs a reviewed policy change; direct TeX style changes are not authoring content.

Both profiles use Latin Modern Roman body, Latin Modern Sans navigation and native math.
`dense` fixes native 4 pt body, 3.75 pt leading and four columns. `open-book` fixes native 8 pt
body, 10 pt leading and two columns. Set matching manifest constraints and the issued page cap;
use `pages: {unlimited: true}` only for unrestricted open-book guides. A conflicting issued
format needs an explicitly reviewed canonical-template revision before release.

Set the assessment identity with `SheetSetup{title={...}}`. The dense envelope prints the
semantic legend on both sides, thin column dividers, and entry and exit guides. Use
`SheetPageGuides{page}{entry1}{entry2}{entry3}{entry4}{exit1}{exit2}{exit3}{exit4}` once per
physical page. Keep cues short and check them against the actual first and last items. The
one-sided route uses the same envelope and the first page of content. Use `SheetColumnBreak`
and `SheetPageBreak` to place deliberate boundaries after fitting.

Begin each issued chapter, lecture or handout with `SourceBlock{id}{title}` in source order.
`Topic[id]{title}` subdivides that source using its actual names or numbering. Put worked
questions under their governing source. Use the mint tutorial/exercise badge with the issued
tutorial, question and part. Keep each proof or solution immediately beside its question.
Use a different grouping only when the assessment
instruction or the Owner explicitly requests it, and record the reason in support.
`SectionGroup{foundations}`, `methods`, `applications` and `review` select one of the template's
fixed section colors without changing the source hierarchy.

Fill every dense column from the first body line to the last. Fit and portable verification
allow 2 mm at either edge for glyph bounds and baseline spacing. Fit also allows at most three
empty baselines between body lines. Measure the body separately from
the printed entry and exit guides. If verification reports a gap, compile the staged TeX and
rebalance substantive material before rerunning verification. Check all eight column transitions
for a two-sided sheet. Keep provenance in support.

## Color and print hierarchy

| Role | Color | Cue that survives grayscale |
|---|---|---|
| Dense source sections and topics | White on fixed section color | Solid column-width band |
| Open-book topics | Navy `#233D57` on white | Bold ruled heading |
| Question markers | Navy `#233D57` | Question badge |
| Selected theorem, condition or result | Cobalt `#0037B3` | Heavier underline under the statement label, bold short condition/result or boxed key formula |
| Method pivot | Green `#006343` | Bold first move |
| Recurring pitfall | Rust `#9C2500` | Bold mistake or exception within the passage |
| Routine statements, proofs, solutions and narrative | Black `#000000` | Existing labels and underlines |

The dense legend decodes the marks in the body. Use each applicable role on the item or
decisive phrase it describes. The open-book profile uses the same semantic roles.

| Highlight role | Background | Ink | Use |
|---|---|---|---|
| `theorem` | Blue `#A7CEFA` | Navy `#15335C` | Short theorem, with hypotheses and conclusion |
| `lemma` | Lilac `#CDBAFA` | Plum `#3D1B58` | Short supporting lemma reused in solutions |
| `proposition` | Peach `#F8C0A7` | Brown `#662600` | Proposition |
| `corollary` | Lime `#D7E9A8` | Olive `#314500` | Corollary |
| `remark` | Slate `#DEE3EB` | Charcoal `#303849` | Remark or source convention |
| `example` | Cyan `#BDE7EE` | Deep cyan `#004457` | Example |
| `exercise` | Mint `#92E5B5` | Dark green `#003B29` | Tutorial question, exercise or prompt label |
| `term` | Gold `#FFD378` | Dark ochre `#453200` | Complete definition label and lookup terms |
| `test` | Periwinkle `#CCD9FB` | Indigo `#30336B` | Past midterm or test identity |
| `paper` | Burgundy `#781742` | White `#FFFFFF` | Past final identity |
| `method` | Teal `#A0E4D3` | Deep teal `#00362D` | Diagnostic cue or decisive move |
| `check` | Apricot `#FFD09B` | Umber `#4D2600` | Sanity check |
| `answer` | Orchid `#F0B7D9` | Deep violet `#4F1643` | Required answer form or conclusion |

Use `\NamedDefinition{2.28}{prime ideal}{...}` for the complete highlighted definition label.
Use `\NamedResult{theorem}{Thm.}{2.29}{Prime quotient}{...}` for the complete named result.
Use inline `$...$` in a running statement. Keep the type, number and name in the label.
The 4 pt profile keeps result labels, proof labels, explanations and formulas in running
text. Use inline fractions and separate long equations into consecutive short inline expressions.
The open-book profile supports displays where the derivation needs them.
Use `HighlightTag` for short additional cues and source IDs. Apply the fixed roles across
assessments and preserve the issued identifiers.

Put color inside each worked solution, proof sketch and substantive explanation. Use
`\KeyTerm{absolute Jacobian}` for bold dark text on yellow, a mint
`\HighlightTag{exercise}{split at the change of bounds}` at the decisive move, or use
`Hypothesis`, `Result` or `KeyFormula` for the condition or result the reader needs to spot.
Use the appropriate roles side by side when they serve different decisions. Inspect those
cues in the body at the final print size, including across continuations. Consider labels
and body cues separately in the review. Reserve `\KeyTerm*{...}` for a term that changes
method choice or is especially important to find quickly.

Keep fills disjoint and check wrapped statements for seams, stripes and edge collisions.
The preamble uses `soul` from the TeX distribution for breakable inline backgrounds.
`PassageHighlight` supplies a solid background for a short inline phrase in dense mode.
Open-book mode also supports a short standalone passage. Mark a method where it determines how to start
or changes the next step. In long reasoning color the decisive phrase and keep ordinary text
on white.

At native 4 pt, check at least 7:1 contrast for accent text against its actual background
in both print modes. Make adjacent paragraphs readable in black so the
few colored items stand out at a glance. Use `KeyFormula` in math mode for a short formula the
Owner needs to retrieve quickly. Keep derivations and repeated formulas in the running text.
Release in color and set `constraints.color: color` in the manifest. Render the same PDF in grayscale
to check that headings, boxes, underlines and weight still guide the reader. Use the rendered proof
for review and the color PDF for release. Report any explicit exam print restriction through the
pinned procedure.

| Macro | Arguments / purpose |
|---|---|
| `Topic[id]{title}` | Stable topic target and heading |
| `NamedDefinition{id}{term}{body}` | Highlighted typed definition label and term, followed by the breakable body |
| `NamedResult{role}{kind}{id}{name}{body}` | Highlighted typed result label and wrapped statement |
| `Statement{kind}{display}{body}` | Named definition/result with an underlined label |
| `FormalStatement{kind}{display}{source}{locator}{body}` | Run-in label and source with optional locator. Open book underlines the label. |
| `Statement*` | Same arguments, with the complete selected claim in cobalt |
| `FormalStatement*` | Open book uses cobalt for the complete claim. Dense keeps the ordinary formal statement styling. |
| `TaggedStatement{role}{kind}{display}{body}` | Short background behind the underlined label. Body stays breakable |
| `HighlightedStatement{role}{kind}{display}{body}` | Open book colors the background of a short statement, including the body. Dense colors only the run-in label. |
| `PassageHighlight{role}{text}` | Short highlighted phrase in dense mode or a short open-book passage |
| `HighlightTag{role}{text}` | Bold inline label or keyword with a role-colored background |
| `Example{display}{body}` | `Eg.` item |
| `Exercise{display}{body}` | `Ex.` item |
| `SourceItemRef{kind}{display}{stable id}` | Typed link to an item's explicit `label`; `Eg.` and `Ex.` stay distinct |
| `Proof{body}` | `Pf.` with terminal square |
| `ProofStep{stage}{body}` | Breakable run-in stage; place inside a proof |
| `Hypothesis{condition}` | Selected bold text/math condition |
| `Method{pivot}` | Short decisive reasoning step |
| `KeyTerm{term}` | Bold dark ochre lookup term on pale yellow |
| `KeyTerm*{term}` | Same style with a priority underline |
| `Pitfall{phrase}` | Bold mistaken step or exception in rust |
| `Result{result}`, `Conclusion{result}` | Short result in bold |
| `KeyFormula{formula}` | Boxed short formula. Call inside math mode |
| `Worked{id}{title}{question}{reasoning}` | Question badge and underlined solution label |
| `QuestionPart{part}{title}{source}{question}{reasoning}` | Subpart badge and underlined solution label |
| `Caution{body}` | Explicit pitfall |
| `Counterexample{display}{body}` | Explicit counterexample |
| `Correction{body}` | Visible qualification/correction |
| `KeepBlock{body}` | Reserve opening lines once, then allow ordinary column/page breaks; nesting is safe |
| `SheetMapItem{id}{title}` | Link to a topic target |
| `SheetPageRef{stable id}` | Current compiled page reference |
| `ContinueBlock{exact item}` | Labeled resumed item at a real break |

`SheetOpeningLines` controls the short opening guard, not an unbreakable block height. Avoid
wrapping long proofs or solution collections in minipages. Use explicit labels on every covered
source part; a reference's visible display is not its stable ID. Types and display numbers describe
the cited source, not the artifact's independent topic numbering.
