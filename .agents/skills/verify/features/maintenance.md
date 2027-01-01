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

## Local dashboard

Use [the dashboard suite](../../local-dashboard/SKILL.md) and its
[operator steps](../../../../docs/operator-guide.md#local-dashboard).
Start `bin/academic-os dashboard serve --config "$config" --port 0` on
an isolated academic configuration. Check the printed URL and compare
the page to `bin/academic-os dashboard status --config "$config" --json`.
Check open work from the current Task writer, undated items, archive counts and refresh deferral during edits.
Compare module bars with the Source Map. Test Singapore midnight, tentative and revised profile dates and missing plans.
Follow a latest file into its matching Filing decision. Check hidden notices,
collapsed targets, protected image guidance and video details by lesson date. Compare resolved calls and pricing coverage on Overview and Stats.
Filter Filing by topic and module on private HTTPS. Queue an existing folder,
a new Resources category and guidance alone in a fixture. Refresh after
filing and verify the destination, prior bytes and confirmed status.
Verify an unavailable history source raises an alert without
rendering chat content. Check sign-in and recovery after a manual retry.
Use the course filter and expand one site. A locked lecture and a
successful tutorial must stay distinct. Remove one producer receipt and
reload. The other channels must remain visible. Restore it, refresh and
verify recovery. Check that no input changed and that the view contains
no source content, raw errors, paths, hidden courses or account IDs.
For private HTTPS, open the pinned MagicDNS name and port on another
tailnet device. Require a trusted certificate and compare to loopback.
Verify the listener stays local, Funnel is off for this address and
unrelated routes are unchanged. Test a revoked pin and recovery.
Open Schedule, Usage and Stats. Compare Usage to the hourly and daily
groups in status JSON. Select a model and reader, then switch metric and
group by day. Refresh and clear the model. Check the 24-hour boundary,
partial cache splits, empty results and redaction of unknown labels. Verify Singapore boundaries, a price tier,
one interrupted week rollover and a damaged history alongside a healthy
current ledger. Confirm that a missing reading shows no invented value.

Exercise [manual delivery](../../manual-delivery/SKILL.md) with an isolated
home and the fixture producer. Check both roles, all eligible targets, a
held pull, real filing and refresh without a second dispatch. Verify
an HTTPS selection cannot cross origins. Never approve
a live pair for a fixture.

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
