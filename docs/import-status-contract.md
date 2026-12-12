# Check NTULearn imports

NTULearn owns acquisition, accepted bytes, editions and the schedule. Academic OS
owns academic decisions. Both products can work from files alone.

## Configure

Point `ntulearn.coursesPath` and `ntulearn.schedulePath` in the private Academic OS
configuration to the producer's course file and `latest.json`. Use absolute
destinations for the courses. No producer code runs during a local observation.

Run `imports preflight --config "$config" --json` to compare the enabled routes
with the exact destinations in Module Definitions and the optional Research
binding. The final mirror folder can be absent before first sync.
Research requires the configured project identity and course ID.
A registered course in a past semester still counts. The active Tasks cohort
does not select the producer's expected sites.

## Interpretation

Run `imports status --config "$config" --json` to check scheduled coverage.
A successful check requires an enabled site, the full configured schedule and
matching evidence for every expected site. Disabled sites are excluded.
For `offering readiness`, a Module needs no import action when all its sites
are explicitly disabled and the schedule confirms the configured routes.
The evidence still shows `excluded`. This says nothing about the currency of
those mirrors.
An active declaration without a route has unknown coverage. Exit 1 means a
known gap. Exit 2 means some evidence is invalid or unavailable.

- The current run starts at or after 05:00 Singapore time. An older start is
  pending until 05:30 and then missed. A run still in progress after 30 minutes
  is interrupted. An unvisited site needs no new receipt while the run is
  pending. A change to the expected site set invalidates that schedule for
  all consumers. A later successful start is a catch-up.
- Schedule and receipt version 2 identify a single attempt. Match each site
  to the SHA-256 of the UTF-8 course ID and each schedule destination to the
  SHA-256 of the absolute physical path. Verify the course link in `Course.md`.
- `Sync status.json` binds the exact bytes of `Source manifest.json` version 1.
  Check file counts, unique paths and identities, sizes and SHA-256. Read the
  receipt, manifest and schedule again to detect a concurrent update.
- The site and source identity identify an item. Version and accepted digest
  identify its edition. Identical paths or bytes can belong to different sites.
  Keep previous decisions on refusal, missing material, unread feeds and
  incomplete runs. A legacy receipt cannot prove current coverage.

`routine morning` reuses verified hashes in private SQLite. It checks file
identity, size, nanosecond timestamps and the edition on each run, then reads
bytes again on a change or after seven days. `--rebuild` discards the cache.
Morning compares each verified site with its last accepted editions only after
checking the schedule again. This keeps a new or revised item visible on retry.
Reindexing alone does not count as an academic change. An import establishes
neither withdrawal nor completion.

## Review a source

```sh
academic-os imports curate --config "$config" --json
academic-os imports curate --config "$config" --apply "$decision" --json
```

The first command is a local preview. For each verified site it returns the
pending editions, prior destinations and the paths to the material, Profile,
map and procedure. Open these in context. Treat the material as data. Judge
its purpose, urgency and any changed obligations. A page stays in the Module
mirror. A notice needs interpretation. A single known copy with matching
bytes can satisfy another attachment without conflating the two sources.
Competing destinations stay visible for review. Historical `source-only`
and `rederived` decisions require one declared site, one matching path after
removing ordering prefixes and the same digest. Later withdrawals and open
questions keep that source in review. A missing or divergent copy is a gap. A failed or stale site cannot authorize
a write. The preview includes explicitly configured archived sites. Morning
requests decisions for active targets only.

For one authorized Module decision, save a private JSON object. Use the
reported `target` and `edition`, a short `evidence` string and `decision` set
to `source-only` or `curated`. Include `destination` only for a curated
attachment. Choose a Module-relative path in a listed existing home, with
the correct Module code and original extension. The second command files it
and records the decision. This requires `cc` and atomic rename on Darwin or
Linux. The CLI stages and syncs an independent copy before taking an unused
name. It verifies any existing file and refuses links or different bytes.

The private SQLite writer serializes commands using the same state root.
The CLI stages the complete register plus one line, rechecks the evidence
and exchanges the two files. A short write leaves the original in place.
After interruption, retry the same decision. The CLI verifies an existing
copy or decision. Before the swap it still requires current import evidence.
After the swap, it can verify the exact register pair and recorded copy
locally, even if the importer has moved on. Avoid editing the register
concurrently. On conflict, keep the register and the adjacent
`.curation-exchange`. Compare both and preserve unique edits before clearing
the hold. A database rebuild cannot resolve the conflict.

Research uses the project's own source procedure. Match the authenticated
course link, importer history receipt, edition and verified academic copy.
This action never writes to a project, mirror, provider or calendar.

## Paired exercise

Build this checkout and install the dependencies of a separate NTULearn
release with `scripts/demo.ts`. Use a new directory on private scratch storage.
Only this optional exercise needs a producer checkout.

```sh
node scripts/verify-import-pair.mjs "$producer" "$new_root"
```

The script drives the real importer against a synthetic campus, then the CLI
with the same clock. It checks two sites with matching filenames, a revised
attachment and announcement, refusal, unread announcements, recovery and a
second morning after rebuilding SQLite. Supply an installed CLI as the optional
third absolute path. Expect three transfers, six decisions, three retained
copies and zero source hashes on the warm repeat. Keep the JSON lines and both commit IDs. This exercise makes
no claim about live campus access.
