---
name: launchd-installation
description: Check LaunchAgent unload, plist replacement and recovery after changes to the shared installer.
---

# LaunchAgent replacement

An accepted bootout can leave the old job registered while it exits. Observe the
label before acting on the plist. A vacant label allows replacement or removal.
An unknown label state, or a registered label with no original plist, requires
operator recovery before another installation attempt.

Build in owned external storage using [verify](../verify/SKILL.md).
Run `node --test dist/test/launchd/install-launchd-job.test.js` and the Services workflow.
Use the occupied, vacant, orphaned and unknown fixtures to check the initial observation.
A failed replacement of an already-vacant job restores its saved plist without registering it.
While unload is pending, require the previous plist bytes and no bootstrap. If unload stays
unconfirmed, require the same bytes and a refusal. A failed plist write leaves the old bytes
in place and restarts the prior job using the confirmed unload. A failed replacement bootstrap
restores the prior bytes and requires a fresh vacancy observation before another bootstrap.

On macOS, repeat with a disposable label and a process that delays exit after receiving
SIGTERM. Observe the prior PID while bootout returns. Drive the compiled installer, read
back the replacement registration, and remove the disposable job after the proof.

Run pstack statechart on [LaunchdReplacement.tla](LaunchdReplacement.tla) with
[normal.cfg](normal.cfg), [view.mjs](view.mjs) and the [pinned TLC setup](../seed-ownership/SKILL.md).
Compare [chart.mmd](chart.mmd). [ignore-unload.cfg](ignore-unload.cfg) must violate
`ReplacementRequiresUnload`. [ignore-recovery-vacancy.cfg](ignore-recovery-vacancy.cfg) must
violate `RecoveryRequiresVacancy` at the attempted prior bootstrap. Bypass each guard in an
owned compiled copy and require its fixture to fail. Suppress the prior bootstrap after a failed
plist write and require the failed-write fixture to fail. Restore and rerun.

`6171c328a644d008fca653efcd7f62969a1c9c1a` is the checked product revision.
[coverage.json](coverage.json) binds exact installer and fixture bytes.
`RequestUnload` maps to bootout, `ObserveAbsence` to the bounded launchd print observation,
and `WriteReplacement` or `WriteFailure` to the atomic plist write result.
`BootstrapFailure` models successful restoration of the saved bytes and the result of observing
vacancy. `RefuseRecovery` leaves an occupied or unconfirmed label alone. `RestartPrior` is the
bootstrap call, with its result in `ObservePriorBootstrap`. The chart hides terminal stutter.
The model starts with one installed job and includes one label, one installer and no competing
writer. First installation, rollback-rename failure, snapshot cleanup and provider health
require separate checks. The synthetic installer fixtures pass a launchctl port. Run
`node --test dist/test/launchd/state-refresh-launchd.test.js dist/test/routine/morning-routine-launchd*.test.js`
for the separate lock ownership, timeout, termination and receipt checks.
