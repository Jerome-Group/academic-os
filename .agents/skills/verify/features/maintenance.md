# Morning, repository maintenance and Shelf

Follow the parent launch and doctor steps. Use isolated file trees, private
SQLite state, fake GitHub responses and temporary launchd homes. Shelf
publication needs a filesystem that supports exclusive rename and atomic
exchange. Use Python 3 with `plistlib` to inspect the job arguments.

```sh
bin/academic-os capabilities verify --workflow maintenance --json --log "$aos_proof/maintenance.json"
```

- [Morning](../../morning-scheduling/SKILL.md) must report a newly due Task on
  a cache hit. Check the same result after deleting the derived database.
  A changed, malformed record must surface and be tried again. A cache hit checks file metadata.
- [Repository maintenance](../../repository-repair-admission/SKILL.md)
  must leave failed verification visible and prevent an unreviewed merge.
  Inspect the private check receipt. Test doubles cannot establish live admission.
- [Shelf publication](../../textbook-shelf-publication/SKILL.md) must preserve
  concurrent arrivals. After interruption, inspect the journal and captured
  index before resuming.

A plist exercise checks arguments and environment. Check the installed job
and its fresh result separately when the deployment changes.
