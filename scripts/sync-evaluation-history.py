#!/usr/bin/env python3
"""Import Codex and T3 histories into the private Academic OS corpus."""

import argparse
import base64
import importlib.util
import os
from pathlib import Path
import plistlib
import re
import shlex
import subprocess
import sys
import tempfile
import zlib


SCRIPTS = Path(__file__).resolve().parent
T3_READER = SCRIPTS / "evaluation-t3-source.py"
HOST_LABEL = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,95}")
BOOT_UUID = re.compile(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}")

spec = importlib.util.spec_from_file_location("evaluation_history", SCRIPTS / "evaluation-history.py")
history = importlib.util.module_from_spec(spec)
spec.loader.exec_module(history)


def t3_sources(config, profiles):
    history.regular_private(config)
    history.require(config.stat().st_size <= 32768, "Use a small private T3 source list")
    data = history.json.loads(config.read_bytes())
    history.require(data["version"] == 1 and 1 <= len(data["sources"]) <= 32, "Invalid T3 source list")
    names = {profile.profile for profile in profiles}
    result = []
    for source in data["sources"]:
        profile, home, volume = source["profile"], Path(source["home"]), source["volumeUUID"]
        ssh = source.get("ssh")
        history.require(history.LABEL.fullmatch(profile) and profile not in names and home.is_absolute()
                        and BOOT_UUID.fullmatch(volume) and (ssh is None or HOST_LABEL.fullmatch(ssh)),
                        "Invalid or duplicate T3 source")
        names.add(profile)
        result.append(argparse.Namespace(profile=profile, home=home, volume=volume.upper(), ssh=ssh,
                                         via=None, full=False, timeout_seconds=history.timeout_seconds(
                                             source.get("timeoutSeconds", history.DEFAULT_TIMEOUT_SECONDS))))
    return result, data.get("storeVolume")


def t3_command(source):
    payload = history.READER.read_bytes() + b"\n" + T3_READER.read_bytes()
    history.require(len(payload) < 128000)
    code = base64.b64encode(zlib.compress(payload, 9)).decode("ascii")
    owner = str(Path.home())
    guard = f"""
import base64, os, plistlib, subprocess, sys, zlib
from pathlib import Path
volume = plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil', 'info', '-plist', '/']))
if volume['VolumeUUID'].upper() != {source.volume!r} or os.getuid() == 0 or str(Path.home()) != {owner!r}:
    sys.exit(1)
scope = {{'__name__': 'evaluation_t3_source'}}
exec(compile(zlib.decompress(base64.b64decode({code!r})), 'evaluation-t3-source.py', 'exec'), scope)
scope['t3_main']()
"""
    sandbox = '(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write-data (literal "/dev/null"))'
    command = [
        "/usr/bin/env", "TMPDIR=/dev/null", "SQLITE_TMPDIR=/dev/null",
        "/usr/bin/sandbox-exec", "-p", sandbox, "/usr/bin/python3", "-I", "-B", "-c", guard, str(source.home),
    ]
    if source.ssh is None:
        return command
    return ["/usr/bin/ssh", "-T", "-o", "ConnectTimeout=8", "-o", "BatchMode=yes",
            "-o", "StrictHostKeyChecking=yes", "-o", "ServerAliveInterval=15",
            "-o", "ServerAliveCountMax=3", source.ssh, "exec " + shlex.join(command)]


def collect(db, source, kind):
    result = {"profile": source.profile, "source": kind}
    try:
        with db:
            if kind == "codex":
                update = history.refresh(db, source)
            else:
                update = history.refresh(
                    db, source, source_command=lambda: t3_command(source), source_reader=T3_READER,
                    source_identity=source.volume,
                )
            total, archived = db.execute("""
                SELECT count(*), count(CASE WHEN e.archived=1 THEN 1 END)
                  FROM heads h JOIN editions e USING(edition) WHERE h.profile=? AND h.present=1
            """, (source.profile,)).fetchone()
        result.update({name: update.get(name, 0) for name in ("added", "updated", "unchanged", "absent")})
        result.update(outcome="completed", indexed=total, archived=archived)
        for name in ("injected", "stoppedMessages", "legacyMessages", "omittedMessages", "incompleteMessages",
                     "unindexedRolloutIds", "unsupportedFiles", "unsafeFiles"):
            if update["stats"].get(name):
                result[name] = update["stats"][name]
    except history.PROBLEMS:
        result.update(outcome="failed", error="source-unavailable")
    latest = db.execute("SELECT observed FROM refreshes WHERE profile=? ORDER BY run DESC LIMIT 1",
                        (source.profile,)).fetchone()
    if latest:
        result["lastSuccessAt"] = latest["observed"]
    return result


def checked_status(status):
    root = Path(os.environ["AOS_EXTERNAL_WORK_ROOT"]).resolve(strict=True)
    history.require(status.is_absolute() and status.parent.resolve(strict=True) == status.parent
                    and status.parent.stat().st_dev == root.stat().st_dev
                    and status.parent.stat().st_uid == os.getuid()
                    and not status.parent.stat().st_mode & 0o022
                    and all(not (p / ".git").exists() for p in status.parents),
                    "Status must use private external state storage")
    if os.path.lexists(status):
        history.regular_private(status)


def checked_store(store, volume):
    root = Path(os.environ["AOS_EXTERNAL_WORK_ROOT"])
    if store.stat().st_dev == root.stat().st_dev:
        return
    history.require(isinstance(volume, dict), "Specify the separate corpus volume")
    mount = Path(volume["mountPoint"])
    info = plistlib.loads(subprocess.check_output(
        ["/usr/sbin/diskutil", "info", "-plist", str(mount)], stderr=subprocess.DEVNULL, timeout=15,
    ))
    history.require(mount.is_absolute() and mount.resolve(strict=True) == mount
                    and info.get("MountPoint") == str(mount) and os.path.ismount(mount)
                    and info.get("VolumeUUID") == volume["volumeUUID"] and info.get("Internal") is False
                    and store.stat().st_dev == mount.stat().st_dev
                    and mount.stat().st_dev != Path.home().stat().st_dev,
                    "Separate corpus volume unavailable")


def publish(status, result):
    fd, stage = tempfile.mkstemp(prefix=f".{status.name}.", dir=status.parent)
    try:
        with os.fdopen(fd, "w") as output:
            output.write(history.encoded(result) + "\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(stage, status)
    finally:
        if os.path.lexists(stage):
            os.unlink(stage)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fleet", type=Path, required=True)
    parser.add_argument("--t3-sources", type=Path, required=True)
    parser.add_argument("--status", type=Path, required=True)
    args = parser.parse_args()
    checked_status(args.status)
    started = history.now()
    results = []
    status = {"schemaVersion": 1, "startedAt": started, "sources": results}
    try:
        store, profiles = history.fleet(args.fleet)
        t3, volume = t3_sources(args.t3_sources, profiles)
        checked_store(store, volume)
        with history.database(store, "review") as db:
            for kind, sources in (("codex", profiles), ("t3", t3)):
                for source in sources:
                    results.append(collect(db, source, kind))
    except history.PROBLEMS:
        status["error"] = "collector-unavailable"
    completed = sum(item["outcome"] == "completed" for item in results)
    if results and completed == len(results) and "error" not in status:
        outcome = "completed"
    else:
        outcome = "partial" if completed else "failed"
    publish(args.status, {**status, "finishedAt": history.now(), "outcome": outcome})
    return 0 if outcome == "completed" else 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (KeyError, OSError, ValueError):
        print("History status unavailable", file=sys.stderr)
        sys.exit(2)
