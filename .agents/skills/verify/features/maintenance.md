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
