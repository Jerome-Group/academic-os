# V1 acceptance evidence

Accepted on 2026-08-12 against contract version 2.

## Synthetic proof

Direct compiled-CLI tests exercise vanilla and conventional modules; CC-style grouped and flat
tutorials; projects, labs, optional assessments and importer roots; malformed controls, drift,
ambiguity and conflicts. Deterministic crash-injection tests use the mounted executor seam for
every interruption phase. The suite also proves preview and audit do not mutate module trees,
apply is additive, a new final module root is claimed exclusively before journalled publication, conflicts
block, and the Drive client exposes metadata reads only.

The rule-coverage gate compares normative Markdown IDs with machine-recorded evidence emitted
only after rule-specific behavioural assertions pass. Test names and function-entry coverage do
not provide evidence. The gate has a regression proving one omitted rule fails the comparison.
A missing, unobserved or failing rule behaviour fails the gate. `test/privacy/`
checks both ignore rules and the tracked tree for credentials, academic contents and private
runtime state. At V1 acceptance, CI ran format, lint, typecheck, tests, rule coverage and privacy
as parallel jobs bounded to nine minutes, with a one-minute fan-in. Product verification now runs
locally under [the capability verification procedure](agents/capabilities.md).

## Read-only real-module acceptance

Two active and two historical module folders were explicitly audited read-only: conventional and
CC-style archetypes in each lifecycle. Historical acceptance targets remain outside continuous
monitoring; migration mode supplies their historical interpretation. Before/after recursive
metadata digests matched for all four targets.

| Archetype | Exit/outcome | Decisions | Before/after metadata digest |
|---|---|---:|---|
| Active conventional | 1 / deviation | 0 | `bb0c07115c6485e01bffbe0c633643550af553989d57a9c7e84ed505e718b2f7` |
| Active CC-style | 3 / requires decision | 1 | `adfdaf2a5c41b63267431a47478ac3de3c6cffbb8170c6a795cab5fd593604c9` |
| Historical conventional | 3 / historical contract gap | 9 | `b2ef904e8bfd23e49baab27f6e01fb261b4cf6c10c19cbc8f7d14fb2dbddd142` |
| Historical CC-style | 3 / historical contract gap | 6 | `b84d4a162ffe9014022563861cc11908cfe2d8b8c47be54e428a37b4441500f9` |

All required decisions were shown: classify one active undeclared tutorial importer root; classify
nine conventional historical roots covering lecture slides, textbook chapters, personal notes,
tutorials, quizzes, midterms, finals, miscellaneous material and resources; and classify six
CC-style historical roots covering assignments, templates, sources, a journal, course schedule and
research. Each was `MF-ROOT-002` or `MF-IMPORTER-001`, with inventory evidence and the applicability
reason emitted by the private report. The active evidence was “inventory contains undeclared
contextual entry `NTULearn_Tutorial`”; its applicability was Definition-controlled contextual
structure. Each historical item reported “inventory contains the unclassified root directory
<category above>”; root-entry classification applies to every module folder. No private filename,
report or observation is committed here. No module content changed and no repair was attempted.

## Live Tasks round-trip

Verified on 2026-08-18 against one active module's real Google Tasks list, on the mini and under
the Owner's own credentials. `tasks create` pushed a task carrying a do-date, notes and
provenance; the push read back verified and the register row landed with the task ID Google
returned. The Owner ticked the task in Google Tasks on a phone. `tasks refresh` then reported one
updated row and rewrote that row's status to `completed`, leaving the notes and the provenance —
which Google never sees — exactly as the create had written them. No other row in the register
moved, and no list-level state changed.

## Live Textbook-shelf migration

Run on 2026-08-18 against the Owner's real shelf, on the mini. The sweep read 59 books — `Archive/`
and its retired books invisible throughout — and asked about fourteen: eight filenames the codified
naming does not accept, and six default Book keys two books each claimed. The Owner settled all
fourteen in one pass: eight renames, and eleven keys qualified where two books were peers
(`Tao_I`/`Tao_II`, `Jacobson_I`/`Jacobson_II`, `Isaacs_CT`/`Isaacs_FGT`/`Isaacs_Algebra`,
`Alperin_GR`/`Alperin_LRT`, `Stewart_ANT`/`Stewart_Calculus` — two different Stewarts) or where a
manual answers a book that keeps the plain key (`Axler`/`Axler_Solutions`).

The preview reported no blockers. The apply renamed exactly those eight books, none outside the
settled sheet, and wrote 59 entries with checksums pinned; ten journal lines record the run either
side of every move. `textbooks catch-up` then reported 59 books, 59 already indexed, nothing to
append and nothing parked, exiting zero — the baseline the daily pass runs against.

A second pass indexed one book the migration itself produced: the Owner's `Calculus 9e Stewart
Solutions` folder of twenty part-files was merged into a single 1,761-page PDF beside the other
books and settled as `Stewart_Calculus_Solutions`. The catch-up reported 60 of 60 indexed,
nothing parked.

Three folders of part-files then left the shelf on the Owner's instruction, each only after its
merged PDF was proved to carry every page it held. The part-files embed a font whose cmap is
broken, so their text extracts as mojibake and cannot be compared; what was compared instead is
what a reader sees. Every page of every part-file and of each merged PDF was rendered greyscale
and reduced to a 16×16 average hash, and each folder page had to find a merged page within
12 of 256 cells. All three cleared it with room: Axler's 366 pages matched with a worst case of
3 cells and the merged PDF carrying 2 more (a title and a contents page); University Physics'
1,572 matched with a worst case of 5 and the merged PDF carrying 179 more — chapters 15, 37, 38
and 39, which the folder never had; Calculus was built here page for page from its own parts.

Nothing was deleted. The three folders were moved whole to the recovery vault on its separate
volume, which is where module contents go rather than into a Trash that is not a recovery design.
No book was overwritten, and the shelf now holds `Archive/` as its only folder.
