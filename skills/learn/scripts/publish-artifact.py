"""Create a reviewed PDF under a bound directory without replacing a name."""

import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import uuid


DIRECTORY = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
READ_FILE = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK


def directory_at(path):
    if not path.is_absolute() or ".." in path.parts:
        raise ValueError("Expected a physical absolute directory")
    fd = os.open("/", DIRECTORY)
    try:
        for component in path.parts[1:]:
            child = os.open(component, DIRECTORY, dir_fd=fd)
            os.close(fd)
            fd = child
        return fd
    except BaseException:
        os.close(fd)
        raise


def verify_input(path, digest, *, parent=None, copy=None):
    with os.fdopen(os.open(path, READ_FILE, dir_fd=parent), "rb") as source:
        info = os.fstat(source.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError("Expected an ordinary input")
        check = hashlib.sha256()
        while chunk := source.read(1 << 20):
            check.update(chunk)
            if copy is not None:
                copy.write(chunk)
        if check.hexdigest() != digest:
            raise ValueError(f"Input changed before publication: {path}")


def create_pdf(artifact, expected_parent):
    candidate, destination = Path(artifact["candidate"]), Path(artifact["pdf"])
    digest = artifact["pdfSha256"]
    parent = directory_at(destination.parent)
    try:
        observed = os.fstat(parent)
        if f"{observed.st_dev}:{observed.st_ino}" != expected_parent:
            raise ValueError("Destination parent changed")
        source = directory_at(candidate.parent)
        try:
            # Stage on the destination filesystem so linking is atomic across
            # separate scratch and workspace volumes.
            stage_name = f".teaching-{uuid.uuid4().hex}"
            os.mkdir(stage_name, 0o700, dir_fd=parent)
            stage = os.open(stage_name, DIRECTORY, dir_fd=parent)
            try:
                out = os.open(
                    "reviewed.pdf", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=stage
                )
                with os.fdopen(out, "wb") as staged:
                    verify_input(candidate.name, digest, parent=source, copy=staged)
                    staged.flush()
                    os.fsync(staged.fileno())
                for item in artifact["inputs"] + artifact["derivatives"]:
                    verify_input(item["path"], item["sha256"])
                verify_input(artifact["source"], artifact["sourceSha256"])
                os.link(
                    "reviewed.pdf",
                    destination.name,
                    src_dir_fd=stage,
                    dst_dir_fd=parent,
                    follow_symlinks=False,
                )
            finally:
                try:
                    os.unlink("reviewed.pdf", dir_fd=stage)
                except FileNotFoundError:
                    pass
                os.close(stage)
                os.rmdir(stage_name, dir_fd=parent)
            os.fsync(parent)
        finally:
            os.close(source)
    finally:
        os.close(parent)


if __name__ == "__main__":
    try:
        for item in json.load(sys.stdin.buffer):
            create_pdf(item["artifact"], item["parent"])
    except FileExistsError:
        sys.exit("Destination PDF appeared during publication; its bytes were preserved.")
    except (OSError, ValueError) as error:
        sys.exit(str(error))
