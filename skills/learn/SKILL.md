---
name: learn
description: Teach or grade a Module or explicit personal workspace. For a named lesson in a known Module, read this skill and run /usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>" --lesson "<unit or block>" in the same first call.
disable-model-invocation: true
argument-hint: '[module code | "absolute teaching-folder path"] [what to work on]'
---

# Learn

For an authorized workflow audit, use [Finish history](../finish/references/history.md).
Resolve separately installed Finish and Cheatsheet skills from the skill catalog.

For a published cheatsheet or issued formula sheet, read
[Find an entry during study](../cheatsheet/SKILL.md#find-an-entry-during-study)
with the Module rules, Profile and current `10 Learning Materials/30 Personal Notes/support/*/manifest.json`
paths in one call. If Cheatsheet is unavailable, compare the selected PDF to
its manifest or recorded digest, inspect the printed page and show the actual
crop when requested. Teach from the verified passage.

For a named lecture, practice question or grade in an established Module, use
its resolved absolute root and exact unit or block (`Practice A` for `Practice A Q4`).
If given only this skill's path, `cat` it and run the reader in the same call.

```sh
/usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>" --lesson "<unit or block>"
```

Use [routes.md](routes.md) for folder discovery, personal workspaces, recordings,
continuation, finals, artifacts, records, Tasks, Finish or an older reader.
The direct route below covers mapped PDFs. Use `sourceMap.selection`. For an
absent or ambiguous match, narrow the full map to the requested activity.
For a stock tutorial, use the named block across its units. A sibling block that
shares its file gives scope context. Use `--target` for other blocks in those units.
Stop on refused controls or blocking placeholders. Name the resolved folder.

Apply the checked router, Profile, procedure, shared and local preferences in
order. For each `stock: true` entry, use the rules on this page and skip
opening its file. Read returned `text` in place and follow its applicable local
pointers. Reuse checked controls while current.

### Read only the requested sources

- Batch mapped issued pages, shared instructions and figures, permitted scheme,
  selected attempt, and matching prior work. Use current, ordinary contained files.
  Check the latest allowed scope before reading keys or attempts. For an original
  document request, open the exact file in the current chat with `open_in_codex`
  when available. Distinguish queued from visible. Continue from checked bytes.
- Read the full physical pages mapped to the requested part together with
  `pdftotext -f FIRST -l LAST -layout FILE -`. Translate printed numbers first.
  Render figures and unclear notation. A restriction on a different page
  requires no crop. Never guess a cut or stop at the first scoring lines.
- If a page also holds reserved answers, show only the verified region. Use
  `pdftoppm -singlefile -png -f N -l N -r 144 -x X -y Y -W WIDTH -H HEIGHT FILE`
  with pixel boundaries checked at 144 dpi. Read that crop visually. If the
  boundary is uncertain, skip the key and give a justified estimate.
- Include relevant ordinary files at `lesson.priorWork.path` or `paths`.
  Check their scope, date, source edition and supersession. Use `replacedPaths`
  only to trace corrections before reusing earlier work. Records report coverage.
  Credit unaided understanding only where the evidence establishes it.
- For `status: "fallback"`, a missing path or a legacy map entry, narrow the search
  to the selected activity, issued source directory or relevant `records/`.
  Under a custom route, follow its record pointers. Batch the known reads while
  resolving missing ones. Apply the same practice limits to prior work and keys.

Use the Module's statement before its intuition. Start at the main source's depth,
preserve course notation and vocabulary, and label reconstructed or unverified steps.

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
