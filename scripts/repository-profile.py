#!/usr/bin/env python3
"""Resolve the repository's schema and verify a committed candidate."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]
SKILLS = Path(".agents/skills")
CHECK_NAMES = (
    "secrets", "install", "build", "formal-bindings", "fast", "capability-lookup",
)


def pointer(value):
    path = Path(value)
    location = ROOT / path
    if (path.is_absolute() or ".." in path.parts or location.is_symlink()
            or not location.is_file() or not location.resolve().is_relative_to(ROOT)):
        raise ValueError(f"Invalid repository file pointer: {value}")
    return path


def read_model_cases(record):
    path = pointer(record["supplemental_model_cases"])
    supplemental = json.loads((ROOT / path).read_text())
    if not isinstance(supplemental, dict) or set(supplemental) - set(record["subsystems"]):
        raise ValueError("Supplemental cases must belong to registered subsystems")
    for name, cases in supplemental.items():
        if not isinstance(cases, list) or not cases:
            raise ValueError(f"{name} needs a nonempty supplemental case list")
        formal = record["subsystems"][name]["formal"]
        configs = {formal["config"], *formal["controls"]}
        for case in cases:
            model = pointer(case["model"])
            config = pointer(case["config"])
            expected = case["expected"]
            if (model.parent != SKILLS / name or model.suffix != ".tla"
                    or config.parent != model.parent or config.suffix != ".cfg"
                    or str(config) in configs):
                raise ValueError(f"{name} needs distinct owned model configurations")
            if expected is not None and not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*", expected):
                raise ValueError(f"{name} has an invalid expected model result")
            configs.add(str(config))
    return supplemental


def profile():
    record = json.loads((ROOT / "repo-schema.json").read_text())
    if (type(record["schema_version"]) is not int or record["schema_version"] != 1
            or type(record["proof_version"]) is not int or record["proof_version"] != 1
            or record["profile"] != "formal"):
        raise ValueError("Expected repository schema v1, formal profile and proof v1")
    capabilities = record["capabilities"]
    cli, feature_map, _ = (pointer(capabilities[key])
                           for key in ("cli", "feature_map", "verify_skill"))
    if record["verification_adapter"] != {
        "schema": [str(cli), "schema"],
        "verify": [str(cli), "repo-verify", "--output", "{output}", "--base", "{base}"],
    }:
        raise ValueError("Verification adapter must call the repository CLI")
    features = json.loads((ROOT / feature_map).read_text())["features"]
    assigned = {skill: name for name, feature in features.items() for skill in feature["formalSkills"]}
    if set(record["subsystems"]) != set(assigned):
        raise ValueError("Schema subsystems must match the formal owners in the feature map")
    for name, area in record["subsystems"].items():
        if pointer(area["journey"]) != feature_map.parent / "features" / f"{assigned[name]}.md":
            raise ValueError(f"{name} must point to its feature journey")
        argv = area["behavior"]
        if not isinstance(argv, list) or not argv or not all(isinstance(arg, str) and arg for arg in argv):
            raise ValueError(f"{name} needs a runnable behavior command")
        formal = area["formal"]
        files = [formal[key] for key in ("skill", "bindings", "model", "config", "chart")]
        if not formal["controls"] or len(set(formal["controls"])) != len(formal["controls"]):
            raise ValueError(f"{name} needs distinct model controls")
        if set(formal["controls"]) != set(formal["control_expectations"]):
            raise ValueError(f"{name} needs an expected invariant for each control")
        if not all(re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*", rule)
                   for rule in formal["control_expectations"].values()):
            raise ValueError(f"{name} has an invalid expected invariant")
        if formal["config"] in formal["controls"]:
            raise ValueError(f"{name} must use a distinct config for its failing control")
        if any(pointer(value).parent != SKILLS / name for value in files + formal["controls"]):
            raise ValueError(f"{name} must own its formal verification files")
    return {**record, "expected_checks": list(CHECK_NAMES),
            "supplemental_cases": read_model_cases(record)}


def git(*args, cwd=ROOT, env=None):
    return subprocess.check_output(["git", *args], cwd=cwd, env=env, text=True, timeout=120).strip()


def require_candidate(checkout, head, tree, env=None):
    if (git("rev-parse", "HEAD", cwd=checkout, env=env) != head
            or git("rev-parse", "HEAD^{tree}", cwd=checkout, env=env) != tree
            or git("status", "--porcelain", "--untracked-files=all", cwd=checkout, env=env)):
        raise ValueError("The candidate HEAD, tree or working files changed")


def run_check(name, argv, checkout, output, env, validate=None):
    log = output / f"{name}.log"
    started = time.monotonic()
    with log.open("xb") as stream, tempfile.TemporaryFile(dir=output) as diagnostics:
        result = subprocess.run(
            argv, cwd=checkout, env=env, stdin=subprocess.DEVNULL,
            stdout=stream, stderr=diagnostics if validate else subprocess.STDOUT,
            timeout=1800, check=False,
        )
        diagnostics.seek(0)
        error = diagnostics.read(16 * 1024)
    with log.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    passed = result.returncode == 0 and (validate is None or validate(log))
    if error:
        print(error.decode(errors="replace"), end="", file=sys.stderr)
    return {"name": name, "passed": passed, "seconds": round(time.monotonic() - started, 3),
            "log": log.name, "sha256": digest}


def verify(output, base):
    profile()
    head = git("rev-parse", "HEAD")
    tree = git("rev-parse", "HEAD^{tree}")
    if not re.fullmatch(r"[0-9a-f]{40}", base):
        raise ValueError("Use a full lowercase base commit ID")
    git("merge-base", "--is-ancestor", base, head)
    require_candidate(ROOT, head, tree)
    if not output.is_absolute() or output.resolve().is_relative_to(ROOT):
        raise ValueError("Use a new absolute output directory outside the checkout")
    output.mkdir(mode=0o700)
    output = output.resolve()
    report = {"schema_version": 1, "head": head, "base": base, "tree": tree,
              "passed": False, "checks": []}
    try:
        legacy_result = runpy.run_path(str(ROOT / "scripts/verify-pr.py"))["verify_result"]
        with tempfile.TemporaryDirectory(dir=output, prefix=".build-") as temporary:
            workspace = Path(temporary)
            checkout = workspace / "checkout"
            scratch = workspace / "tmp"
            scratch.mkdir(mode=0o700)
            env = {key: value for key, value in os.environ.items()
                   if key not in {"GH_TOKEN", "GITHUB_TOKEN", "BASH_ENV", "ENV"}}
            env.update({key: str(scratch) for key in ("TMPDIR", "TMP", "TEMP", "SQLITE_TMPDIR")})
            env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null", GIT_TERMINAL_PROMPT="0")
            git("-c", "core.hooksPath=/dev/null", "clone", "--quiet", "--no-local", "--no-checkout",
                "--no-tags", "--", str(ROOT), str(checkout), env=env)
            git("-c", "core.hooksPath=/dev/null", "checkout", "--quiet", "--detach", head,
                cwd=checkout, env=env)
            require_candidate(checkout, head, tree, env)
            install = ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"]
            if os.environ.get("ORG_SANDBOX_SOURCE"):
                install.append("--offline")
            checks = (
                ["sh", "scripts/scan-commits.sh", f"{base}..{head}"],
                install,
                ["npm", "run", "build"],
                ["node", "scripts/check-formal-bindings.mjs"],
                ["bin/academic-os", "capabilities", "check", "--profile", "fast", "--json"],
                ["node", "--test", "dist/test/capabilities/capabilities.test.js",
                 "dist/test/cli/tasks-operate-cli.test.js"],
            )
            for name, argv in zip(CHECK_NAMES, checks, strict=True):
                validator = (lambda log: legacy_result(json.loads(log.read_text()))) if name == "fast" else None
                record = run_check(name, argv, checkout, output, env, validator)
                report["checks"].append(record)
                if not record["passed"]:
                    raise ValueError(f"{name} failed. Read {output / record['log']}")
                require_candidate(checkout, head, tree, env)
        require_candidate(ROOT, head, tree)
        report["passed"] = True
    finally:
        with (output / "report.json").open("x") as stream:
            json.dump(report, stream, indent=2)
            stream.write("\n")
    print(output / "report.json")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("schema")
    verifier = commands.add_parser("repo-verify")
    verifier.add_argument("--output", type=Path, required=True)
    verifier.add_argument("--base", required=True)
    args = parser.parse_args()
    try:
        if args.command == "schema":
            print(json.dumps(profile(), indent=2))
        else:
            verify(args.output, args.base)
    except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Repository verification refused. {error}\n")


if __name__ == "__main__":
    main()
