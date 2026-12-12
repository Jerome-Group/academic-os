# Academic workspace observations, September 2026

The review for #221 and #222 covered six active Modules and one Research project.
These observations explain the design choices behind the folder contracts.

## Module practice

Five Profiles add useful requisites, readings, project milestones or textbook alignment. Assessment
tables add policy, coverage and permitted-aid details. These are valid human-facing facts. One
Source Authority table needs actual provenance rather than treating its final substantive column
as evidence. Typography differences in academic-year separators are not identity contradictions.

One Source Map already represents tutorial blocks with exercise locators and explicit missing
solutions. Preserve that structure. The six instruction sets otherwise share a common baseline;
their Teaching Procedure predates the latest cheatsheet addition. Their existing preferences and
ordinary LaTeX templates agree, so the audit supplies no basis for inventing six different standing
learning preferences.

Session records expose two duplicate sequence prefixes and a selection error: several tutorials or
papers can share one lecture unit. A record's existence indicates session coverage, not necessarily
completion or demonstrated understanding. Preserve those distinctions in continuation decisions.

## Research practice

Ordinary work belongs to a supervisor meeting, with its sources, learning, exercises and session
records together. Selected, Owner-adopted work may later enter Research. A session or meeting can
finish with no promotion. The existing live procedures and local decisions already describe this
coherently; the public seed and validator lag them.

The Source Register needs meeting originals, exact copies and scoped extracts. The Research Map
needs stable question/thread identity, meeting work and optional promoted outputs. Local prose,
mathematical vocabulary, supervisor guidance and completed records are not pinned template copies.

## cheatsheet practice

The latest promoted source is self-contained. An isolated build produced the same extracted text
and rendered pages as its live PDF. An older external review failed because its wrapper's included
files were missing. Both observations matter: retain portable compilation and test the review
packet rather than assuming that attaching a top-level file supplies its dependencies.

The successful visual baseline is dense monochrome portrait A4 with native mathematics, strong
section bands, compact question/source labels and distinct problem/solution emphasis. Navigation
is weakened by source-stream ordering, cryptic identifiers and anonymous continuations. Current
layout choices differ from the fixed seed geometry. A shared semantic interface with explicit
artifact constraints is more useful than requiring every module to render identically.

The support tree mixes durable source/review evidence with reproducible output. A directory named
`build` is not deletion authority. Every unique object must be classified before cleanup.
