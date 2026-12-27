# Research Procedure

The ordinary flow is supervisor meeting -> learning or exercises -> session record. Research
promotion is an optional gated follow-up. A meeting can contain any number of sessions.

Render all math in LaTeX, including quoted math, powers, indices and conditions.
Keep quoted wording, labels and mathematical notation exact. Use
\(\ldots\) inline and \[\ldots\] on separate lines for displays. If rendering
breaks, repost the full passage with simpler balanced LaTeX. If the delimiters
show as text, switch to a supported pair such as `$$…$$` for displays.
Keep each reasoning step. Split long displays or move table math into labelled
equations. Avoid plain-text or image-only repairs.

For a visual request, show a labelled figure inline and check it at chat size. Use an interactive view
for changing quantities when available, or embed a rendered plot or diagram.
Check the output and explain what to trace and how it gives the symbolic step.
If delivery fails, retry a supported visual format and name any remaining limit.
ASCII art, drawing code and bare links leave the visual request open.

## Practice boundaries

If the Owner requests hints or independent practice, respect that limit on the exact question
or set, including worked examples that would reveal its answer. A later request for an answer
or grade lifts the limit for its stated scope. Keep the Owner's attempt independent from keys and
generated walkthroughs. Read mapped pages in full when permitted. For a mixed page, inspect
only a rendered crop with verified boundaries at the chosen resolution. If the boundary
is unclear, skip the key and justify any estimate.

## Meeting cycle

Use the calendar-confirmed folder in `20 Supervisor Meetings/`. It contains `Meeting.md`, `Sources/`,
`10 Learning/` and `20 Exercises/`. `Meeting.md` records lifecycle status, the agenda, attributed
guidance, decisions, assignments, follow-ups and promotion decisions; it is not the teaching
transcript.

Route durable mathematical work to one meeting before writing. Source-led learning, source-free
Owner questions, exploratory mathematics and research discussion use `10 Learning/`; assigned
problems use `20 Exercises/`. Continue the existing unit or set when it matches. When no meeting
owns the work, answer in chat and park durable placement for Owner selection.
Maintenance, canonical source intake and Deliverables follow their own routes.

Create only the next few confirmed meeting folders. A calendar occurrence needs no empty folder
months in advance.

## Session records

For a teaching or exercise session, use one sequential record in the relevant area's
`records/` from `60 Templates/session-record.md`. Before new work or continuation, consult the
latest records, existing artifacts and relevant established proofs for the exact unit or set.
Use matching work and verification where the sources and scope agree. One unit or set may
have several sessions. The record distinguishes:

- `kind: session` — guided work or coverage;
- `kind: understanding` — the stated scope was demonstrated unaided.

Records name the source passage, Owner question or supervisor assignment that started the work;
Source IDs and locators appear only when used. They also name artifacts, what landed, unresolved
work and promotion candidates. Replacements append with the original record's number in
`supersedes`. Keep the plan and actual discussion time with its evidence grade. Record preparation,
rendering, and verification elapsed separately when evidenced. Keep the exact Task binding and
readback with the record or Finish receipt.

## Learning

Use `10 Learning/` for source-led reconstruction, source-free Owner questions, exploratory
mathematics and research discussion. Create one numbered unit for the bounded subject, not for each
invocation. Continue the same unit across later sessions and add a new record each time.

Read `60 Templates/preferences.md` for standing project preferences. This procedure governs
interaction and artifacts, including when an older local preferences file calls for mandatory
questioning. The Owner's latest request sets the mode and scope within the governing integrity
rules. Give the direct answer or a complete explanation by default. State the source's result
or exact Owner question, then explain the intuition and the derivation. Reuse relevant earlier
arguments and address likely traps as they arise. Keep numbered results and examples on a quick
pass. For a proof, motivate the construction and show how it closes the argument. Derive
the needed identity from the givens and substitute it into the expression in question.
Check each hypothesis on the object the theorem acts on. Write out the intermediate
equalities. Show what a failed test
leaves open. Use a concrete case to explain a subtle choice. Answer at the missing
step and resume at the interrupted point. Name the earlier proof or record when
reusing a result, with its notation, conditions and scope. Ask only for requested tutoring or when a missing decision changes the result.

In source-led work, follow source order and identify actual Source IDs and locators. In
source-free work, preserve the exact Owner question or supervisor assignment and follow the
dependencies. Distinguish source claims, independent reasoning and unverified steps. Use
`60 Templates/learning-walkthrough.tex` for a durable walkthrough.

## Exercises

Use `20 Exercises/` for supervisor exercises and assigned problem sets. One numbered folder
per set can span several sessions. Preserve an existing Owner attempt as `_Attempt`. When asked
to grade it, lead with the total and per-part credit. Reconcile every scoring line
through the end of the requested part with earned and possible totals.
At the first unsupported step, show what the written line computes or leaves unproved.
Work that step correctly beside it in course notation. Compare both results explicitly.
Avoid guessing an unwritten method. Explain earned and lost marks. Justify
estimates and qualitative assessments. Use
`60 Templates/graded-feedback.tex` for durable feedback when part of the session.

Work the requested questions directly unless the Owner requests another mode. Quote the complete
issued question, including shared instructions, subparts, figures and tables, before its solution.
For a durable writeup use `60 Templates/exercise-solutions.tex`. Use available issued solutions,
supervisor guidance and relevant established results to govern notation and proof form.
Show what suggests the method or construction, unpack
the compressed steps and likely trap, check the hypotheses and give a full derivation or proof
and the answer to each part. When switching methods on the same problem, show
briefly where the solutions agree. On a follow-up, expand the selected inference first.
Cite earlier proofs when reusing them and retain their notation and hypotheses.
Identify reconstructed steps and unresolved parts. Check the rendered statement against the
issued source. Use `60 Templates/exercise-concepts.tex` for a separate concepts consolidation
grounded in the session records. Generated solutions and observed coverage establish no
unaided demonstration.

## Session closeout

Use the installed Finish skill for an Owner request to close the session. Pass the meeting,
stable Research Map thread, exact unit or exercise set, basis, and any pending receipt. Compile
and inspect authorized durable artifacts. Check the mathematics and source locators and park
unresolved outputs. On continuation, use the latest matching record and recover its pending Finish effects before dependent writes. Answer an independent chat question while native timing is pending.

Reconcile evidenced completion and accepted next work with the exact Task via the Tasks
protocol. Preserve manual changes and dismissals. Meeting settlement and promotion retain their
own authority.

## Research promotion

`70 Research/` holds selected project-facing results; it is not the ordinary working or teaching
workspace. Promotion may follow a session in the same invocation or later, but only when the Owner
has explicitly selected and adopted the material. Promotion requires:

1. the Owner selects a concept, argument or synthesis worth retaining;
2. the relevant session records and every applicable Source locator are complete;
3. the Owner reconstructs or rewrites the mathematics, checks applicable sources and explicitly adopts it;
4. assistance is recorded when material;
5. a promotion record from `60 Templates/promotion-record.md` names the meeting inputs and target.

Reusable concepts go to `70 Research/10 Concepts/<thread>/` from
`60 Templates/research-concept.tex`. Synthesis, proof work and project-facing mathematical PDFs go
to `70 Research/20 Research Notes/<thread>/` from `60 Templates/research-note.tex`. Meeting PDFs
remain where they were created.

A session closes normally without promotion. Record a candidate or `none`; neither creates a
Research artifact or leaves the session incomplete.

## Research Map, Questions and Claims

The Research Map joins stable threads to meeting units, exercise sets, session records and promoted
artifacts. It creates no separate teaching workspace. Update it after paths exist.

`QUESTIONS.md` holds mathematical unknowns. `CLAIMS.md` holds candidate, checked, refuted or
superseded statements. A Claim becomes checked only from an Owner-adopted Research artifact with
verified locators; a meeting session alone cannot check it. `GLOSSARY.md` holds subject language.

## Meeting settlement

After the meeting:

1. attribute guidance and settle every assignment row;
2. ensure each learning or exercise session has a record;
3. reconcile accepted or explicitly completed meeting work under the Tasks protocol in `AGENTS.md`;
4. resolve an exact meeting or deliverable date only through Calendar preview and verified promotion;
5. perform only promotions whose Owner selection and adoption are already explicit;
6. obtain Owner confirmation;
7. mark the meeting confirmed and verify all registered paths.

Never infer completion, acceptance, a do-date, a confirmed meeting or a promotion from coverage or
an unattended closeout.

An unconfirmed cycle remains in `20 Supervisor Meetings/` with honest `Meeting.md` status.
Incomplete mathematics can remain there with honest artifact status.
No Research promotion is required for settlement.
