---
name: learn
description: Teach or grade a Module or explicit personal workspace. For a named lesson in a known Module, read this skill and run /usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>" --lesson "<unit or block>" in the same first call.
disable-model-invocation: true
argument-hint: '[module code | "absolute teaching-folder path"] [what to work on]'
---

# Learn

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
Stop on refused controls or blocking placeholders. Name the resolved folder.

Apply the checked router, Profile, procedure, shared and local preferences in
order. For each `stock: true` entry, use the rules on this page and skip
opening its file. Read returned `text` in place and follow its applicable local
pointers. Reuse checked controls while current.

### Read only the requested sources

- Batch mapped issued pages, shared instructions and figures, permitted scheme,
  selected attempt, and matching prior work. Use current, ordinary contained files.
  Check the latest allowed scope before reading keys or attempts. For an original
  document request, open the exact file in chat and distinguish queued from visible.
  Teach from checked bytes while the tab is pending.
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
  and available scheme or verified solution. Account for every scoring line
  through the end of the requested part. Check earned and possible totals.
  Explain earned and lost credit.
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
