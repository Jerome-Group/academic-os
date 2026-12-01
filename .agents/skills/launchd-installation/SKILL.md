---
name: launchd-installation
description: Check LaunchAgent unload, plist replacement and recovery after changes to the shared installer.
---

# LaunchAgent replacement

An accepted bootout can leave the old job registered while it exits. A replacement attempted
at that point can be rejected, including an immediate recovery attempt.

Build in owned external storage using [verify](../verify/SKILL.md).
Run `node --test dist/test/launchd/install-launchd-job.test.js` and the Services workflow.
While unload is pending, require the previous plist bytes and no bootstrap. If unload stays
unconfirmed, require the same bytes and a refusal. A failed replacement restores the previous
bytes before trying to register the old job. An occupied label prevents a second bootstrap.

On macOS, repeat with a disposable label and a process that delays exit after receiving
SIGTERM. Observe the prior PID while bootout returns. Drive the compiled installer, read
back the replacement registration, and remove the disposable job after the proof.

Run pstack statechart on [LaunchdReplacement.tla](LaunchdReplacement.tla) with
[normal.cfg](normal.cfg), [view.mjs](view.mjs) and the [pinned TLC setup](../seed-ownership/SKILL.md).
Compare [chart.mmd](chart.mmd). [ignore-unload.cfg](ignore-unload.cfg) must violate
`ReplacementRequiresUnload`. [ignore-recovery-vacancy.cfg](ignore-recovery-vacancy.cfg) must
violate `RecoveryRequiresVacancy`. Bypass each corresponding guard in an owned compiled copy
and require its fixture to fail. Restore and rerun. Refresh [coverage.json](coverage.json).

`RequestUnload` maps to bootout, `ObserveAbsence` to the bounded launchd print observation,
and `WriteReplacement` to atomic plist installation. `BootstrapFailure` models restoration of the
saved bytes, including the possibility that the attempted registration left a job visible.
The model covers one label, one installer and no competing writer. The native journey checks
launchd registration and process identity. An installed job's provider health requires separate proof.
