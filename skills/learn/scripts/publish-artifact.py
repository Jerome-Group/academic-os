"""Create a reviewed PDF under a bound directory without replacing a name."""

import hashlib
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


def create_pdf(candidate, destination, digest, expected_parent):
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
                write_reviewed_copy(source, candidate.name, stage, digest)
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


def write_reviewed_copy(source, name, stage, expected_digest):
    with os.fdopen(os.open(name, READ_FILE, dir_fd=source), "rb") as inspected:
        info = os.fstat(inspected.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError("Reviewed candidate must be an ordinary unlinked file")
        digest = hashlib.sha256()
        out = os.open(
            "reviewed.pdf", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=stage
        )
        with os.fdopen(out, "wb") as staged:
            while chunk := inspected.read(1 << 20):
                digest.update(chunk)
                staged.write(chunk)
            if digest.hexdigest() != expected_digest:
                raise ValueError("Reviewed candidate bytes changed")
            staged.flush()
            os.fsync(staged.fileno())


if __name__ == "__main__":
    try:
        if len(sys.argv) != 5:
            raise ValueError("Expected a candidate, destination, digest and parent identity")
        create_pdf(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4])
    except FileExistsError:
        sys.exit("Destination PDF appeared during publication; its bytes were preserved.")
    except (OSError, ValueError) as error:
        sys.exit(str(error))
