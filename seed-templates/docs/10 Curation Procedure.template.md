# Curation Procedure

For a Module with `00 Module Admin/01 Module Records.json`, read the exact selected
records through `migration read-records --root <module-root> --json`. For Definition,
ordered Source Map or Textbook changes, prepare a canonical JSON record envelope in
private scratch. Use `module records preview` then `module records apply` with the same
`--config`, `--semester`, `--module`, `--role`, `--candidate`,
`--expected-selector-sha256` and `--candidate-sha256`. Proceed only for an Owner-authorized
content change. Preserve other roles; Textbook append keeps every existing extraction in
order. Keep retained YAML and immutable history. Task records use the provider-aware Task
writer. When no record selector exists, follow the legacy YAML steps below.

Everything an importer has left for MODULE_CODE, decided and recorded. One pass walks each importer
root in full, gives every item it finds a line in `00 Module Admin/20 Curation Register.jsonl`, and
copies out the files that belong in the module's own directories under their curated names.

One procedure, whatever invoked it: an unattended morning pass and an ad-hoc "curate" run the same
steps against the same register. The Owner being present changes one thing, said where it applies.

Read `docs/00 Structure and Naming.md` first. Destinations and curated names are its rules; this
procedure decides which of them an item gets.

Before writing, name the importer items read, copies created or replaced, and register append
positions. Importer bytes stay unchanged and the register is append-only. Authorization for the
requested pass persists through precedented reversible decisions; ask only for an unresolved
classification, conflict, or overwrite choice.

## Identity

Two things together identify an item, and the pass establishes both from the files in front of it:

- **The unnumbered source path** — the item's path inside its importer root with the `NN ` prefix
  stripped from every segment, folders included. The number is an ordering that shifts when
  material is inserted upstream or renumbered; the name behind it is what stays.
- **The checksum** — sha-256 of the file's bytes, computed by this pass.

Whatever an importer or an earlier pass cached about a file is one run's working note. The bytes on
the mount and the register are the two authorities here, and a pass leaves nothing behind but its
own decision lines.

## The walk and the join

Walk every importer root the Module Definition declares, in full. An importer only adds and only
touches what changed, so the mirror is the complete picture of what has arrived; the register's
newest timestamp may narrow the walk by modification time, and where the two disagree the walk
decides.

**A mount artifact is not an item.** A dot-named file and a zero-byte `Icon\r` are the mount's own,
never the importer's — `docs/00 Structure and Naming.md` says why. The walk passes over them, so
each takes no line, is neither curated nor parked, and is left exactly as it is.

Join each item found against the register on both halves of its identity, taking the first row that
answers:

| The join | What it means | What the pass does |
| --- | --- | --- |
| Standing line `withdrawn` | The source has come back | A new item; classify it |
| Path and checksum both known | Already decided | Leave it — the standing line covers it |
| Path known, checksum new | An **update arrival** | Decide it again; a changed decision supersedes, a re-reached one takes no line |
| Checksum known, path new | Known bytes, filed twice upstream | `source-only`, its evidence naming the original decision |
| Neither known | A new item | Classify it |

Every item the mirror holds ends the pass carrying a line. A standing line whose source the walk
did not meet is the join running the other way, and it ends in a `withdrawn` line — **When a source
has left** says when you may write one.

## Classification

Two kinds of file, and only one of them costs judgment.

**The importer's own writing is `source-only`, deterministically** — the course page, the sync
stamp, announcements, item pages, folder pages, and any stand-in marked
`<!-- ntulearn: nothing to copy -->`. These are the mirror describing itself.

The sync stamp's content is not rederived into a module doc, however often the importer rewrites it.
The Profile cites the stamp rather than a day read out of it, because a day copied out is stale by
the next sync — so a Profile naming the stamp is citing it correctly, and one quoting its date is
carrying a value that was wrong by the following morning.

**Attachments are classified by precedent.** The register is the rule book: find the lines whose
items match the one in front of you — same importer folder, same kind of material, same role in the
module — and decide as they decided. With the Owner present, an item with no precedent is a
question to ask in the session; their answer becomes the line's evidence, and so the precedent the
next pass follows.

Park when the register offers nothing to follow, and park when it offers two things that disagree.
Settling a precedent is a decision, and a decision is the Owner's.

## Sequence numbers

A curated name's number is read from the source's own naming — the item's title, or the
attachment's own filename. A mirror folder's `NN ` prefix is the importer's ordering, and never the
number in a curated name.

A source that numbers itself nowhere is an ambiguity: park it, and the Owner's ruling on that one
item is the precedent every later item of its kind reads.

## The five decisions

| Decision | The item | The line also carries |
| --- | --- | --- |
| `curated` | Belongs in the module's own directories as a renamed copy | its destination |
| `source-only` | Stays in the mirror and is read there | — |
| `rederived` | Its content went into module docs, notes or the profile rather than into a copy | the derived artifacts' paths |
| `withdrawn` | Its source has left the mirror, so the item is closed | — |
| `requires-decision` | Parked | what was ambiguous, in its evidence |

`rederived` is what much of a mirror actually earns: the item was worked, its content is now
somewhere in the folder, and no verbatim copy was the right output. Recording it closes the item as
firmly as a copy does, and one line carries every artifact the work produced — **One source, many
artifacts** below is the shape that most often reaches for `curated` by mistake.

**An update arrival supersedes on one condition.** Compare the placed copy against what the earlier
line placed. Byte-identical — nothing has been done to it — the new bytes replace it and a
superseding line records that. Anything else — annotated, graded, edited, moved away — parks, and
the placed copy holds its ground.

**A standing divergence is told, not decided.** Compare every standing `curated` line's placed copy
against the source it names, whether or not anything arrived. A copy differing from a source nothing
has re-issued — its source still hashes to what the line recorded, and the copy was annotated,
graded or edited after it was placed — is a fact about the module's own material rather than a
question about what to curate. Report it with both digests and leave the source and the copy
where they are. It takes no line, because the `curated` decision that placed the copy still stands. The morning run
reports it in `noted`; a session with the Owner present says it and moves past. The update arrival
above is the other case, and that one parks. The walk is over `curated` lines: a `rederived` line
closed its item and named what the work produced, so it owes no comparison and reports no
divergence.

## When a source has left

An open item whose source the walk did not meet gets a `withdrawn` line: the source is gone from the
mirror and the item is closed. That line says that and only that. Whatever the item already placed
stays exactly where it is, and a `withdrawn` line supersedes nothing, so the line that placed the
copy remains the record of where the item went. A withdrawn item is settled for every later pass, so
a pass that still finds nothing leaves it alone — which is how a source that is never coming back
stops being reported every morning.

**Withdraw only from a walk that completed.** Every importer root the Module Definition declares was
read end to end, or there is no withdrawal to write. A root that would not read, or an importer that
half-ran, leaves a mirror missing sources the site still holds; closing those items would end a
module's history on the strength of a failed sync. A walk that could not finish reports the failure
and withdraws nothing.

**Many standing sources gone at once is an ambiguity.** One departure is the site renaming or
removing a page. A handful together is the mirror rather than the material, so park them with the
evidence — how many standing lines lost their source, and which roots they sit under — and let the
Owner say which it was.

**The first withdrawal in a module is the Owner's.** With no precedent to follow, park it as any
other unprecedented decision is parked; their ruling becomes that line's evidence, and the precedent
every later departure reads.

A source that reappears carries no memory of the withdrawal. The withdrawn line closed the item, so
the file walks in as a new item and is classified from scratch.

## Two sources, one item

Two files in the mirror can be the same lecture, sheet or handout. What separates them decides
whether the module ends up holding one copy or two.

**A clean copy and an annotated copy are two artifacts.** The clean one is what the module issued
and the annotated one is what happened in the room, so both curate: the annotated copy takes the
clean one's number and topic and adds `Annotated`, and neither line contests the other's. The
number and the topic are read from the clean copy, so an annotated copy that arrives before its
clean counterpart parks.

**Two live paths are two issues of one artifact.** The site reissued the material and left the
earlier copy standing, so both walk in as new items and both build one curated name. The newer
issue curates and the earlier is `source-only`, its evidence naming the issue that took the name.
Which is newer is read from the source — a release date in the filename, a stated revision, one
text carrying the other's with more added — and that date belongs to the evidence rather than to
the name, so a Learning record, a `40 Source Map.yaml` entry or a task pointing at the curated copy
survives the reissue. Where the earlier issue is already placed, the newer replaces it and
superseding lines record both, under the comparison an update arrival gets: a placed copy that has
been worked on holds its ground and parks.

Park two sources holding different material — those are two items, not two issues of one — and park
two sources where nothing says which is newer.

## One source, many artifacts

One file in the mirror can be worked into several files in the module — a combined document cut into
a chapter apiece, questions separated from solutions. The section above is the other direction: there
two sources build one or two artifacts, and here one source builds many.

**One source worked into several artifacts is one `rederived` decision.** It names every artifact
the work produced in `derived`, and closing the item there is what settles it. Reaching for
`curated` once per artifact records something else: each of those lines says its destination holds
this source's content, and a chapter cut out of a document does not, so every later walk compares
the two, finds the difference the work put there, and reports a divergence nothing can settle.

**A whole copy among the cuts is still `curated`.** A source cut into chapters is often also placed
whole, and that copy is a real curated decision — its bytes are the source's bytes, so comparing
them means something. Decide per destination: what holds the source's own bytes keeps its `curated`
line, and what does not is one of the `derived` artifacts.

**A split already filed as many `curated` lines is corrected by appending.** The `rederived` line
arrives after them and supersedes them, and every line already written stays exactly where it is as
the record of what was decided when. With the Owner absent, report the split rather than correcting
it: rewriting a module's standing decisions is a decision.

## Naming and destinations

A `curated` decision takes its destination and its curated name from
`docs/00 Structure and Naming.md`, and both freeze in the register line at the moment of the
decision. That line is the record of where the item went and what it is called, so a later rename
or move contradicts it — a correction to show the Owner, rather than routine work.

## The register line

One line per decision, appended, JSON:

```json
{"schema_version":3,"source_id":"Lectures/Graph Theory/slides.pdf","integration":"ntulearn","role":"lecture","source_path":"03 Lectures/03 Graph Theory/slides.pdf","checksum":"<sha-256 of the source bytes>","decision":"curated","destination":"10 Learning Materials/10 Lecture Materials/MODULE_CODE_Lecture_03_Graph_Theory.pdf","evidence":"Follows the standing precedent for lecture slides.","timestamp":"2026-08-17T06:04:11Z"}
```

- `schema_version` is 3 — the version that carries `withdrawn`. Version 1 and version 2 lines are
  valid history, read as they stand; nothing rewrites them.
- `source_id` is the item's unnumbered identity. An importer line's `source_path` is its path inside
  that root as walked. Integration `user` or a name ending `-manual` marks a manual origin and may
  retain the absolute path where the Owner supplied it. `checksum` is the sha-256 this pass computed. A
  `withdrawn` line carries no `checksum`:
  its source is not there to read, and the digest of bytes nobody hashed is an assertion.
- `integration` is the declared key under the Module Definition's `sources`. The example uses
  `ntulearn`, whose `destination` is `NTULearn`. `role` says what the item is to this module.
  For a manual origin, `integration` is `user` or names its source with a `-manual` suffix.
  It does not declare an importer root.
- `destination` is module-relative and belongs to `curated` lines. A `rederived` line carries the
  derived artifacts' paths in `derived` instead, and a `withdrawn` line carries neither.
- `evidence` says why — the precedent followed, the Owner's words, the module ADR the rule lives
  in, or what was ambiguous.
- `timestamp` is the ISO 8601 instant of the decision; `supersedes` names the event this one
  replaces, and a `withdrawn` line names none.

Historical `owner-download` is a manual-origin spelling. Read its absolute source locator as an
Owner-supplied file; write new manual lines as `user` or `-manual`. The exact historical UTC spelling
`YYYY-MM-DD HH:mm:ssZ` is read with a `T` separator in memory. Keep both original spellings on disk.

If a historical line lacks the `timestamp` key, preserve that line. Reconcile only after proving
all its other fields valid and the source and any placed copy still match its recorded checksum.
Append one version 3 event with the same decision, placement and every unknown field, a current
`timestamp`, `reconciliation:"original-decision-time-unrecorded"`, and
`supersedes:"raw-sha256:<hex>"`. Hash the earlier line's exact UTF-8 bytes without its LF or CRLF
terminator; require a unique earlier match and no prior reconciliation. Evidence says the original
decision instant was unrecorded and identifies the fresh source/copy proof. The append records no
new decision or copy. Check that each numeric JSON token in both lines survives number parsing and
serialization with the same spelling, including nested unknown fields. If one does not, preserve
the original and park the reconciliation for separate evidence. A null, empty or malformed old
timestamp is not this case.

The register is append-only history, and a superseded line stays where it is. Reading the file top
to bottom is how this module's precedent is reconstructed.

**A `source-only` decision re-reached takes no line.** Supersession records that a decision
changed, and a `source-only` line says the item stays in the mirror and is read there — so an update
arrival you decide `source-only` again is finished when you have decided it, and a second identical
line adds no precedent for a later reader to reconstruct.

Every other decision still appends, because each of them records something the arrival changed: a
`curated` line's copy was replaced, a `rederived` line's artifacts were worked again, a
`requires-decision` line carries the evidence this arrival gave the Owner.

The importer's sync stamp is the item this comes up on every run. Decide it, record nothing, and
report nothing: nothing happened that the Owner is owed.

## Parking

Parking is the item's outcome, never the pass's. The pass finishes everything unambiguous, and each
parked item is left exactly as it is — nothing copied, nothing renamed — with a `requires-decision`
line whose evidence names what was ambiguous about it.

Open `requires-decision` items are the first thing the next pass presents: in the session when the
Owner is present, in the run's report when not. One odd file is a question waiting, and the morning
around it is still curated.
