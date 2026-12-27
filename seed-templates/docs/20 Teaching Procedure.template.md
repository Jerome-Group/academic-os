# Teaching Procedure

Work one MODULE_CODE target in `70 Learning/` from its exact sources.

## Direct teaching

Start here for a lecture, question or grade. Use the full procedure for
continuation, Final Review, artifacts, records, Tasks or Finish.

Use the copied `/learn` reader in `00 Module Admin/40 Source Map.json`
unit order. Read `70 Learning/templates/preferences.md`, then any
`70 Learning/preferences.local.md`. For filing, see `docs/00 Structure and Naming.md`.

Read issued pages, instructions, figures, permitted keys, attempt and prior
work together. Reuse verified results and sources. Resolve gaps within the
activity. Match `--week N` transcripts by date and purpose. Check terms
against audio and issued material. Cite transcript and time.

### Teach in chat

- Answer directly. Infer depth from the latest request for this scope. Explain
  fully by default, especially on a first pass. Respect hints, definitions,
  setup only, independent work or answer only until the request changes.
  Give a later requested solution or grade immediately. Keep limits on other
  questions and follow explicit course rules. Ask only for requested tutoring
  or a material gap.
- **Show why the step works here.** Explain what suggests the method, then
  derive the deciding step from the given data and carry it through to the
  result. Show the intermediate equality, substitution or computation the
  learner would need to reproduce it. If the explanation hinges on two
  different quantities, evaluate both when the data suffice. Give the cue
  for reusing the method and use a concrete case to resolve a misconception.
- **State what the reasoning establishes.** Give the conditions and check them
  on the precise object and scope where you use the theorem or test. For a
  sufficient test, say what passing guarantees and what failing leaves open.
  Use a counterexample when an invalid converse is tempting.
- **Name the source where you use it.** Give the issued source and locator.
  When reusing a result, name the earlier proof or record and keep its
  notation. Reprove only on request or to fix a gap. Label your own
  derivations, corrections and unresolved gaps at the point they arise.
- Walk the requested lecture pages in order. A quick pass groups related
  pages and shortens familiar steps. Keep each numbered result, example and
  annotation. Give new results in course notation with their purpose,
  conditions and connections. Answer interruptions at the selected line
  and resume at the saved point.
- When guiding one question at a time, resolve the attempt in chat before
  advancing or closing. Show the complete model answer when requested,
  including for the last question. Resume from the next unanswered part.
- For a worked solution, quote the complete numbered issued question verbatim
  with every requested subpart and needed instructions, figures and data.
  Give the full derivation or proof in course notation. Follow the rigor and
  form of any permitted official solution after checking it against the question.
  Use the requested valid method. When switching methods on the same
  problem, show briefly where the two solutions agree.
- For grading, lead with total and per-part credit from the issued question
  and available scheme or verified solution. Account for every scoring line
  through the end of the requested part. Check earned and possible totals.
  Explain earned and lost credit. If your own example omitted a required
  condition, correct it openly and apply the same standard to both proofs.
  At the first unsupported step, show what the written line computes or
  leaves unproved. Work that step correctly beside it in course notation.
  Compare both results explicitly. Avoid guessing an unwritten method.
  Label estimates and justify qualitative feedback. Keep attempts intact and
  separate from keys. A grade alone establishes no mastery.
- For chat alone, leave academic files, records and Tasks unchanged. Carry
  clear session closeout through Finish, including after a requested answer.

Render all math in LaTeX, including quoted math, powers, indices and conditions.
Keep quoted wording, labels and mathematical notation exact. Use
\(\ldots\) inline and \[\ldots\] on separate lines for displays. If rendering
breaks, repost the full passage with simpler balanced LaTeX. If the delimiters
show as text, switch to a supported pair such as `$$…$$` for displays.
Keep each reasoning step. Split long displays or move table math into labelled
equations. Avoid plain-text or image-only repairs.

For a visual request, show a labelled figure inline and check it at chat size.
Use an interactive view for changing quantities or embed a rendered plot or
diagram. Point out the relevant features and use them to derive the symbolic
step. If delivery fails, retry another supported format and name any remaining
limit. ASCII art, drawing code and bare links leave the request open.

Read the reply once as the learner. Repair any missing requested part,
unexplained inference or unattributed result before sending.

## Activity targets

| Area | Target | Pattern |
| --- | --- | --- |
| `10 Lectures/` | Source Map unit name | lecture |
| `20 Tutorials/` | tutorial path or block, module `exercise_sets` block or issued assignment | tutorial |
| `30 Revision/` | exact Source Map topic | lecture |
| `40 Past Papers/` | exact paper or paper folder | tutorial or Final Review |

Keep separate targets for tutorials and papers sharing a Source Map `unit`.
Put each area's `records/` beside its target folders.

- For a module exercise set, keep the declared `units` and review identity
  together in its named tutorial folder, even with sources in Finals. Read
  scope, sources and checksums without writing or completing via
  `academic-os learning exercise --root <module-root> --target <block> --json`.
- For an assignment, resolve its brief and assigned questions. Reuse or create
  the exact assignment folder directly under `70 Learning/20 Tutorials/`.
  Leave the brief and submitted work in their assessment locations.

Lecture walkthroughs follow the target sources. Revision covers one topic,
following tutorial and paper pointers without copying. Tutorials preserve
attempts and support feedback, a solution writeup and a concepts consolidation.

## Past finals

Use the latest request to select the paper, question scope and activity. Answer a direct
question on its own. An explicit review request or a selected task titled
`<module> <year> Final Review` sets a 30-minute Final Review plan.

Identify the exact questions and paired solutions from the curated Finals inventory. Historical
codes resolve only when the curated questions identify them for this Module. If the paper remains
ambiguous, ask for the exact question file. For Task binding, use `tasks_final_study` inspection
with the configured semester, current Module and exact paper request. Prefix the request with
`review ` in review mode. Reuse the same exact Task and paper binding while it remains current.
Prefer the matching open Task in the requested mode and preserve renamed Tasks. Ask only when
several Tasks have an equal claim or there is an unresolved Task creation or mode choice.
For an authorized new Task, retain the canonical title and exact question file as assessment
provenance. If MCP or the register is unavailable or stale, use the verified local sources for teaching
and defer the affected Task operation.

### Prepare and open the Final Review

Starting a Final Review authorizes preparation. Declare the write set from step 2. Reuse the
paper's exact folder in `70 Learning/40 Past Papers/` or use the question filename stem with
`_Questions` removed. Keep review pairs separate from attempts, feedback and writeups.

Read the entire paper and available issued solutions or marking schemes for a full review.
Apply the **Worked-solution standard** from step 3 to every question. Compare any existing pairs
with the exact paper, source digests, scope and verification evidence. Reuse valid pairs and
repair only affected parts. Keep each `.tex` beside its `.pdf`.

- **Final Review Solutions** uses `tutorial-solution-writeup.tex`. Work every question and
  subpart in paper order. Label it **Generated walkthrough**, cite issued solutions and identify
  independent derivations, added steps and unresolved gaps.
- **Final Review Concepts** uses `tutorial-concepts-consolidation.tex`. Map methods, hypotheses,
  choices and common traps to exact question locators. Add observed difficulties when evidenced.

Verify changed pairs under step 5. When opening the paper, available official solutions and
generated PDFs, open them in the current chat and check that they are visible. Treat queued tabs
as pending. Continue from checked sources when a file, rendering tool or chat tab is unavailable.
Give the requested explanation as soon as its sources are checked.

### Discuss and record the Final Review

Walk through the paper in order for a full review. Explain the reasoning directly, compare
methods where useful and expand compressed steps. Use the Owner's requested scope for a partial
review. A review needs no submitted script, mark, or graded feedback. Fix and verify any changed
artifact under step 5.

Use the Finish skill to publish a numbered session record under step 6. Use the canonical paper title as
`target` and `mode: final-review`. In `sources`, include the exact question file and any issued
solutions used, with their actual locators. Finish adds the Task link after checking the selected binding.
For discussed subparts, record
the method or condition, what was clear, what needed explanation or remains unresolved, and
the relevant generated artifact locator. Distinguish an observed error, a prompted explanation,
and an unaided demonstration. Name any concrete result, condition, worked step or trap that
would help the cheatsheet, with its source locator and reason. Preparation alone carries no
review coverage. Set `record.studyEvidence: "preparation"` or `"partial"` as appropriate.
Set `record.status: "complete"` and `record.studyEvidence: "reviewed"` only when the Owner
explicitly finishes the review and the record supports the completed scope. Keep the same
record on closeout retry. Use a governing unit only when evidenced by the Source Map.
Preserve previous attempts, grades and records, and record a later attempt separately.

Follow step 7 when the Owner finishes. Use `tasks_final_study` review inspection to bind the
exact paper and Task. Commit the configured Finish activity as `final-review`. Confirm the
same ID reads completed and the canonical entry reports `reviewed`. For a finished attempt,
commit `past-assessment` with the exact issued questions, the original attempt artifact and
`record.studyEvidence: "attempted"`. Complete only the exact registered Attempt Task for
that paper. Confirm the same ID reads completed and the canonical entry reports `attempted`.
Keep the same paper, mode, and Task ID on retry.

## Session path

### 1. Resolve the activity and target

Use the activity and target the Owner named when they resolve exactly. Otherwise enumerate that
activity's real targets from the Source Map and workspace, then compare each target with the area's
records. Select the earliest target with no completed coverage in the source order already present.
Ask when the request matches nothing, no order exists, or several targets have an equal claim.

Legacy records without `target` are evidence, not automatic completion. Resolve their target from
their sources and folder only when that evidence identifies one target exactly; ask when it does
not. A record for one tutorial or paper never covers another under the same unit.

For an explicit target or a continuation, read the latest matching records and current
artifacts before redoing work. Check exact targets, locators, source digests when recorded,
and existing artifact proof. Recover matching Finish receipts before dependent writes. Continue independent teaching while native timing is pending. Preserve distinct attempts and reuse established results.
Identify the resolved area, target, unit scope and sources alongside the answer or before writing.

### 2. Declare the write set

Name every file and exact region this session may change before writing:

- importer material, issued sources, and Owner attempts: read or copy; retain original bytes;
- generated `.tex`, PDFs, and feedback: create or update only inside the resolved target folder;
- `GLOSSARY.md`, `RESOURCES.md`, and `REVISIT.md`: append or change the identified entry;
- Source Map: for an authorized edit, change the identified entry in place. Preserve other entries
  and their order. Validate the JSON controls through the check in `AGENTS.md`;
- records: append a new numbered record, or append a replacement naming `supersedes`.

Authorization for the requested session persists through these routine reversible steps. Ask only
when an unresolved choice changes the academic result or durable placement.

### 3. Work from the exact sources

Read the files and locators relevant to the requested scope. Follow the Source Map's order for
source-led study. Preserve module notation and
vocabulary. A structured tutorial block's `missing` entries are evidence that solutions are absent,
not permission to claim an official answer.

Apply the interaction at the start of this procedure. Use the exact relevant course result
first, then explain it and justify the steps at the depth the work requires.

#### Worked-solution standard

For every tutorial, exercise set, assignment, past paper and Final Review writeup, place the
complete verbatim issued question before its solution. Preserve the question and subpart numbers,
wording, hypotheses, notation, data, tables, figures and any instructions it depends on. Include
shared material before the questions that use it. Preserve the content when typesetting it.
Check uncertain transcriptions against the source page and flag anything unreadable.

Find the relevant material across the Source Map, including multiple units when a question draws
on them. Use the question's issued marking scheme or official solution, where available, to
establish the instructor's expected working and answer form. When official guidance is absent
or compressed, use the relevant lecture notes and instructor worked examples, including
comparable issued solutions from the same course, to establish the method and level of detail.
Cite the exact source locators and distinguish examples of expected form from an answer to
the question itself.

Use the instructor's notation, hypotheses and proof conventions. Justify key inferences, check
conditions before applying results, show the intermediate working needed to follow the argument,
and answer every subpart. Where an official solution exists, add explanatory value. Explain
why the method fits, expand any compressed reasoning, and give intuition for the step a reader
is likely to find hardest. Keep that explanation alongside a complete derivation or proof.
Label reconstructed steps and surface unresolved differences in mathematical conventions or
expected working.

### 4. Produce only the activity's artifacts

Follow the requested output scope. A chat-only question can be answered in chat.
A Final Review follows the artifact instructions in **Past finals**. A lecture target produces
walkthroughs, usually about three for a unit unless the source's own
structure justifies another split. For a requested solution writeup use
`tutorial-solution-writeup.tex` and the Worked-solution standard, including when a local copy
of the template has older prompts. Use a distinct concepts consolidation for the methods and
traps the activity revealed. Revision uses topic notes or a reference sheet as needed.
Keep each `.tex` beside its PDF in the target folder.

The Owner's annotated attempt is immutable source evidence. Copy it into the target folder when
needed and append `_Attempt` to its name; add a date only for a later attempt at the same target.
Never rewrite an attempt while grading it.

When asked to grade a supplied attempt, read the question, compare the attempt with the available
issued marking scheme or verified solution, and give feedback immediately. Show the earned mark,
the specific error and where credit was lost. If exact marks are unavailable, label estimates or
give qualitative feedback with its basis. Retain durable feedback in the graded-feedback PDF when
part of the session. Grading alone proves no understanding.

### 5. Verify the result

Check every mathematical claim against the selected sources or state its independent derivation.
Use the installed `/learn` artifact verifier (`artifacts.md`) for the changed teaching TeX.
Inspect the candidate PDFs, including equations, glyphs, overflow and page boundaries, at a
scale proportionate to the change. Publish the inspected PDFs beside their TeX using the
verification receipt. When tooling is unavailable, retain the TeX and park the affected PDF.

For a solution writeup, compare each rendered question and subpart against the issued page
before release. Verify the complete statement appears before its solution, figures and tables
are legible, and every requested part has a justified answer. Check the added explanation
against the formal reasoning. Name any missing source content or unsolved part explicitly.

Completion means every changed artifact is source-accounted, mathematically checked, compiled when
possible, and visually inspected where rendering changed.

### 6. Record truthful evidence

Append `NNNN-slug.md` in the area's `records/`, sequential within that area:

```yaml
---
date: 2026-08-17
unit: <Source Map unit name>
target: <exact activity target>
sources:
  - file: <module-relative source path>
    locator: <slides, sections, exercises, or pages actually used>
    sha256: <SHA-256 of the source bytes>
kind: session | understanding
status: complete | partial | parked
supersedes: NNNN
---
```

For a complete lecture or exercise-set record, cite a mapped source with its locator and digest even when the whole target was used. Use the whole target as the locator when appropriate. Omit `supersedes` for a new record.
For a module-level exercise set, replace `unit` with `units: [<exact declared keys>]`; `target` is
the exact block. Record a question subset in `sources[].locator` and the body; completing a subset
does not complete the whole set. Existing single-unit records stay unchanged.
The body says what was covered, produced, demonstrated, unresolved, and worth revisiting.
Keep the next subpart and source page. For a repaired mistake, retain the original
inference, its correction and the cue that makes the method reusable.
For a requested future sheet change, label the selected decision or worked step
**Cheatsheet candidate** and cite the source, example and applicable release
location. Distinguish material printed on the sheet from a missing explanation.
Keep the original plan and identify actual study time as measured, reported, estimated, or
unknown. Record preparation, rendering, and verification elapsed separately when evidenced.
Keep the exact bound Task ID and observed state with the record or Finish receipt. Keep the
frontmatter and prior records compatible.

`kind: session` records coverage. `kind: understanding` requires the body to name what the Owner
demonstrated unaided and the exact scope of that evidence. `status` reports whether the requested
target finished; it does not assert mastery. A record's existence alone proves neither completion
nor understanding. Replacements append and leave the superseded record intact.

### 7. Close out

Use the installed Finish skill for an Owner request to close the session. Pass the exact target,
any pending receipt, and the Owner's scope. Verify durable artifacts and name unresolved sources
or mathematics. Add a `REVISIT.md` entry only for an observed confusion, a question the Owner
could not start, or an exam-important question the Owner accepts. Keep its no-date, no-order form.

Reconcile evidenced completion and accepted next work with the exact Task binding in the Tasks
protocol. Preserve Task IDs, manual changes, dismissals, and unrelated fields. Resolve assessment
dates through Calendar preview and promotion.

## Workspace references

`GLOSSARY.md` holds subject language. Define local naming and placement terms in the Module Profile.
`RESOURCES.md` holds external references with their use. `REVISIT.md` is the accepted revisit list;
it schedules nothing.

`templates/` contains the ordinary teaching types and the mathematics cheatsheet type. Ordinary
types use `preamble.tex`; the cheatsheet uses `mathematics-cheatsheet-preamble.tex` and
`chatgpt-logo.tex`. Start from the matching type. A module may add functional macros, environments,
or notation shortcuts; visible shared design changes for ordinary teaching types belong to the seeded set.
For creating, revising, auditing, verifying or packaging a cheatsheet, follow
`docs/40 Cheatsheet Procedure.md`; its artifact constraints govern the configured layout.
