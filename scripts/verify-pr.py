#!/usr/bin/env python3
"""Run Academic OS verification for a reviewed pull request and publish its status."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

from github_pr_status import PullRequest, StatusPublisher, verify_candidate
from verification_storage import verify_storage

TOOLS = Path(__file__).resolve().parent
EXTERNAL_RUN = TOOLS / "verification_storage.py"
CHECKS = {
    "format:check", "lint", "build", "cheatsheet-runtime:check",
    "learn-runtime:check", "controls:check", "config:check",
}


def verify_result(data):
    if not isinstance(data, dict) or not isinstance(data.get("checks"), list):
        return False
    results = data["checks"]
    if any(
        not isinstance(row, dict) or not isinstance(row.get("action"), str)
        for row in results
    ):
        return False
    completed = {
        row["action"].removeprefix("npm run ") for row in results
        if row.get("outcome") == "passed" and row.get("exitCode") == 0
    }
    return (
        data.get("profile") == "fast" and data.get("outcome") == "passed"
        and len(results) == len(CHECKS) and completed == CHECKS
    )


def run_step(checkout, evidence, name, argv, env):
    output = evidence / f"{name}.log"
    errors = evidence / f"{name}.stderr"
    started = time.monotonic()
    with output.open("xb") as stdout, errors.open("xb") as stderr:
        result = subprocess.run(
            argv, cwd=checkout, env=env, stdout=stdout, stderr=stderr,
            check=False, timeout=1800,
        )
    return {
        "check": name, "exit": result.returncode,
        "duration_seconds": round(time.monotonic() - started, 3),
        "stdout_sha256": hashlib.sha256(output.read_bytes()).hexdigest(),
        "stderr_sha256": hashlib.sha256(errors.read_bytes()).hexdigest(),
    }


def run_checks(candidate, evidence, receipt, external_run, temporary):
    env = os.environ.copy()
    for key in ("GH_TOKEN", "GITHUB_TOKEN", "GITLEAKS", "BASH_ENV", "ENV"):
        env.pop(key, None)
    env["PATH"] = "/opt/homebrew/bin" + os.pathsep + env["PATH"]
    for key in ("TMPDIR", "TEMP", "TMP", "SQLITE_TMPDIR"):
        env[key] = str(temporary)
    commands = [
        ("secrets", [str(TOOLS / "check-secrets.sh"), f"{candidate.base}..{candidate.head}"]),
        ("install", [str(external_run), "npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"]),
        ("build", [str(external_run), "npm", "run", "build"]),
        ("bindings", [str(external_run), "node", "scripts/check-formal-bindings.mjs"]),
        ("project", [
            str(external_run), "node", "dist/src/cli.js", "capabilities", "check",
            "--profile", "fast", "--json",
        ]),
    ]
    for name, argv in commands:
        step = run_step(candidate.checkout, evidence, name, argv, env)
        receipt["checks"].append(step)
        if step["exit"]:
            raise ValueError(f"{name} failed. Read its private log in {evidence}")
    if not verify_result(json.loads((evidence / "project.log").read_text())):
        raise ValueError("Academic OS did not report a pass for every expected check")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("number", type=int)
    parser.add_argument("--head", required=True)
    parser.add_argument("--base", required=True)
    parser.add_argument("--checkout", required=True, type=Path)
    parser.add_argument("--evidence", required=True, type=Path, help="new private directory on RAID0")
    parser.add_argument("--external-run", type=Path, default=EXTERNAL_RUN, help="verified host storage launcher")
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    if args.number <= 0 or any(
        not re.fullmatch("[0-9a-f]{40}", value) for value in (args.head, args.base)
    ):
        parser.error("use a positive pull-request number and full lowercase object IDs")
    try:
        checkout = args.checkout.resolve(strict=True)
        evidence = args.evidence.resolve()
        external_run = args.external_run.absolute()
        if not external_run.is_file() or not os.access(external_run, os.X_OK):
            raise ValueError("Use an executable verified host storage launcher")
        verify_storage(checkout, evidence.parent)
        candidate = PullRequest("Jerome-Group/academic-os", args.number, args.head, args.base, checkout)
        verify_candidate(candidate)
        evidence.mkdir(mode=0o700)
    except (KeyError, OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"Verification refused. {error}")
        return 2

    receipt = {
        "repository": candidate.repository, "pull_request": candidate.number,
        "head": candidate.head, "base": candidate.base, "checks": [], "outcome": "failed",
    }
    try:
        if args.publish:
            publisher = StatusPublisher(candidate)
            receipt["pending_status"] = publisher.pending()
        with tempfile.TemporaryDirectory(dir=evidence, prefix="gate-") as temporary:
            run_checks(candidate, evidence, receipt, external_run, temporary)
        if args.publish:
            receipt["success_status"] = publisher.finish(receipt["pending_status"], "success")
        else:
            verify_candidate(candidate)
        receipt["outcome"] = "passed"
    except (KeyError, OSError, ValueError, subprocess.SubprocessError) as error:
        receipt["error"] = str(error)
        if "pending_status" in receipt and "success_status" not in receipt:
            try:
                receipt["failure_status"] = publisher.finish(receipt["pending_status"], "failure")
            except (KeyError, OSError, ValueError, subprocess.SubprocessError):
                receipt["status_readback"] = "unverified"
    (evidence / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print(json.dumps(receipt, indent=2))
    return 0 if receipt["outcome"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
