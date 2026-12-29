# Morning and Shelf

Follow the parent launch and doctor steps. Use isolated file trees, private
SQLite state and temporary launchd homes. Shelf
publication needs a filesystem that supports exclusive rename and atomic
exchange. Use Python 3 with `plistlib` to inspect the job arguments.

```sh
bin/academic-os capabilities verify --workflow maintenance --json --log "$aos_proof/maintenance.json"
```

- [Morning](../../morning-scheduling/SKILL.md) must report a newly due Task on
  a cache hit. Check the same result after deleting the derived database.
  A changed, malformed record must surface and be tried again. A cache hit checks file metadata.
- Check `imports file` against an isolated 06:00 run after opt-in. A normal
  disconnected run must skip all import and gallery work, including retries.
- [Shelf publication](../../textbook-shelf-publication/SKILL.md) must preserve
  concurrent arrivals. After interruption, inspect the journal and captured
  index before resuming.

A plist exercise checks arguments and environment. Check the installed job
and its fresh result separately when the deployment changes.

## Past papers

Use [the paper suite](../../past-papers/SKILL.md) and the [operator
steps](../../../../docs/operator-guide.md#past-papers). Use a private synthetic
archive. Run the compiled job with a test configuration. Verify unique PDF
hashes, retained editions, resume after interruption, no transfer on repeat,
source removal and a failed refresh with the last good mirror intact.
Disconnect the source. Create a fresh Module through `seed`, read the
filed PDF, Source Map and Curation Register, retry and compare digests and
modification times. Hold ambiguous covers, revisions and concurrent edits.
Inspect the four calendar entries without loading a test job.
