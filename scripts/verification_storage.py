#!/usr/bin/env python3
"""Launch Academic OS verification with guarded external working paths."""

import os
from pathlib import Path
import plistlib
import subprocess
import sys


RAID = Path("/Volumes/RAID0")
RAID_UUID = "F6DA11DF-D357-47B3-B549-58EEDCBE0E28"


def verify_storage(*paths):
    volume = plistlib.loads(subprocess.check_output(
        ["diskutil", "info", "-plist", str(RAID)], timeout=30,
    ))
    if (
        volume.get("MountPoint") != str(RAID)
        or volume.get("VolumeUUID") != RAID_UUID
        or volume.get("Internal") is not False
    ):
        raise ValueError("Verify external RAID0 before running or retaining checks")
    device = RAID.stat().st_dev
    for path in paths:
        if (
            path.resolve(strict=True) != path
            or not path.is_relative_to(RAID)
            or not path.is_dir()
            or path.stat().st_dev != device
        ):
            raise ValueError(f"Use a directory on verified RAID0 for {path}")


def main():
    try:
        temporary = Path(os.environ["TMPDIR"])
        verify_storage(Path.cwd(), temporary)
        cache = temporary / "cache"
        cache.mkdir(mode=0o700, exist_ok=True)
        verify_storage(cache)
    except (KeyError, OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"External verification storage refused. {error}", file=sys.stderr)
        return 2

    environment = os.environ.copy()
    for name in ("TMPDIR", "TMP", "TEMP", "SQLITE_TMPDIR"):
        environment[name] = str(temporary)
    for name, directory in (
        ("npm_config_cache", "npm"), ("UV_CACHE_DIR", "uv"),
        ("PIP_CACHE_DIR", "pip"), ("XDG_CACHE_HOME", "xdg"),
        ("NODE_COMPILE_CACHE", "node"),
    ):
        environment[name] = str(cache / directory)
    environment["PYTHONDONTWRITEBYTECODE"] = "1"
    environment["JAVA_TOOL_OPTIONS"] = f'-XX:-UsePerfData -Djava.io.tmpdir="{temporary}"'
    if len(sys.argv) == 1:
        print(f"Verified external working directory {temporary}")
        return 0
    os.execvpe(sys.argv[1], sys.argv[1:], environment)


if __name__ == "__main__":
    raise SystemExit(main())
