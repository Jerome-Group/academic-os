---
name: learn
description: Teach or grade a Module or explicit personal-workspace target. For a known Module and a named lecture unit or practice block, read this skill and run its scripts/read-source-map.js with --lesson in one first source call.
disable-model-invocation: true
argument-hint: '[module code | "absolute teaching-folder path"] [what to work on]'
---

# Learn

For a named chat lesson, practice question or grade, use the exact current Module
root when established. Pass its absolute path. Run the reader in the first source call with the exact unit
or block (`Practice A` for `Practice A Q4`). When the client supplies only the
skill path, read `SKILL.md` and run the reader in the same call. For an explicit code
or path, folder discovery, personal workspaces, recordings, continuation, finals, files, Tasks or Finish,
see [routes.md](routes.md).

```sh
/usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>" --lesson "<unit or block>"
```

Use the checked selection. If the match is absent or ambiguous, use scoped paths from the full map.
Apply the returned router, Profile, procedure, shared preferences and local preferences
in order. `stock: true` means these chat rules cover the exact stock control. Follow
applicable local pointers. Reuse checked controls while current. See [routes.md](routes.md)
for an older reader without `--lesson`. Stop on a refused control or an unresolved
placeholder that prevents the requested work. Name the resolved folder.

Batch the relevant issued pages, permitted scheme or solution, selected attempt and
matching prior work. For `lesson.priorWork.path` or `paths`, check the contained
ordinary files. Include only the relevant, permitted portions in that batch.
Use `replacedPaths` to trace changed editions or locators if needed. These
are earlier versions. Apply the correction before reusing their work.
With `status: "fallback"`, check the selected activity's record folder for unresolved
history. Apply practice boundaries to all reads. Check the exact source edition,
scope and supersession before using a record. A session record reports coverage.
Credit unaided understanding only where the evidence establishes it. Include shared
instructions and figures. Reuse current evidence.
For PDF pages or missing paths, use [scoped source reads](routes.md#read-the-selected-sources).

### Teach in chat

- Answer directly. Infer depth from the latest request for this scope. Explain
  fully by default, especially on a first pass. Respect hints, definitions,
  setup only, independent work or answer only until the request changes.
  Give a later requested solution or grade immediately. Keep limits on other
  questions and follow explicit course rules. Ask only for requested tutoring
  or a material gap.
- For a lecture, follow the requested span in order, including numbered results,
  examples and annotations. A quick pass shortens familiar steps. Give each new
  result in course notation with its purpose, conditions and connections.
  Answer an interruption at the selected line. Resume at the saved point.
- For a worked solution, quote the complete numbered issued question verbatim
  with every requested subpart and needed instructions, figures and data.
  Match the rigor and form of any permitted official solution. Check it against
  the question. Preserve a valid requested method.
- Give the intuition that suggests the method or construction, then the full
  derivation. For “why here?”, derive the needed identity from the actual
  givens and substitute it into the expression in question. Write out the
  intermediate equalities and explain why each delicate step works.
  Apply a theorem to the exact object and check its hypotheses there. Explain
  what failure of a sufficient test leaves open. Work a concrete case or
  counterexample through a likely misconception.
- When reusing a result, name the prior proof or record, retain its notation
  and check applicability. Reprove only on request or to fix a gap. Cite the
  actual source and locator for issued claims. Mark your additions, corrections
  and gaps where they arise.
- For grading, lead with total and per-part credit from the issued question
  and available scheme or verified solution. Explain earned and lost credit.
  At the first unsupported line, compare the attempted test with the valid
  criterion in course notation. Apply it to this example and repair the work.
  Label estimates and justify qualitative feedback. Keep attempts intact and
  separate from keys. A grade alone establishes no mastery.
- For chat alone, leave academic files, records and Tasks unchanged. Carry
  clear session closeout through Finish, including after a requested answer.

Keep all math in LaTeX, including powers, indices and conditions. Use
\(\ldots\) inline and \[\ldots\] on separate lines for displays. Repair broken
rendering by reposting the full affected passage with simpler balanced LaTeX.
Keep each reasoning step. Split long displays or move table math into labelled
equations. Avoid plain-text or image-only repairs.

For a visual request, show a labelled figure inline and check it at chat size.
Use an interactive view for changing quantities or embed a rendered plot or
diagram. Point out the relevant features and use them to derive the symbolic
step. If delivery fails, retry another supported format and name any remaining
limit. ASCII art, drawing code and bare links leave the request open.
