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
`dense` fixes native 4 pt body, 4.1 pt leading and four columns. `open-book` fixes native 8 pt
body, 10 pt leading and two columns. Set matching manifest constraints and the issued page cap;
use `pages: {unlimited: true}` only for unrestricted open-book guides. A conflicting issued
format needs an explicitly reviewed canonical-template revision before release.

The canonical envelope fixes navigation geometry. Configure visible
`title`, `credit`, `disclaimer`, `publisher`, `logo`, `top-navigation` and `bottom-navigation` through
`SheetSetup{key={value},...}`. Default to the assessment identity and page number. Add furniture
when it earns space. Keep provenance in support. Reserve body margins for the chosen bands and
measure their all-ink clearance in the render.

## Color and print hierarchy

| Role | Color | Cue that survives grayscale |
|---|---|---|
| Major sections | White on navy `#233D57` | Solid column-width band |
| Topics | Navy `#233D57` on white | Bold ruled heading |
| Source and question markers | Navy `#233D57` | Ruled source heading or question badge |
| Selected theorem, condition or result | Cobalt `#0037B3` | Heavier underline under the statement label, bold short condition/result or boxed key formula |
| Method pivot | Green `#006343` | Bold first move |
| Recurring pitfall | Rust `#9C2500` | Bold mistake or exception within the passage |
| Routine statements, proofs, solutions and narrative | Black `#000000` | Existing labels and underlines |

| Highlight role | Background | Ink | Use |
|---|---|---|---|
| `theorem` | Pale blue `#DCEAFF` | Cobalt `#0037B3` | Short theorem, with hypotheses and conclusion |
| `lemma` | Lilac `#ECDDFF` | Plum `#4F246E` | Short supporting lemma reused in solutions |
| `proposition` | Peach `#F8D2BF` | Brown `#662600` | Proposition |
| `corollary` | Lime `#DCEAB9` | Olive `#314500` | Corollary |
| `remark` | Slate `#E3E8EF` | Charcoal `#303849` | Remark or source convention |
| `example` | Cyan `#CBECF2` | Deep cyan `#004457` | Example |
| `exercise` | Mint `#CCF0DB` | Dark green `#004C35` | Representative prompt, first move or exercise label |
| `term` | Yellow `#FFF0A8` | Dark ochre `#594200` | Complete definition label and lookup terms |
| `test` | Periwinkle `#D9DFFC` | Indigo `#30336B` | Past midterm or test identity |
| `paper` | Rose `#F8DAE6` | Berry `#741943` | Past final identity |
| `method` | Teal `#BFE9DD` | Deep teal `#004638` | Diagnostic cue or decisive move |
| `check` | Apricot `#FFDEB9` | Umber `#633300` | Sanity check |
| `answer` | Orchid `#F4CDEB` | Deep violet `#602154` | Required answer form or conclusion |

Use `\NamedDefinition{2.28}{prime ideal}{...}` for the complete highlighted definition label.
Use `\NamedResult{theorem}{Thm.}{2.29}{Prime quotient}{...}` for the complete named result.
Use inline `$...$` in a running statement. Keep the type, number and name in the label.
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
`PassageHighlight` supplies a solid background for a short standalone passage, including a
short display in an open-book statement. Mark a method where it determines how to start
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
| `FormalStatement{kind}{display}{source}{locator}{body}` | Underlined statement with source and optional locator |
| `Statement*`, `FormalStatement*` | Same arguments, with the complete selected claim in cobalt |
| `TaggedStatement{role}{kind}{display}{body}` | Short background behind the underlined label. Body stays breakable |
| `HighlightedStatement{role}{kind}{display}{body}` | Underlined theorem or lemma and short body on a role-colored background |
| `PassageHighlight{role}{text}` | One short highlighted paragraph that stays together |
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
