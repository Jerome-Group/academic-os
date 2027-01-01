#!/usr/bin/env python3
"""Install the weekly history sync as a user LaunchAgent on the collector."""

import argparse
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile


LABEL = "com.jerome-group.academic-os.evaluation-history"
SYNC = Path(__file__).resolve().with_name("sync-evaluation-history.py")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--launcher", required=True, type=Path)
    parser.add_argument("--fleet", required=True, type=Path)
    parser.add_argument("--t3-sources", required=True, type=Path)
    parser.add_argument("--status", required=True, type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    paths = [args.launcher, args.fleet, args.t3_sources, args.status]
    if os.getuid() == 0 or any(not path.is_absolute() for path in paths):
        raise ValueError("Use a user session and absolute paths")
    if not Path("/etc/localtime").resolve(strict=True).as_posix().endswith("/zoneinfo/Asia/Singapore"):
        raise ValueError("The collector must use the Asia/Singapore system time zone")
    for path in (args.launcher, args.fleet, args.t3_sources, SYNC):
        if not path.is_file():
            raise ValueError("The launcher, release and private config files must exist")
    if not args.status.parent.is_dir():
        raise ValueError("Create the private external state directory before installing")
    launch = [str(args.launcher), sys.executable, "-I", "-B", str(SYNC),
              "--fleet", str(args.fleet), "--t3-sources", str(args.t3_sources),
              "--status", str(args.status)]
    plist = plistlib.dumps({
        "Label": LABEL,
        "ProgramArguments": launch,
        "StartCalendarInterval": {"Weekday": 4, "Hour": 9, "Minute": 0},
        "Umask": 0o077,
    })
    if args.dry_run:
        sys.stdout.buffer.write(plist)
        return
    subprocess.run([str(args.launcher)], stdout=subprocess.DEVNULL, check=True, timeout=30)
    directory = Path.home() / "Library/LaunchAgents"
    directory.mkdir(mode=0o700, exist_ok=True)
    target = directory / f"{LABEL}.plist"
    domain = f"gui/{os.getuid()}"
    probe = subprocess.run(["/bin/launchctl", "print", f"{domain}/{LABEL}"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if probe.returncode == 0:
        raise ValueError("The history LaunchAgent is already loaded")
    if os.path.lexists(target):
        if (target.is_symlink() or not target.is_file() or target.stat().st_uid != os.getuid()
                or target.stat().st_mode & 0o077 or target.read_bytes() != plist):
            raise ValueError("Existing history LaunchAgent differs. Inspect before replacing.")
        bootstrap(domain, target)
        return
    fd, stage = tempfile.mkstemp(prefix=f".{LABEL}.", dir=directory)
    try:
        with os.fdopen(fd, "wb") as output:
            output.write(plist)
            output.flush()
            os.fsync(output.fileno())
        os.link(stage, target)
    finally:
        os.unlink(stage)
    bootstrap(domain, target)


def bootstrap(domain, target):
    subprocess.run(["/bin/launchctl", "bootstrap", domain, str(target)], check=True)
    subprocess.run(["/bin/launchctl", "print", f"{domain}/{LABEL}"], stdout=subprocess.DEVNULL, check=True)
    print(target)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"History LaunchAgent installation failed ({error})", file=sys.stderr)
        sys.exit(2)
