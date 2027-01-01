# File saved courses

NTULearn acquires and keeps the originals. Academic OS files verified
editions in the Module. Neither a sync nor a filing decision proves
completion, withdrawal, a deadline or a meeting.

## Configure

Use a private configuration as in [the example](../academic-os.config.example.json).
Set `ntulearn.coursesPath` to the producer’s course inventory and
`libraryRoot` to its physical private library. Use absolute paths. Key
`bindings` by exact provider course ID. Give each the matching `module`
and a `role` such as `lecture` or `tutorial`. A Research target must also
match the course ID in its Project Definition. Leave sites without academic
targets in the private collection.

For ambiguous new material, set `ntulearn.codexPath` to an authorized local
Codex executable. It sends selected excerpts and related teaching units to
GPT-6 Luna at maximum effort. The daily job uses GPT-6.2 Sol Low
from the next Singapore morning for unresolved decisions and new placements.
Astra Low checks the latest verified placements from the following week, including
older Unclassified copies. Each pass can keep or correct a destination.
Both require matching source and copy bytes. Saved owner choices take precedence.
Completed checks leave the queue. A file already reviewed by Sol goes straight
to weekly review and one reviewed by Astra needs no further automatic check. For a new attachment the reader can compare
similar filenames and approved destinations in that Module. Follow the
established placement unless the source supports a broader correction.
Prefer an existing category or propose a descriptive Resources category
supported by issued material. Use Unclassified only as a last resort.
Filing reconsiders listed Unclassified attachments and caches unchanged evidence.
For a broader correction supply reviewed `--decisions` for affected editions.
Set `replaces` to each current destination and supply its revised placement.
Preview first. The publisher retains former copies, updates managed links
and appends history. Leave referenced images and local edits in place.

A revised attachment with prior editions uses GPT-6.3 Astra at low effort.
Scheduled filing queues a verified retained correction until the next Monday
in Singapore. It can recover the edition after a later pull replaces the listing.
An automatic attempt reserves the edition before the call. After a failed
attempt use manual filing or reviewed decisions. A missing receipt
holds the correction for review without a model call. After two failed attempts on the same packet, scheduled runs wait for the next Singapore week. Manual retry remains available. Each model call has
two read-only tools for preliminary inspection of prepared excerpts, ZIP
member names and prior placements. Stop once the evidence suffices. Never
execute, extract, edit or solve issued material. Software checks
its proposed role, links and destination before writing. If unavailable,
review the item or retry after restoring access. Exact decisions and clear
companions need no model. Use Poppler and Tesseract for PDF text and OCR
on the Mac. Filing requires a C compiler and atomic exchange on the volume.

## Reader usage

Check `readerAttempts` on the filing report. Each row includes the model,
effort, elapsed milliseconds, edition IDs, retry flag, outcome and reported
usage. Cached input and reasoning are already part of the totals. Missing
usage stays null. The per-site `runs` entries repeat the same attempts.

A call is one model invocation for up to six items with shared course context.
Long excerpts split into smaller batches. Tool inspections within the same
invocation count separately under `inspections`. Filing processes every
pending batch without a per-run or weekly quota.
Older configurations may retain `ntulearn.filingBudget`. The reader ignores it.
Omit `codexPath` for deterministic and reviewed work only.

Filing records attempts before calling the reader. Preserve the private
`filing/filing-reader.json` ledger across restarts. Failed calls can retry
immediately on the next invocation. Weeks start Monday at midnight in
Singapore for usage reporting. The ledger keeps the latest 512 replies. Older replies remain available by evidence digest in the private filing directory. Reuse requires the same edition and context.
Filing rechecks destinations, links and copies even on a cache hit.

Read the printed heading when a course, week, tutorial number or stream
conflicts. A teaching week and a tutorial number can differ. Review the
listed original before supplying a decision. Look in the enabled Projects
workspace under `10 Briefs` for project instructions.

## Manual filing

```sh
academic-os imports preflight --config "$config" --json
academic-os imports status --config "$config" --json
academic-os imports file --config "$config" --preview --json
academic-os imports file --config "$config" --json
```

Preflight checks routes. Status checks saved evidence or the configured
schedule. Filing always uses the saved evidence, including archived sites,
independently of the scheduled roster. Add `--site KEY` to file one site.
Preview may read files and invoke the reader. It leaves academic files
unchanged. Exit 2 from filing means some work needs attention. Check
`gaps`, the site issues and `galleries` for individual recording exceptions.
Retry the same command after resolving them. Other sites can finish.

## Local lecture registration

Set `ntulearn.lectureSourcesPath` to an absolute `lectures.json` in an
owner-only directory outside Drive, Git and the collection. Use the
enrolled course IDs and one `lec` binding per active Module. Optionally
point `ntulearn.lectureChecksPath` at the producer's private review receipt.
Remove both keys to stop the handoff. Keep prior editions and returned notes.

Run `academic-os imports register --config "$config" --preview --json`
and inspect `registrations`, `duplicates` and `gaps`. Omit `--preview`
to commit. Full filing runs registration after releasing its filing lock.
The existing refresh runs it after both service pulls and records its
outcome separately. Single-site filing and reviewed overrides leave it to
the next refresh. Registration needs no campus access, reader or live pull.

Keep local lecture PDFs under `10 Learning Materials/10 Lecture Materials`.
A new lecture needs printed course and unit evidence. Keep the original
and give a later copy the same stem with `_Annotated` or `_Revised`.
Matching content must confirm the relationship. A conflicting or edited
copy stays in place. Check the specific gap in `filing/lecture-status.json`
under private state. Retry after restoring the verified bytes or resolving
the unit. Preserve the private pending plan and recovery file during repair.

The v4 register's optional `local` field identifies the Module, bound site
hash, role and parent edition. A local source uses its own identity and
a null attempt. Registration checks the Source Map and register on disk
before publishing the v1 `lecture-sources` file. Each row identifies the
site, target, Module-relative path, file hash, edition, role, week, topic
and related edition. Unknown context stays null.

The optional v1 `lecture-checks` receipt must bind those exact feed bytes
and each cited source, lesson, plain text, video and review by digest.
Registration checks page bounds and the filed copy before adding a
separate Markdown note. A stale result waits for the next receipt. An edit
to a companion stays in place. A new reviewed edition gets its own file.

## Saved site evidence

`Course.md` and `Sync status.json` identify the course and attempt. The
receipt binds `Source manifest.json` by SHA-256. Check each unique path,
source identity, size and digest. A verified partial pull admits only its
verified subset manually. A refusal cannot retire old work. Site, source,
version and digest identify an edition across a reorder or rename.

Open `NTULearn.html` or `NTULearn Tutorial.html` from the mounted Module.
Use the listed local copies and notice excerpts. Read the original before
acting on a changed date. Keep issued answers separate from attempts.

## Weekly recordings

NTULearn produces and freezes the lesson during `ntulearn pull KEY`. It owns
caption selection, speech recognition, screen reading and week-based dates.
Academic OS reads the finished files in `recordings.json`. It checks identity
and bytes, assigns names and restores missing files. It can repair a moved
video link when the recording and lesson content still match. Keep personal
edits. Compare any reported conflict before choosing a replacement.

A visual entry adds `markdownPath`, `markdownSha256` and `assets` together.
Every asset names an in-site `path`, its `sha256` and a `name` of that digest
plus `.png` or `.jpg`. The body references each once under `./assets/`.
`dateBasis` is `teaching-monday` only for a known teaching week without a
recording date. Otherwise omit it. A week without evidence remains unfiled.

Open `NTULearn.html` or `NTULearn Tutorial.html` and choose a week.
A verified Markdown lesson can show its first topic alongside the session
date and purpose. An estimated Monday carries an unknown-date label.
If a recording disappears during a verified course refresh, filing reports
a gap. The same site's index can still open an existing local lesson.
It omits unverified media and personal headings. Retry with the original
files to restore the links. A disconnected source cannot refresh the page.

Use a Markdown reader with TeX support. **Play recording** opens the private
video on this Mac. **Plain text** opens the local TXT. Keep each lesson and
its `assets` directory together. Keep manual changes outside generated pages.

## Review a source

Inspect a contested edition, its neighbors and the named teaching units.
Use `--decisions "$reviewed"` with a private JSON array of reviewed
`proposals` from preview. Each row needs the exact `edition`, `evidence`
and a `decision` of `curated`, `notice` or `source-only`. Only a curated
row has a `placement`. Follow [the shape](../src/curation/records.ts).
For a retained attachment include its `archive` site ID, source identity
and private receipt digest. Never use a reused filename as proof of identity.

Filing checkpoints the copies, Source Map and append-only register in
private state before publishing. A retry verifies the before and after bytes
and resumes an interrupted exchange. Keep the checkpoint, exchange files
and originals on conflict. Preserve personal edits and verify the intended
version before resuming. A previous decision alone cannot satisfy a missing
copy or link. A repair reports `planned` in preview and `applied` after
publication. `matched` confirms the existing decision and any required
placement. For `interrupted`, read the site gap and retry the same decision.
A copy or link may already be present. A pending checkpoint identifies the
reviewed editions it admitted. A different placement for one of those
editions is disputed. Other decisions stay unadmitted until evaluated.
Earlier checkpoints can resume without asserting per-decision admission.

## Research intake

An active URECA binding can queue a programme document when the printed
heading identifies its purpose and exactly one immutable receipt matches.
Keep the existing `10 Source Materials/10 Programme and Project/NTULearn`
folder. Inspect `research[].placed`, `recorded` and `pending` in preview.
Each new edition has its own ID and source row. A retry can finish an
interrupted register exchange or restore missing registered bytes.
Resolve edited copies, competing citations and ambiguous material by hand.
Filing leaves the Project Definition, Research Map, Tasks and claims alone.

Cite the course link, `SHA-256 <digest>` and
`NTULearn/Source editions/<source>/<receipt>.json` in the project's Source
Register. Only after checking that a page change leaves the academic content
intact, add `Reviewed equivalent receipt NTULearn/Source editions/<source>/<receipt>.json`.
Keep the original receipt and registered copy. Both are checked.

## Schedule

Omit all three schedule settings to keep morning disconnected. Manual access
and saved bindings do not enroll a site.

For a deliberate opt-in, select the active cohort, use the producer’s
`schedule-sites KEY[,KEY]` for the exact roster, arrange its watchdog at
05:00 Singapore time and set `ntulearn.schedulePath` to its absolute
`latest.json`. Set `ntulearn.scheduledCourseIds` to exactly the enabled
course IDs. Set `ntulearn.weeklySchedulePath` to the separate
`weekly/latest.json`. Run preflight and check status before the 06:00 morning run.
Only enabled,
active targets with matching current attempts can enter filing. A changed
roster, future start or stale receipt cannot release work. Before 05:30 an
older start is pending. After that it is missed. A later successful start
can catch up. To disconnect, remove all three settings, unload the producer jobs and
use `schedule-sites off`.

With either new setting the daily log at `logs/<attemptId>.json` must
contain the same run and the attempted sites' access results. A login
failure can leave an older mirror. An empty outline counts as current only
when the daily log says `empty`, the completed receipt reports zero entries
and zero gaps, and the matching verified manifest is empty. A partial
receipt remains pending. The next daily run checks the site again.
If a reachable daily site has a verified partial manifest, weekly lessons
can still file. Open the paths in `filing.weeklyOnly`. Ordinary filing
and its page refresh wait for complete evidence.
The weekly window starts on Saturday at 20:00 Singapore time. Version 1
weekly evidence requires identical `weekly/<attemptId>/run.json` bytes and
the digest of each site's frozen recording list. After three hours a
running attempt counts as interrupted. Opening the ordinary library never
substitutes for that evidence. Daily-only configurations retain the earlier
receipt format. Keep the latest good lesson and resolve any reported gap.

Inspect `routine morning --json` for `filing.processed`, `pending`, `failed`,
reader calls, changed lessons and timings. These lists identify individual
sites. Use `imports.sites` to group them by academic target.

## Paired exercise

Use the producer’s isolated `first`, `revised` and `future` outputs with
two synthetic sites. Supply an optional installed CLI path after the
fixture mode and both directories.

```sh
node scripts/verify-import-pair.mjs --lesson "$producer_output" "$new_private_directory"
```

Require the disconnected run to leave the first copy untouched. Compare
manual and scheduled results for the revised room notice, two distinct PDFs,
six edition decisions and identical map links. The immediate repeat must
leave the register unchanged and hash no unchanged source files. The
`--lesson` mode requires the equation, crop, plain text and local video link
after the library moves. Check one week jump and one link each to the
lesson, TXT and current video on the tutorial page. Use `--no-lesson` for
the basic producer fixture.
For a producer with weekly output, include `outage`, `mixed` and `unchanged`.
Require a pending unvisited site, a working tutorial alongside a locked
lecture, catch-up, re-lock and a lesson arriving despite zero daily transfers.
