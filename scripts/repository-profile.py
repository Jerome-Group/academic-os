#!/usr/bin/env python3
"""Resolve the repository's schema and verify a committed candidate."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import signal
import subprocess
import sys
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]
SKILLS = Path(".agents/skills")
CHECK_NAMES = (
    "secrets", "install", "build", "formal-bindings", "fast", "capability-lookup",
    "models", "runtime",
)
PROOF_INPUTS = {
    "repo-schema.json", "repo-model-cases.json", "scripts/check-repository-models.mjs",
    "scripts/check-formal-bindings.mjs", "scripts/repository-profile.py",
}
MAX_MODEL_LOG = 512 * 1024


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
        runtime = area["protected_runtime"]
        if not isinstance(runtime, list) or not runtime or len(set(runtime)) != len(runtime):
            raise ValueError(f"{name} needs distinct protected runtime tests")
        for value in runtime:
            file = pointer(value)
            if not (file.parts[0] == "test" and file.name.endswith(".test.ts")
                    or file.parent == Path("scripts") and file.name.startswith("test_")
                    and file.suffix == ".py"):
                raise ValueError(f"{name} needs a repository-owned runnable test: {file}")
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


def run_check(name, argv, checkout, output, env, validate=None, json_stdout=False):
    log = output / f"{name}.log"
    started = time.monotonic()
    with log.open("xb") as stream, tempfile.TemporaryFile(dir=output) as diagnostics:
        with subprocess.Popen(
            argv, cwd=checkout, env=env, stdin=subprocess.DEVNULL,
            stdout=stream, stderr=diagnostics if json_stdout else subprocess.STDOUT,
            start_new_session=True,
        ) as process:
            try:
                exit_code = process.wait(timeout=1800)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.wait()
                exit_code = None
        diagnostics.seek(0)
        if error := diagnostics.read(16 * 1024):
            print(error.decode(errors="replace"), end="", file=sys.stderr)
    passed = exit_code == 0 and (validate is None or validate(log))
    return check_record(name, log, started, passed, exit_code)


def check_record(name, log, started, passed, exit_code):
    with log.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"name": name, "passed": passed, "seconds": round(time.monotonic() - started, 3),
            "exit": exit_code, "log": log.name, "sha256": digest}


def bound_sources(manifest):
    return (set(manifest.get("sourceBlobs", {}))
            | set(manifest.get("guardedRun", manifest).get("sourceHashes", {}))
            | set(manifest["files"] if isinstance(manifest.get("files"), dict) else {}))


def proof_selection(policy, base):
    protected = json.loads(git("show", f"{base}:repo-schema.json"))
    changed = set(git("diff", "--no-renames", "--name-only", "-z", base, "HEAD").split("\0")) - {""}
    current_owners = policy["subsystems"]
    prior_owners = protected["subsystems"]
    if set(prior_owners) - set(current_owners):
        raise ValueError("The candidate omitted protected formal owners")
    if changed & PROOF_INPUTS:
        return sorted(current_owners)
    selected = {"local-verification"}
    known = set()
    for name, area in current_owners.items():
        binding = area["formal"]["bindings"]
        prior = prior_owners.get(name)
        sources = bound_sources(json.loads((ROOT / binding).read_text()))
        if prior:
            prior_binding = prior["formal"]["bindings"]
            sources |= bound_sources(json.loads(git("show", f"{base}:{prior_binding}")))
            sources.update(prior.get("protected_runtime", []))
        sources.update(area["protected_runtime"])
        sources.add(area["journey"])
        known |= sources
        if not prior or changed & sources or any(
            path.startswith(f".agents/skills/{name}/") for path in changed
        ):
            selected.add(name)
    if any(path.startswith(("src/", "test/", "scripts/", "bin/")) for path in changed - known):
        return sorted(current_owners)
    return sorted(selected)


def model_cases(policy, name):
    formal = policy["subsystems"][name]["formal"]
    primary = [
        {"model": formal["model"], "config": config,
         "expected": formal["control_expectations"].get(config)}
        for config in [formal["config"], *formal["controls"]]
    ]
    return [*primary, *policy["supplemental_cases"].get(name, [])]


def verified_models(directory, coordinates, cases):
    report = json.loads((directory / "results.json").read_text())
    if (report["schema_version"] != 1 or report["proof_version"] != 1
            or report["revision"] != coordinates["head"] or report["base"] != coordinates["base"]
            or report["tree"] != coordinates["tree"] or set(report["checks"]) != set(cases)):
        raise ValueError("Model evidence is stale or omitted a required owner")
    verified = []
    for owner, expected in cases.items():
        observed = report["checks"][owner]
        if len(observed) != len(expected):
            raise ValueError(f"{owner} model evidence omitted a required case")
        for case, result in zip(expected, observed, strict=True):
            name = f"{owner}-{Path(case['config']).stem}"
            log = directory / f"{name}.log"
            if (any(result.get(key) != value for key, value in case.items())
                    or result["log"] != log.name or log.is_symlink() or not log.is_file()
                    or log.stat().st_size > MAX_MODEL_LOG or result["passed"] is not True):
                raise ValueError(f"{name} model evidence does not match its required passing case")
            raw = log.read_bytes()
            text = raw.decode(errors="replace")
            rule = case["expected"]
            if rule is None:
                found = (result["exit"] == 0
                         and "Model checking completed. No error has been found." in text
                         and re.search(r"[1-9]\d* distinct states found", text))
            elif rule == "deadlock":
                found = result["exit"] == 11 and "Deadlock reached" in text
            else:
                found = result["exit"] == 12 and re.search(
                    rf"^Error: Invariant {re.escape(rule)} is violated[.]?$", text, re.MULTILINE)
            if not found or hashlib.sha256(raw).hexdigest() != result["sha256"]:
                raise ValueError(f"{name} did not observe its expected model result")
            verified.append((name, log, result))
    return verified


def run_models(policy, selected, coordinates, checkout, output, scratch, env, checks):
    evidence = scratch / "model-results"
    command = ["bin/academic-os", "repo-models", "--output", str(evidence),
               "--base", coordinates["base"]]
    for name in selected:
        command.extend(("--subsystem", name))
    checks.append(run_check("models", command, checkout, output, env))
    if not checks[-1]["passed"]:
        # Keep the partial TLC logs as failed evidence before discarding scratch.
        if evidence.is_dir():
            for log in evidence.glob("*.log"):
                shutil.copyfile(log, output / log.name)
        raise ValueError("Model execution failed")
    try:
        cases = {name: model_cases(policy, name) for name in selected}
        verified = verified_models(evidence, coordinates, cases)
    except (KeyError, TypeError, ValueError, OSError):
        checks[-1]["passed"] = False
        raise
    ledger = output / "models.log"
    with ledger.open("a") as stream:
        stream.write((evidence / "results.json").read_text())
    with ledger.open("rb") as stream:
        checks[-1]["sha256"] = hashlib.file_digest(stream, "sha256").hexdigest()
    for name, source, result in verified:
        shutil.copyfile(source, output / source.name)
        checks.append({"name": f"model-{name}", "passed": True, "seconds": result["seconds"],
                       "exit": result["exit"], "log": source.name, "sha256": result["sha256"]})


def runtime_command(files):
    if all(file.endswith(".test.ts") for file in files):
        return ["node", "--test", "--test-reporter=tap", "--test-concurrency=2",
                *[f"dist/{file.removesuffix('.ts')}.js" for file in files]]
    if all(file.endswith(".py") for file in files):
        return ["python3", "-B", "-m", "unittest", "-v", *files]
    raise ValueError("Protected runtime tests must use a single runner per owner")


def runtime_observed(log):
    output = log.read_text()
    if re.search(r"^# pass [1-9]\d*$", output, re.MULTILINE):
        return True
    ran = re.search(r"^Ran ([1-9]\d*) tests? in ", output, re.MULTILINE)
    ok = re.search(r"^OK(?: \(skipped=(\d+)\))?$", output, re.MULTILINE)
    return bool(ran and ok and int(ran[1]) > int(ok[1] or 0))


def run_runtime(policy, selected, coordinates, checkout, output, env, checks):
    started = time.monotonic()
    executions = {}
    for name in selected:
        files = policy["subsystems"][name]["protected_runtime"]
        command = runtime_command(files)
        check = run_check(f"runtime-{name}", command, checkout, output,
                          {**env, "PYTHONPATH": str(checkout / "scripts")}, runtime_observed)
        executions[name] = {"argv": command, **check}
        checks.append(check)
    log = output / "runtime.log"
    with log.open("x") as stream:
        json.dump({**coordinates, "checks": executions}, stream, indent=2)
        stream.write("\n")
    try:
        expected = {name: runtime_command(policy["subsystems"][name]["protected_runtime"])
                    for name in selected}
        verified_runtime(log, coordinates, expected)
    except (KeyError, TypeError, ValueError, OSError):
        checks.append(check_record("runtime", log, started, False, 1))
        raise
    checks.append(check_record("runtime", log, started, True, 0))


def verified_runtime(ledger, coordinates, expected):
    report = json.loads(ledger.read_text())
    if any(report.get(key) != value for key, value in coordinates.items()):
        raise ValueError("Runtime evidence is stale")
    if not expected or set(report["checks"]) != set(expected):
        raise ValueError("Runtime evidence omitted a required owner")
    for name, command in expected.items():
        check = report["checks"][name]
        log = ledger.with_name(f"runtime-{name}.log")
        if (check["argv"] != command or check["exit"] != 0 or check["passed"] is not True
                or check["log"] != log.name or log.is_symlink() or not runtime_observed(log)):
            raise ValueError(f"{name} runtime evidence did not pass its required check")
        with log.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != check["sha256"]:
                raise ValueError(f"{name} runtime log digest differs")


def verify(output, base):
    policy = profile()
    head = git("rev-parse", "HEAD")
    tree = git("rev-parse", "HEAD^{tree}")
    if not re.fullmatch(r"[0-9a-f]{40}", base):
        raise ValueError("Use a full lowercase base commit ID")
    git("merge-base", "--is-ancestor", base, head)
    require_candidate(ROOT, head, tree)
    selected = proof_selection(policy, base)
    if not output.is_absolute() or output.resolve().is_relative_to(ROOT):
        raise ValueError("Use a new absolute output directory outside the checkout")
    output.mkdir(mode=0o700)
    output = output.resolve()
    coordinates = {"head": head, "base": base, "tree": tree}
    report = {"schema_version": 1, **coordinates, "subsystems": selected,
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
            for name, argv in zip(CHECK_NAMES[:-2], checks, strict=True):
                validator = (lambda log: legacy_result(json.loads(log.read_text()))) if name == "fast" else None
                record = run_check(name, argv, checkout, output, env, validator,
                                   json_stdout=name == "fast")
                report["checks"].append(record)
                if not record["passed"]:
                    raise ValueError(f"{name} failed. Read {output / record['log']}")
                require_candidate(checkout, head, tree, env)
            run_models(policy, selected, coordinates, checkout, output, scratch, env, report["checks"])
            require_candidate(checkout, head, tree, env)
            run_runtime(policy, selected, coordinates, checkout, output, env, report["checks"])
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
