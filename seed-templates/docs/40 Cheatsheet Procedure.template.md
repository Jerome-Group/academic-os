# Cheatsheet Procedure

How MODULE_CODE prepares an exam reference from an assessment name. Use issued scope and rules,
then apply Owner constraints that fit those rules. The preparation runs through packaging.
Ask only for incompatible constraints or missing facts that change scope or exam permission.
Keep coursework and evidence private to the Module.

For study questions about an existing release, use the installed Cheatsheet
skill's **Find an entry during study** route. Keep the verified location and
distinguish printed coverage from a derivation supplied in chat. A note for
the next revision leaves the current release intact.

The `/cheatsheet` route supplies `cheatsheet-tool.mjs`. Run `schema` before creating evidence;
use its current command and measurement schemas. Commands name this Module root and the
module-relative `support/<artifact-id>/manifest.json`; no repository configuration is needed.

## 1. Resolve assessment context and enumerate sources

Run the bundled `prepare --module-root <root> --module-code MODULE_CODE --assessment <name>`.
Use `offeringYear` for current sheet names. Keep the issued year on past material.
Use its control paths and digests to read the Profile, `10 Module Definition.json` and
`40 Source Map.json` in `00 Module Admin/`.
Use the source inventory alongside the Source Map in declaration order, including tutorial roles
and missing solutions. Traverse the Module's assessment notices, teaching material,
linked course notices, tutorials, papers and solutions, learning records and existing sheets. Follow relevant
links and inspect pertinent unlisted files. Account for unreadable directories and meaningful gaps.
Read the authoritative Profile assessment and current issued notices to establish offering,
deadline, examinable units, format and permitted material. Historical papers supply practice.
Verify scope and permission against current evidence. Use `unresolved` to investigate
potential blockers. Keep `advisories` and inventory gaps visible. An unknown assessment
weight or missing historical reference alone does not require a question. If a historical
reference is required by issued scope, resolve its absence before authoring. Apply the
Owner's latest compatible intent and derive the layout from issued permission.

Pair annotated lectures, notes, slides and handouts with their ordinary editions by offering,
unit and content. Use the applicable annotated copy as the reading and coverage authority where
available. Recover missing or illegible passages from its paired ordinary edition and record
what was recovered. Resolve mathematical conflicts against current issued corrections and mark
scheme conventions. Record candidate selection, exclusions, exact locators and hashes in support.

Use color for every new and revised cheatsheet. Apply the semantic ink and highlights in
`references/layout-interface.md`. Grayscale is a legibility check on the color release.
If issued assessment rules explicitly prohibit color, identify the rule and its source and
raise the material conflict with the Owner before treating the sheet as exam-ready.

Select `constraints.mode: dense` for a capped sheet. Use the canonical Latin Modern profile:
native 4 pt and four columns. An issued conflicting size or column requirement needs a reviewed
canonical-template revision.
Use `pages: {exact: 2}` for a double-sided allowance and `{exact: 1}` for a single side.
Select `mode: open-book` only when current instructions allow full notes. Use two columns, native
8 pt Latin Modern and `pages: {unlimited: true}` when the permission has no cap. Record any issued
page cap. An ambiguous permission rule needs resolution before claiming exam readiness.

Read every selected source completely. Enumerate definitions, results, proofs, examples, exercises,
tutorial/test questions, historical questions with solutions, and every numbered or
lettered subpart. Distinguish example `Eg.` from exercise `Ex.` even when numbers coincide. Give
each item a stable ID, source locator and type. Record excluded items and their evidence. Treat
cross-topic exercises at the point where their decisive method is taught, with an internal link
from the other topic if it helps retrieval.

### Decide coverage and proof depth

- Every assessment includes every in-scope named result and definition in the applicable teaching
  sources. Keep each hypothesis, exceptional case and conclusion. Consolidate duplicate statements
  only with a coverage row for every source identity and a tested link to the complete statement.
- A midterm or comparable test carries shortened rigorous proofs for in-scope results. Preserve
  all nontrivial implications and justification. Record any restriction in the issued assessment.
- A dense final prioritizes complete rigorous proofs for assessed, repeated, foundational or
  hard-to-reconstruct arguments. Omit a trivial or unlikely proof only with an item-level reason.
  In proof-heavy courses retain the rigor the issued papers, guidance and marking require.
- Full open book retains the complete in-scope statements, proofs, examples, questions, subparts
  and solutions from the selected sources. Preserve issued language and working verbatim where
  available and appropriate. Label corrections and supply a complete derived solution when no
  official solution exists. Let the document flow across the authorized number of pages.

### Pick worked questions

Map every in-scope part in the available past exams and tutorials to the method it tests.
Prioritize past sittings of the exact assessment, then other past sittings with applicable scope
and format. For a midterm, its own past sittings come before past finals. Include worked
representatives of each distinct examinable task and materially different variant. Cover any
examinable topic the past papers miss with a worked tutorial question. Use the strongest
alternative source and record the gap if no tutorial covers it. On dense sheets, cross-reference
duplicate question patterns only after keeping a complete worked representative and accounting
for all distinct subparts. Give each retained question a recoverable prompt, method, valid working
and final answer. On open book, retain questions and solutions in full.

Check for **Cheatsheet candidate** in the area's `records/` under `70 Learning/` and
follow any explicit Owner selections. Check for superseding records. Read
`70 Learning/REVISIT.md` and relevant lecture, tutorial, revision and past-paper
sessions, including older records without the label. Open cited attempts and
feedback. Record each recurring or costly
failure with the record locator, observed error, assessment relevance and the sheet item it earns.
Distinguish an observed error, a prompted reconstruction and an unaided success. Use this evidence
to rank discretionary space after required coverage. When records are sparse, record the gap and
prioritize issued assessment guidance.

For `mode: final-review` records, follow the cited question/subpart and generated artifact
locators. Use the recorded explanations, unresolved steps and candidate sheet items to identify
what needs clearer treatment. Check the mathematics against the issued paper and available
solutions before including it. Use the Teaching Procedure's **Worked-solution standard** when
checking generated steps. A reviewed solution establishes discussion coverage. Credit unaided
success only when the record shows it. Retain personal observations in private evidence.

### Choose what earns space on a final

Read the relevant past finals that fit the current scope and format. For each distinct sitting,
identify the question and subpart, the marks where printed, the required task, and the method,
condition or answer form it tests. Group comparable tasks across sittings. Count repeated parts of
one paper as one sitting for recurrence. Record excluded papers and gaps in the available years.

Rank discretionary items by current relevance, recurrence across sittings, documented marks,
reuse across question types and the Owner's mistakes. Use judgment to choose what helps under exam
conditions. A rare proof step can earn more space than a frequent routine computation if the step
is hard to reconstruct or prevents a costly error. Select a representative exercise that teaches
the same decision, and keep the exact paper or exercise ID for retrieval. Record the decisive
source locators and selection reason in the coverage note. Distinguish what the papers show from
your judgment. Preserve required coverage. Make the ranking and highlighting choices autonomously.

### Match the final's wording and working

Use the nearest applicable official final marking scheme for mathematical wording, hypotheses,
notation, required working, acceptable answer forms and rounding or proof conventions. Use an
official final solution where it supplies the needed detail. Where final guidance is missing for
that item, use the issued tutorial marking scheme or solution, then the issued lecture notes.
Record the exact item and source used for each fallback. Use the current offering's convention
when older sources conflict, and name any unresolved difference that changes an answer.
Describe mark allocations or accepted alternatives only when the source explicitly gives them.
Where the sources leave a step unstated, derive it, label the derivation, and record the gap.

For non-final assessments, compare each selected method or worked item with its corresponding
official solution or marking scheme. Treat personal records as evidence of study needs and keep
their private references out of the sheet and the packaged manifest and coverage. Keep personal
observations in separate private evidence.

Completion: current assessment and constraints have evidence; every selected source item and
subpart is enumerated; gaps and authority conflicts are resolved or named as concrete blockers.

## 2. Select the release and preserve prior work

The release is one matching `<artifact>.tex` and `<artifact>.pdf` pair directly in
`10 Learning Materials/30 Personal Notes/`. Durable working files live in `support/<artifact-id>/`;
disposable builds use a fresh `.scratch/cheatsheets/<artifact-id>/<run-id>/`.

Reuse the preparation control and selected-source reads after confirming their exact digests.
Reread any changed input and inspect the existing manifest and coverage.
Preserve issued originals and Owner attempts byte for byte. Hash every source and record its module-relative
path, stable locator and authority, strongest first: Owner constraint, current issued material,
official solution, audited module work, registered textbook, historical material, original example
filling an identified gap. Current scope and issued sources resolve conflicts.

Before revision, inventory the previous release's content and proved unique drafts. Classify every
object under its release/support tree as durable or reproducible. Retain superseded unique work in
`support/<artifact-id>/history/` with hashes. Reconcile prior statements, arguments, examples and
question parts against the revised release: retained, corrected, equivalently condensed or explicitly
retired with a reason. Preserve useful prior content unless the requested scope or a documented
correction changes it. A successful regeneration alone does not establish preservation. Run `preservation` against the
current manifest, a frozen `--baseline-tex` and its `--baseline-sha256`. The default exact policy
protects complete ordered mathematics; `preserve-existing` permits explicit additions. This catches
literal expression drift, while macro meanings, prose hypotheses and proof sufficiency still need
source review.

Completion: every input has a locator, digest and authority; every existing unique object and every
prior content item has an explicit disposition.

A template may itself be a hashed source of an existing release. Before adapting a shared template,
inspect current/history manifests and construction records for that path. Keep a frozen source and
its compatible template pair byte-identical, even when they match an older shared seed. Select the
reviewed versioned upstream pair for the new artifact and stage it separately; never repair an older
release's fingerprints or silently replace its source path. Report a held template or preexisting
historical conflict explicitly.

For a new release, snapshot mutable construction/style inputs byte for byte under its existing
support/content home before declaring their hashes. Retain the original path and digest as
provenance; cite the immutable snapshot as the release input. Verify the copy, preserve the original,
and inline required style code in the portable top-level TeX. A provenance snapshot does not create
a second authoring authority. This lets later shared-template upgrades preserve the earlier release.

## 3. Declare one authoring authority

Keep `support/<artifact-id>/manifest.json` (schema version 1) and `coverage.csv`.
Edit the JSON directly. Keep keys unique and numbers finite. The helper hashes and packages
the exact bytes. Keep just one manifest at this level. Leave archived manifests and frozen
review packages in place. Use `--template historical` only for an unchanged earlier layout.
Declare exactly one composition mode. For `self-contained`, edit the release TeX.
For `fragments`, edit the ordered files under
`support/<artifact-id>/content/`. Their digests and exact concatenation determine the release TeX.

For transformed self-contained construction, record `authoring.construction` with digested `recipe`,
ordered `inputs`, `base_tex_sha256` and `output_tex_sha256`; keep it beneath support. `regeneration-check`
checks a proposed construction JSON against a staged `--candidate` and the still-current authority. It
never publishes. If current authoritative bytes differ, reconcile direct edits into the recipe or
retire the construction record before regenerating; never overwrite first and reconcile later.

Regenerate through fresh staging. Retain the generator/version, command, input digests and staged
output digest; compare that output with the intended release before promotion. Transformations must
be materialized in the authoritative fragments before exact concatenation, or their final output
must become the self-contained authority. Generated copies and historical inputs carry provenance,
not a second editable authority. After every authority edit, rebuild the PDF and hash the release pair again.

Record artifact identity, scope, release/support paths, paper, `constraints.color: color`,
pages, columns, preferred/floor
body size, sources and SHA-256, coverage path, release TeX/PDF hashes and review status. `passed`
names the exact reviewed PDF SHA-256. Every subsequent edit returns the release to `unreviewed`.
Requested model credits are furniture; actual reviewer provenance is observed history.

Coverage uses the exact header:

```text
item_id,source_id,locator,topic_id,priority,disposition,artifact_locator,note
```

For every new or revised required source, declare its independent `required_locators` inventory,
compared with the original issued bytes. Legacy provenance-only locators remain readable; an undeclared or partly declared inventory
leaves completeness unproved. Reconcile coverage with that enumeration and the prior-content inventory.
Priorities are `required`,
`high`, `useful`, `extension`; dispositions are `verbatim`, `condensed`, `cross-reference`, `excluded`,
`pending`. Every included item points to a stable artifact label. Every exclusion has a reason;
required items stay included. Use notes to identify type/subpart, qualifications and preservation
changes. Coverage presence does not prove that the cited reasoning is sufficient.

Run `audit` on the declared paths to prove source digests, authoring correspondence and release
hashes before fitting.

Completion: one declared authority reproduces the release; coverage accounts for every enumerated
item and prior-content disposition; manifest, source and release hashes agree.

## 4. Author rigorous, breakable content and fit it

Start every new or revised artifact with the installed helper's `template --mode dense` or
`template --mode open-book` output. Edit only its marked content, using the semantic interface
and `SheetSetup` for assessment identity. The exact locked envelope fixes layout, fonts, palette
and logo; the existing mathematics specimen is a showcase. Match the manifest to that profile.
Run `audit`, `verify` and `package-review` with `--template canonical`. A locked source is checked
even without that option. Use `--template historical` only for an unchanged release;
preserve its sources, paired templates and fingerprints. A conflicting issued format requires
an explicitly reviewed canonical-template revision before release.

The dense command emits the filled two-page specimen. Replace its sample mathematics and set
the assessment title. Retain the printed legend, hairline rules, and white-on-color topic bars.
Use `\SectionGroup` to group related topic bars. Set `\SheetPageGuides` for each actual page,
with four entry cues and four exit cues in column order. Compare the guides with the rendered
column starts and ends after every fit pass. Match the page count to the issued allowance.

Use the legend in the body. Mark definitions, statement kinds, examples and source badges
with their corresponding fills. Mark decisive proof moves, checks and answers inside the
reasoning. Keep tutorial work under the governing chapter, lecture or handout. Print the
issued tutorial number, question and part, then give the complete working beside that label.
The dense layout runs statements, proof steps and routine formulas inline at 4 pt.
Reserve a new line for a source or topic heading or a physical column break.

Organize by the source chapter, lecture or handout sequence and its topics. Within each topic place definitions,
results, proofs, method choices and worked questions where they support a solving decision.
Preserve the reason a learner chooses the method, including the cues that rule out nearby methods.

Turn each selected learning gap into usable running text. Name the observable cue for choosing a
method, the condition that permits it, the decisive calculation or proof step, and the check that
would catch the recorded error. Put that check beside the step where the error arises. For a
worked solution, carry the reasoning through to the requested result. For a proof, retain the
quantified hypotheses, nontrivial implications and conclusion. Present a short complete chain of
reasoning even when the reference sheet has room for only one example of the method.

Use the issued convention in the explanation itself. For example, an integration method can derive
its bounds from the region, while a quotient method can derive its conclusion from the ideal
hypothesis. Collapse repetitive examples into one worked instance and a precise cross-reference
when the same argument applies. Preserve exceptions and steps that differ.

Label source qualifications/corrections visibly and record their reason/authority. Preserve the
source's distinguishable wording where it matters; a corrected claim must not masquerade as a
verbatim source statement. Keep notation and hypotheses consistent across related items.

Use `Eg.`, `Ex.` and `Pf.` consistently. For automated presentation, `present-references` formats
only explicit `\SheetRef{key}` markers from a JSON identity map (`kind`, complete `id`, optional
plain-text `display`); write its returned source into staging. It preserves mathematics, identity
arguments and ordinary words. Resolve note tags to their actual type from the source; never infer a
type from an ambiguous N prefix. `SourceItemRef{kind}{display}{stable id}` preserves the
item type as well as its display number. Bold key hypotheses, method pivots, conclusions and
counterexample/source tags selectively, including a Chinese remainder theorem tag when relevant.
Keep surrounding exposition regular weight. Short run-in proof stages remain breakable paragraphs;
`KeepBlock` reserves opening lines rather than boxing an entire argument. Nested semantic wrappers
must not create empty paragraphs. Avoid long minipages or boxes that force a large unused tail.

Use the fixed palette in `references/layout-interface.md`. Set definitions as
`Def. 2.28 (term)` with the full title highlighted. Give each theorem, lemma, proposition and
corollary its typed identifier and recognizable name in parentheses, with the whole statement
highlighted across wrapped lines. Preserve original names where supplied. Use a concise
recognizable description where only a number is issued. A standard abbreviation may shorten a
long name if it aids retrieval. Keep ordinary body text black on white. In dense mode let named
items and worked reasoning run in. Start new lines at section headings and when display math
requires them. In open-book mode start each named result on its own line and use readable spacing.

Put at least one visible color cue inside the body of every worked solution, proof sketch
and substantive explanation. Highlight the term the Owner needs to find, the condition that
permits the method, the decisive move, or the formula or result worth finding again. Use
distinct role colors when different roles appear. Prefer a short opaque fill for a lookup
phrase or decisive step. Use `KeyTerm` for bold highlighted terms and `KeyTerm*` to underline
the few terms readers most need to find. Keep surrounding sentences black. Apply this pass
to both retained and new explanations.

Use the shared `Worked`, `QuestionPart` and `Proof` wrappers for new worked items and proofs.
Put each cue inside the reasoning argument. A colored `Sol.` or `Pf.` label, an exercise title,
and a colored paper ID serve navigation. Every worked explanation still needs its own cue.

Choose additional body cues from recurring mistakes, exam patterns and the Owner's learning gaps.
Highlight each lookup term at its most useful occurrence. Give any point on the page one fill.
Keep adjacent routine text on white. Use rust ink for pitfalls and retain the headings, underlines
and boxes for grayscale.

Use a compact assessment identity and navigation that speeds retrieval, such as section labels,
a concise palette key or labeled continuations. Keep source page numbers, provenance, credits and
other non-exam furniture in support. Short paper/sitting IDs and question numbers support lookup
when they distinguish items. Any printed page or column reference names the current sheet.
Identify each split proof or question part at its continuation and verify the actual break.

Compile serially: one build owns its fresh output directory until completion. Begin at the preferred
font size, then measure the actual current PDF.

- Sparse dense columns: restore required content first, then deepen explanations and worked reasoning, then
  add examined edge cases or representative questions. Measure every column of the locked dense
  layout. Allow at most 2 mm at either edge and three empty baselines within the body. Use balanced,
  sourced expansion and report a fit blocker if useful expansion is exhausted.
- Overflow: remove duplicate framing, cross-reference repeats, condense while preserving the full
  argument, then remove lowest-priority optional material. Only then adjust native font size within
  the permitted floor. Geometric scaling is outside the interface.

On open book, let complete in-scope content flow at 8 pt. If the issued constraints cap an
open-book guide, report a conflict when it exceeds that cap.

Save schema-versioned fit observations with their measurement/manual/unknown evidence and exact
build identity. Run `fit`, apply one returned step and measure again. Unknown geometry or review
observations remain unknown; zero is an observed value. Page count, required content, mathematical
sufficiency, navigation/clearance and font floor hold simultaneously. `blocked` and `user-choice`
name their reasons; an unresolved hard constraint needs an Owner choice.

Completion: the current release meets the simultaneous content and measured layout constraints;
coverage dispositions and hashes describe those exact bytes.

## 5. Verify separate gates on frozen bytes

`schema` lists the required TeX/Poppler executables. `audit` checks declared correspondence without
changing the release. `verify` rebuilds the top-level release TeX alone in a fresh isolated directory,
with caller TeX search paths and user latexmk configuration excluded. Inputs must belong to the
release or installed TeX distribution. Host-local hidden files fail portability.

For new/revised artifacts, run `verify --template canonical --module-root <root> --manifest <path>`
with `--evidence-directory <fresh-module-relative-path>`.
Choose a fresh durable directory below this artifact's support tree. Retain that build's identity,
AUX, complete log, visible-font `fonts.xml`, full `pdftohtml -xml -hidden` output in `full.xml`,
separate exact hashes and page renders. Inspect full XML, including
off-page text, rather than a cropped or body-only extraction. Bind every observation to the exact
TeX/PDF SHA-256 and build ID; resolve paths from the current report, never a remembered scratch run.
Verify embedded fonts, native body floor, page constraint, no missing glyphs/overfull boxes/scaling,
and semantic/raster correspondence between the rebuilt and released PDFs.
For color releases, `verify` checks every page for visible color and tests shared wrappers for
semantic cues inside explanations and obvious number-only tags. It checks within declared body
margins when available. The rendered review below establishes whether the cues are in the
right place and identify the right material.

In the current locked dense layout, the portable verifier checks column edges from text bounds
and looks for full-column blank interior bands on the 90 dpi render. It names the page, column
and band measured from the page top. Inspect that band at actual size. Contrasting figure marks
count as occupied, and short spaces between rows are expected. Confirm meaningful use of space
and intentional figure spacing in the layout review. If a needed figure or layout constraint
conflicts with the fixed profile, record the conflict and resolve it without filler.

Freeze the PDF SHA-256 before review. Coordinate one evidence sweep from that digest, with
separate author and independent verdicts. Reuse an existing verdict only if its digest, role and
review scope still match.

Run a second pass from the PDF, with the authoring source closed for the first scan. Inspect every
page at A4 actual size (100% print scaling). Re-solve one fragile worked item per section using the
printed body alone. Check that the method choice, required conditions, decisive step and result
are recoverable without supplying an omitted argument. Reconcile each selected learning gap with
the page and item that addresses it, then compare against the issued source or marked solution.
For a final, reconcile the highlighted items with the past-paper ranking and check the printed
answer form and decisive steps against the cited authority. Record missing reasoning and
conventions by page and item.

Review the exact release PDF at actual size in color and grayscale. Sweep every page column
from top to bottom. Record the page and column, each worked item or explanation's printed locator,
the body cue and its function, and any missing or split label. Follow continuations across
columns and pages and check resumed reasoning. A column with no worked material still gets
a label, contrast and spacing check.

Check that numbered highlights cover the full typed label, key terms print bold, important
underlines and proof or solution underlines are visible, and neighboring normal text remains
legible. Check highlights for overlap, dark stripes and collisions. Read the same items in
grayscale using labels, weight, boxes and underlines. Use the exact-hash layout verdict to
retain the review. Fix every failed item in the authoring source, rebuild, and repeat the check
on the changed pages and their continuations.

Reviewers independent of authoring assess these distinct gates on the frozen digest:

1. **Source completeness:** independently read every selected source and reconcile every item and
   subpart with coverage, including historical solutions and exclusions.
2. **Prior-content preservation:** reconcile the previous inventory and every claimed correction or
   equivalent condensation; a label surviving does not prove its argument survived.
3. **Mathematical sufficiency:** check definitions, hypotheses, exceptional cases and worked reasoning
   against sources; establish that condensed proofs/solutions still justify their conclusions.
4. **Selected proof checks:** independently rederive difficult or fragile arguments and calculations;
   record which items were checked and the remaining scope. Sampled checks do not establish all items.
5. **Layout:** inspect every full page and enlarged images of every column at the frozen PDF hash.
   Check emphasis in color and grayscale, all-ink bounds, clipping, collisions, navigation/body
   clearances, voids and every continuation.
6. **Portability:** inspect the fresh isolated build, recorded inputs and release correspondence.

Retain each verdict with its scope, reviewer, PDF hash and corresponding source, fit and
build evidence. Report any missing mathematical or visual review before handing off.
When a revision changes the PDF, repeat review against the new digest.

## 6. Package and hand off

Run `package-review` with a fresh destination. It packages the release pair, manifest, coverage,
authoritative fragments where applicable, exact cited source bytes/provenance, checksums and isolated
compile instructions; it validates those bytes and compiles them in isolation before release.
Keep the complete package private within the Module. It can contain personal information in
original or annotated source bytes. External sharing requires separate authority and a separate
shareable artifact. Retain the exact review/build evidence alongside the release and identify it
in the handoff.

The exclusively created destination retains its identity claim. After failure, inspect the partial
claim/bytes, preserve unique work and recover into a fresh destination. Existing destinations are
refused. Set `passed` only when required independent reviews passed the exact packaged PDF hash.

Completion: packaged checksums verify, isolated compilation succeeds, and review state names the
exact packaged PDF or remains pending/unreviewed. Handoff names the release pair, package, evidence,
exact hashes and every remaining limitation.

Preparation/revision continues through authoring, coverage, fitting, independent review, portability
and packaging as one outcome. Resume interrupted work from its manifest, coverage, preserved history
and actual hashes; re-audit changed sources and constraints. Repeated runs retain artifact identity
and use fresh build/evidence/package paths rather than inferring completion from existing files.
