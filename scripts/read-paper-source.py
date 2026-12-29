"""Read an inventory or a requested subset of that inventory over stdio."""

import hashlib
import json
import os
import plistlib
import stat
import subprocess
import sys
from pathlib import Path


def require(condition):
    if not condition:
        raise ValueError("Check the archive volume, contents and permissions.")


def disk(path):
    return plistlib.loads(subprocess.check_output(
        ["/usr/sbin/diskutil", "info", "-plist", path], timeout=10
    ))


def verify_volume(host, root):
    mount = Path(host["sourceVolume"])
    volume = disk(mount)
    require(disk("/")["VolumeUUID"] == host["hostUUID"])
    require(volume["VolumeUUID"] == host["volumeUUID"])
    require(Path(volume["MountPoint"]) == mount == mount.resolve(strict=True))
    require(mount in root.parents and mount.stat().st_dev == root.stat().st_dev)
    stores = volume["APFSPhysicalStores"]
    require(len(stores) == 1)
    physical = disk(disk(stores[0]["APFSPhysicalStore"])["ParentWholeDisk"])
    require(physical["Internal"] is False and physical["VirtualOrPhysical"] == "Physical")
    require(physical["MediaName"] == host["mediaName"])


def inventory(directory, device, depth=0):
    require(depth <= 12)
    with os.scandir(directory) as entries:
        for entry in entries:
            require(not entry.is_symlink() and entry.stat(follow_symlinks=False).st_dev == device)
            if entry.is_dir(follow_symlinks=False):
                yield from inventory(entry.path, device, depth + 1)
            else:
                require(entry.is_file(follow_symlinks=False))
                if entry.name.lower().endswith(".pdf"):
                    yield Path(entry.path)


def identity(info):
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1)
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def read_pdf(root, path, expected=None):
    require(root in path.parents and path == path.resolve(strict=True))
    before = identity(path.lstat())
    require(before[0] == root.stat().st_dev and 0 < before[2] <= 512 * 1024 * 1024)
    if expected:
        require(before[2] == expected["bytes"])
    digest = hashlib.sha256()
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        require(identity(os.fstat(stream.fileno())) == before)
        first = True
        for data in iter(lambda: stream.read(1024 * 1024), b""):
            if first:
                require(b"%PDF-" in data[:1024])
                first = False
            digest.update(data)
            if expected:
                sys.stdout.buffer.write(data)
        require(identity(os.fstat(stream.fileno())) == identity(path.lstat()) == before)
    row = dict(path=str(path.relative_to(root)), bytes=before[2], sha256=digest.hexdigest())
    if expected:
        require(row == expected)
    else:
        print(json.dumps(row), flush=True)


def main(request):
    root = Path(request["root"])
    require(root.is_absolute() and root.resolve(strict=True) == root and root.is_dir())
    if request.get("ssh"):
        verify_volume(request["ssh"], root)
    if "files" in request:
        for row in request["files"]:
            require(row["path"].lower().endswith(".pdf"))
            read_pdf(root, root / row["path"], row)
    else:
        for path in inventory(root, root.stat().st_dev):
            read_pdf(root, path)


if __name__ == "__main__":
    main(json.load(sys.stdin))
