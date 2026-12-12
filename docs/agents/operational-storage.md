# External operational storage

Use a private `--storage-policy <absolute-path>` for LaunchAgents on designated external
storage. Supply it again on reinstall. The guard refuses an unavailable mount, UUID mismatch
or unverified image backing before starting the child.

Keep `stateRoot`, build, dependencies, temporary files, caches and retained evidence on verified
external storage. The guard sets `TMPDIR`, `TMP`, `TEMP`, `SQLITE_TMPDIR` and child cache paths.
It keeps guarded Operations logs at `logRoot/operations-server.log`. LaunchAgent plists stay
under `~/Library/LaunchAgents`; OS and authentication files follow their own requirements.
Check hardcoded child paths separately.

## Private policy

Create the file with owner-only permissions. Precreate every named path. Use exact mounted paths and UUIDs reported by `diskutil info -plist`; for an attached disk image, also identify its physical backing volume with `hdiutil info -plist`.

```json
{
  "schemaVersion": 1,
  "configPath": "/Volumes/EXTERNAL/config/academic-os.config.json",
  "stateRoot": "/Volumes/EXTERNAL/state/academic-os",
  "tempRoot": "/Volumes/EXTERNAL/tmp/academic-os",
  "cacheRoot": "/Volumes/EXTERNAL/cache/academic-os",
  "logRoot": "/Volumes/EXTERNAL/logs/academic-os",
  "requiredVolumes": [
    { "mountPoint": "/Volumes/EXTERNAL", "volumeUUID": "EXPECTED-UUID" }
  ]
}
```

For a disk image, add its mounted volume to `requiredVolumes` with `backing`:

```json
{
  "mountPoint": "/Volumes/IMAGE",
  "volumeUUID": "IMAGE-UUID",
  "backing": {
    "mountPoint": "/Volumes/PHYSICAL",
    "volumeUUID": "PHYSICAL-UUID"
  }
}
```

List the physical volume too when it holds the config or other policy roots. The guard resolves every policy path, confirms its filesystem device matches a required mounted UUID, checks the config's `stateRoot`, and checks an image's attached device and backing file's filesystem device. A directory left behind at the mount path on the system volume does not satisfy the mount check. Precreate the roots; the runner creates only its named cache subdirectories after validation.

## Move state and verify

1. Identify current jobs and state roots. Stop affected jobs. Retain configuration, plists,
   original state, journals, locks, receipts and logs.
2. Copy with metadata. Independently compare source and destination inventories, hashes, link
   targets and protected metadata. If an OS attribute cannot be copied exactly, keep its original
   recovery archive and record the unverified live difference.
3. Set the private config and policy paths together. Build from the selected checkout. Preview
   the installer with `--dry-run`. Preserve and verify any stale unloaded plist before retiring it.
4. Install and inspect the exact job. Confirm the receipt, state or Operations log appears on the
   designated volume. Check the service through its ordinary client.
5. In an isolated fixture or stopped service, exercise a missing mount and wrong UUID. Confirm
   refusal before child writes. Restore the correct volume and confirm recovery.

Keep source recovery until independent byte and metadata checks and live readback pass. Retire
only exact owned paths with no service, worktree or evidence dependencies.
