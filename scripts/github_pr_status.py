"""Check a pull request coordinate and publish its required GitHub status."""

from dataclasses import dataclass
import json
from pathlib import Path
import re
import subprocess
import time


CONTEXT = "local-verification"


def command(args):
    return subprocess.check_output(args, timeout=30, text=True).strip()


def api(endpoint, *fields):
    args = ["gh", "api", "--method", "POST" if fields else "GET", endpoint]
    for field in fields:
        args.extend(["-f", field])
    return json.loads(command(args))


@dataclass(frozen=True)
class PullRequest:
    repository: str
    number: int
    head: str
    base: str
    checkout: Path

    def __post_init__(self):
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", self.repository, re.ASCII):
            raise ValueError("Use the owner and repository name")
        if self.number <= 0 or any(
            not re.fullmatch(r"[0-9a-f]{40}", ref) for ref in (self.head, self.base)
        ):
            raise ValueError("Use a positive pull request number and full lowercase commit IDs")

    @property
    def endpoint(self):
        return f"repos/{self.repository}"


def verify_candidate(candidate):
    pull = api(f"{candidate.endpoint}/pulls/{candidate.number}")
    target = api(f"{candidate.endpoint}/branches/main")
    if (
        pull["state"] != "open"
        or (pull["head"]["repo"] or {}).get("full_name") != candidate.repository
        or pull["head"]["sha"] != candidate.head
        or pull["base"]["ref"] != "main"
        or pull["base"]["sha"] != candidate.base
        or target["protected"] is not True
        or target["commit"]["sha"] != candidate.base
    ):
        raise ValueError("The open pull request must match its current head and protected main")

    git = ["git", "-C", str(candidate.checkout)]
    allowed = {
        f"https://github.com/{candidate.repository}",
        f"https://github.com/{candidate.repository}.git",
        f"git@github.com:{candidate.repository}.git",
    }
    if (
        command([*git, "remote", "get-url", "origin"]) not in allowed
        or Path(command([*git, "rev-parse", "--show-toplevel"])).resolve() != candidate.checkout
        or command([*git, "rev-parse", "HEAD"]) != candidate.head
        or command([*git, "status", "--porcelain", "--untracked-files=all"])
        or command([*git, "merge-base", candidate.head, candidate.base]) != candidate.base
    ):
        raise ValueError("Use a clean checkout at the exact pull request head containing protected main")


def verify_status(endpoint, head, expected_id, state, actor_id):
    for delay in (0, 0.5, 1, 2):
        if delay:
            time.sleep(delay)
        observed = api(f"{endpoint}/commits/{head}/status")
        effective = [item for item in observed["statuses"] if item["context"] == CONTEXT]
        history = api(f"{endpoint}/commits/{head}/statuses?per_page=100")
        matching = [item for item in history if item["context"] == CONTEXT]
        if observed["sha"] != head or len(effective) > 1:
            break
        if any(item["id"] == expected_id for item in matching[1:]):
            break
        if matching and matching[0]["id"] == expected_id:
            latest = matching[0]
            if latest["creator"]["id"] != actor_id or latest["state"] != state:
                break
            if effective and (effective[0]["id"], effective[0]["state"]) == (expected_id, state):
                return
    raise ValueError("GitHub did not report the expected effective local status")


class StatusPublisher:
    def __init__(self, candidate):
        self.candidate = candidate
        self.actor_id = api("user")["id"]

    def pending(self):
        verify_candidate(self.candidate)
        return self._write("pending")

    def finish(self, pending_id, state):
        if state not in {"success", "failure"}:
            raise ValueError("Publish a finishing status of success or failure")
        candidate = self.candidate
        verify_status(candidate.endpoint, candidate.head, pending_id, "pending", self.actor_id)
        verify_candidate(candidate)
        return self._write(state)

    def _write(self, state):
        candidate = self.candidate
        status = api(
            f"{candidate.endpoint}/statuses/{candidate.head}",
            f"state={state}",
            f"context={CONTEXT}",
            f"description=Repository verification, base {candidate.base[:12]}",
        )
        verify_status(candidate.endpoint, candidate.head, status["id"], state, self.actor_id)
        return status["id"]
