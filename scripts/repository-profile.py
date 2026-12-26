#!/usr/bin/env python3
"""Resolve the repository's schema and verify a committed candidate."""

import argparse
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]
SKILLS = Path(".agents/skills")
BASE_CHECK_NAMES = ("template", "secrets", "install", "build", "formal-bindings", "fast", "capability-lookup")
CHECK_NAMES = (*BASE_CHECK_NAMES, "models", "runtime")
RUNTIME_WORKERS = 3
HOST_CHECK_NAMES = ("template", "install", "build", "formal-bindings")
SCHEMA = "repo-schema.json"
PROOF_INPUTS = {
    "bin/academic-os", "bin/check-template", "docs/engineering.md",
    ".agents/skills/verify/feature-map.json", ".agents/skills/verify/SKILL.md",
    "scripts/check-repository-models.mjs", "scripts/check-formal-bindings.mjs",
    "scripts/clean-build-output.mjs", "scripts/repository-profile.py",
    "scripts/scan-commits.sh", "scripts/verification_storage.py",
    "src/capabilities/checks.ts", "src/capabilities/command.ts",
    "src/capabilities/workflow-test-reporter.ts", "src/cli.ts",
}
MAX_MODEL_LOG = 512 * 1024
REPOSITORY = "Jerome-Group/academic-os"
TEMPLATE_GUARD = "bin/check-template"

FAST_CHECKS = {
    "format:check", "lint", "cheatsheet-runtime:check",
    "learn-runtime:check", "config:check",
}


def verify_fast_result(data):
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
        and len(results) == len(FAST_CHECKS) and completed == FAST_CHECKS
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
        if formal.get("kind") == "stateless":
            raise ValueError(f"{name} registers executable properties instead of model cases")
        configs = {formal["config"], *formal["controls"]}
        for case in cases:
            model = pointer(case["model"])
            config = pointer(case["config"])
            expected = case["expected"]
            if (not model.is_relative_to(SKILLS / name) or model.suffix != ".tla"
                    or config.parent != model.parent or config.suffix != ".cfg"
                    or str(config) in configs):
                raise ValueError(f"{name} needs distinct owned model configurations")
            if expected is not None and not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*", expected):
                raise ValueError(f"{name} has an invalid expected model result")
            if "failure_kind" in case and (expected is None or case["failure_kind"] != "Action property"):
                raise ValueError(f"{name} has an invalid model failure kind")
            if "trace_excludes" in case and (expected is None or not re.fullmatch(
                r"[A-Za-z][A-Za-z0-9_]*", case["trace_excludes"]
            )):
                raise ValueError(f"{name} has an invalid excluded model trace action")
            configs.add(str(config))
    return supplemental


def profile():
    record = json.loads((ROOT / SCHEMA).read_text())
    if (type(record["schema_version"]) is not int or record["schema_version"] != 1
            or type(record["proof_version"]) is not int or record["proof_version"] != 1
            or record["profile"] not in {"formal", "lightweight"}):
        raise ValueError("Expected repository schema v1 and proof v1")
    if record["profile"] == "lightweight":
        decision = record.get("user_choice", {})
        if not isinstance(decision, dict) or any(
            not isinstance(decision.get(key), str) or not decision[key].strip()
            for key in ("owner", "reference")
        ):
            raise ValueError("Lightweight verification requires the owner's explicit decision")
    baseline = record["template_baseline"]
    if baseline["seed"] not in {"public", "private"} or not re.fullmatch(r"[0-9a-f]{40}", baseline["tree"]):
        raise ValueError("Expected a recorded approved template baseline")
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
        validate_runtime_files(area["protected_runtime"], name)
        if "host_runtime" in area:
            validate_runtime_files(area["host_runtime"], name)
            if set(runtime_names(area["host_runtime"])) & set(runtime_names(area["protected_runtime"])):
                raise ValueError(f"{name} has overlapping host and protected runtime cases")
        validate_formal_owner(name, area)
    supplemental = read_model_cases(record)
    registered = {area["formal"]["model"] for area in record["subsystems"].values()
                  if area["formal"].get("kind") != "stateless"}
    registered.update(case["model"] for cases in supplemental.values() for case in cases)
    inventory = {str(file.relative_to(ROOT)) for file in (ROOT / SKILLS).rglob("*.tla")}
    if registered != inventory:
        raise ValueError(f"Model inventory differs: {sorted(inventory ^ registered)}")
    return {**record, "expected_checks": list(CHECK_NAMES), "supplemental_cases": supplemental}


def validate_formal_owner(name, area):
    formal = area["formal"]
    owner = SKILLS / name
    kind = formal.get("kind", "flow")
    files = [formal["skill"], formal["bindings"]]
    if "chart" in formal:
        chart = pointer(formal["chart"])
        if chart.suffix != ".mmd" or not chart.is_relative_to(SKILLS):
            raise ValueError(f"{name} needs a Mermaid statechart")
    if kind == "stateless":
        if any(key in formal for key in ("model", "config", "controls", "control_expectations")):
            raise ValueError(f"{name} must register its stateless proof as executable properties")
        validate_properties(name, formal, area["protected_runtime"])
    elif kind == "flow":
        if "chart" not in formal:
            raise ValueError(f"{name} needs a statechart for its important flow")
        files += [formal["model"], formal["config"], *formal["controls"]]
        if not formal["controls"] or len(set(formal["controls"])) != len(formal["controls"]):
            raise ValueError(f"{name} needs distinct model controls")
        if set(formal["controls"]) != set(formal["control_expectations"]):
            raise ValueError(f"{name} needs an expected invariant for each control")
        if not all(re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*", rule)
                   for rule in formal["control_expectations"].values()):
            raise ValueError(f"{name} has an invalid expected invariant")
        if formal["config"] in formal["controls"]:
            raise ValueError(f"{name} must use a distinct config for its failing control")
    else:
        raise ValueError(f"{name} has an unknown formal proof kind")
    if any(pointer(value).parent != owner for value in files):
        raise ValueError(f"{name} must own its formal verification files")


def validate_properties(name, formal, runtime):
    properties = formal["properties"]
    if not isinstance(properties, dict) or set(properties) != {"sources", "positive", "negative_control"}:
        raise ValueError(f"{name} needs sources, a positive property and a negative control")
    covered = properties["sources"]
    if (not isinstance(covered, list) or not covered
            or not all(isinstance(path, str) and path for path in covered)
            or len(set(covered)) != len(covered)):
        raise ValueError(f"{name} needs distinct source paths for its property")
    registered = {case: file for file, cases in runtime.items() for case in cases}
    positive = properties["positive"]
    negative = properties["negative_control"]
    if (not isinstance(positive, str) or not isinstance(negative, str)
            or positive == negative or positive not in registered or negative not in registered):
        raise ValueError(f"{name} needs both property cases in protected runtime")
    test_files = {registered[positive], registered[negative]}
    declared = set(covered)
    if declared & set(runtime):
        raise ValueError(f"{name} must bind property sources separately from runtime fixtures")
    bound = bound_sources(json.loads((ROOT / pointer(formal["bindings"])).read_text()))
    for value in declared | test_files:
        pointer(value)
        if value not in bound:
            raise ValueError(f"{name} has an unbound property source or fixture: {value}")


def git(*args, cwd=ROOT, env=None):
    return subprocess.check_output(["git", "--no-replace-objects", *args], cwd=cwd, env=env, text=True, timeout=120).strip()


def require_candidate(checkout, head, tree, env=None):
    if (git("rev-parse", "HEAD", cwd=checkout, env=env) != head
            or git("rev-parse", "HEAD^{tree}", cwd=checkout, env=env) != tree
            or git("status", "--porcelain", "--untracked-files=all", cwd=checkout, env=env)):
        raise ValueError("The candidate HEAD, tree or working files changed")


def run_check(name, argv, checkout, output, env, validate=None, json_stdout=False, source=None):
    log = output / f"{name}.log"
    started = time.monotonic()
    with log.open("xb") as stream, tempfile.TemporaryFile(dir=output) as diagnostics:
        with subprocess.Popen(
            argv, cwd=checkout, env=env, stdin=subprocess.PIPE if source is not None else subprocess.DEVNULL,
            stdout=stream, stderr=diagnostics if json_stdout else subprocess.STDOUT,
            start_new_session=True,
        ) as process:
            try:
                process.communicate(input=source, timeout=1800)
                exit_code = process.returncode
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


def template_command(base, head, template_tree):
    if template_tree is not None and not re.fullmatch(r"[0-9a-f]{40}", template_tree):
        raise ValueError("Use the full independently reviewed template tree ID")
    reference = base
    entry = git("ls-tree", base, "--", TEMPLATE_GUARD)
    if not entry:
        if template_tree is None:
            raise ValueError("First adoption requires the independently reviewed --template-tree")
        if git("cat-file", "-t", template_tree) != "tree":
            raise ValueError("The approved template must be a locally available Git tree")
        reference = template_tree
        entry = git("ls-tree", reference, "--", TEMPLATE_GUARD)
    if not entry.startswith("100755 blob "):
        raise ValueError("Expected an executable guard in the protected base or approved template tree")
    source = subprocess.check_output(
        ["git", "--no-replace-objects", "show", f"{reference}:{TEMPLATE_GUARD}"],
        cwd=ROOT, timeout=30,
    )
    command = ["python3", "-B", "-", "--base", base, "--head", head]
    if template_tree is not None:
        command.extend(("--template-tree", template_tree))
    return command, source, reference


def check_record(name, log, started, passed, exit_code):
    with log.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"name": name, "passed": passed, "seconds": round(time.monotonic() - started, 3),
            "exit": exit_code, "log": log.name, "sha256": digest}


def bound_sources(manifest):
    return (set(manifest.get("sourceBlobs", {}))
            | set(manifest.get("guardedRun", manifest).get("sourceHashes", {}))
            | set(manifest["files"] if isinstance(manifest.get("files"), dict) else {}))


def validate_retired_formal_owners(retired, prior_owners, current_owners, base):
    retained = set().union(*(bound_sources(json.loads(
        (ROOT / area["formal"]["bindings"]).read_text()
    )) for area in current_owners.values()))
    for name in sorted(retired):
        binding = prior_owners[name]["formal"]["bindings"]
        sources = bound_sources(json.loads(git("show", f"{base}:{binding}")))
        orphaned = sorted(path for path in sources - retained
                          if path.startswith("src/") and (ROOT / path).exists())
        if orphaned or (ROOT / SKILLS / name).exists():
            raise ValueError(f"Protected owner {name} still has a skill or live sources: {orphaned}")


def unique_object(entries):
    record = OrderedDict(entries)
    if len(record) != len(entries):
        raise ValueError("Duplicate JSON object key")
    return record


def schema_for_comparison(source):
    def invalid_constant(value):
        raise ValueError(f"Invalid JSON constant: {value}")

    # Keep numeric tokens distinct from booleans, arrays and rounded floats.
    def number(token):
        return (token,)

    return json.loads(source, object_pairs_hook=unique_object, parse_int=number,
                      parse_float=number, parse_constant=invalid_constant)


def appended_runtime_owners(previous, candidate):
    try:
        prior, current = map(schema_for_comparison, (previous, candidate))
        old_areas, new_areas = prior["subsystems"], current["subsystems"]
        if list(old_areas) != list(new_areas):
            return set()
        affected = set()
        for name, old in old_areas.items():
            new = new_areas[name]
            for key in ("protected_runtime", "host_runtime"):
                if key not in old and key not in new:
                    continue
                before, after = old.get(key, OrderedDict()), new[key]
                if not isinstance(before, OrderedDict) or not isinstance(after, OrderedDict):
                    return set()
                if not runtime_names(after) or (key in old and not runtime_names(before)):
                    return set()
                if (list(after)[:len(before)] != list(before)
                        or any(after[file][:len(cases)] != cases for file, cases in before.items())):
                    return set()
                if before != after:
                    affected.add(name)
                    if key in old:
                        new[key] = before
                    else:
                        del new[key]
        return affected if prior == current else set()
    except (KeyError, TypeError, ValueError, AttributeError):
        return set()


def global_proof_inputs(policy):
    capabilities = policy.get("capabilities", {})
    paths = [policy.get("supplemental_model_cases"),
             *(capabilities.get(key) for key in ("cli", "feature_map", "verify_skill"))]
    return PROOF_INPUTS | {path for path in paths if isinstance(path, str)}


def proof_selection(policy, base):
    protected_schema = git("show", f"{base}:{SCHEMA}")
    protected = json.loads(protected_schema)
    changed = set(git("diff", "--no-renames", "--name-only", "-z", base, "HEAD").split("\0")) - {""}
    current_owners = policy["subsystems"]
    prior_owners = protected["subsystems"]
    retired = set(prior_owners) - set(current_owners)
    if retired:
        validate_retired_formal_owners(retired, prior_owners, current_owners, base)
        return sorted(current_owners)
    if (changed & (global_proof_inputs(protected) | global_proof_inputs(policy))
            or any(("/" not in path and path not in {SCHEMA, "README.md"})
                   or path.startswith((".github/", "seed-templates/")) for path in changed)):
        return sorted(current_owners)
    selected = {"local-verification"}
    if SCHEMA in changed:
        if any(not git("ls-tree", ref, "--", SCHEMA).startswith("100644 blob ")
               for ref in (base, "HEAD")):
            return sorted(current_owners)
        affected = appended_runtime_owners(protected_schema, git("show", f"HEAD:{SCHEMA}"))
        if not affected:
            return sorted(current_owners)
        selected.update(affected)
    protected_bindings = [Path(path) for path in git(
        "ls-tree", "-r", "--name-only", "-z", base, "--", str(SKILLS)).split("\0")
        if Path(path).name in {"coverage.json", "bindings.json"}]
    known = set()
    for name, area in current_owners.items():
        binding = area["formal"]["bindings"]
        prior = prior_owners.get(name)
        owner = SKILLS / name
        sources = bound_sources(json.loads((ROOT / binding).read_text()))
        for filename in ("coverage.json", "bindings.json"):
            for nested in (ROOT / owner).rglob(filename):
                if nested.parent != ROOT / owner:
                    sources |= bound_sources(json.loads(nested.read_text()))
        for nested in protected_bindings:
            if nested.is_relative_to(owner) and nested.parent != owner:
                sources |= bound_sources(json.loads(git("show", f"{base}:{nested}")))
        if prior:
            prior_binding = prior["formal"]["bindings"]
            sources |= bound_sources(json.loads(git("show", f"{base}:{prior_binding}")))
            sources.update(prior.get("protected_runtime", []))
            sources.update(prior.get("host_runtime", {}))
            if "chart" in prior["formal"]:
                sources.add(prior["formal"]["chart"])
        if "chart" in area["formal"]:
            sources.add(area["formal"]["chart"])
        sources.update(area["protected_runtime"])
        sources.update(area.get("host_runtime", {}))
        sources.add(area["journey"])
        owner_changes = {path for path in changed if path.startswith(f"{owner.as_posix()}/")}
        known |= sources | owner_changes
        if not prior or changed & sources or owner_changes:
            selected.add(name)
    unowned = changed - known
    if any(path.startswith(("src/", "test/", "scripts/", "bin/")) for path in unowned):
        return sorted(current_owners)
    if SCHEMA in changed and any(
        path not in {SCHEMA, "README.md"} and not (path.startswith("docs/") and path.endswith(".md"))
        for path in unowned
    ):
        return sorted(current_owners)
    return sorted(selected)


def model_cases(policy, name):
    formal = policy["subsystems"][name]["formal"]
    if formal.get("kind") == "stateless":
        return []
    primary = [
        {"model": formal["model"], "config": config,
         "expected": formal["control_expectations"].get(config)}
        for config in [formal["config"], *formal["controls"]]
    ]
    return [*primary, *policy["supplemental_cases"].get(name, [])]


def verified_models(directory, coordinates, cases, report=None):
    if report is None:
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
                kind = case.get("failure_kind", "Invariant")
                exit_code = 13 if kind == "Action property" else 12
                found = result["exit"] == exit_code and re.search(
                    rf"^Error: {re.escape(kind)} {re.escape(rule)} is violated[.]?$",
                    text, re.MULTILINE)
            excluded_action = case.get("trace_excludes")
            if (not found or (excluded_action and f"<{excluded_action}(" in text)
                    or hashlib.sha256(raw).hexdigest() != result["sha256"]):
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


def runtime_names(files):
    cases = []
    for names in files.values():
        if not isinstance(names, list) or not names or any(
            not isinstance(name, str) or not name or "\n" in name for name in names
        ):
            raise ValueError("Every protected runtime test file needs named cases")
        cases.extend(names)
    if len(set(cases)) != len(cases):
        raise ValueError("Protected runtime case names must be distinct per owner")
    return cases


def validate_runtime_files(runtime, name):
    if not isinstance(runtime, dict) or not runtime:
        raise ValueError(f"{name} needs named runtime cases")
    runtime_names(runtime)
    runtime_command(runtime)
    for value in runtime:
        file = pointer(value)
        if not (file.parts[0] == "test" and file.name.endswith(".test.ts")
                or file.parent == Path("scripts")
                and (file.name.startswith("test_") and file.suffix == ".py"
                     or file.name.endswith(".test.mjs"))):
            raise ValueError(f"{name} needs a repository-owned runnable test: {file}")


def runtime_command(files):
    if all(file.endswith((".test.ts", ".test.mjs")) for file in files):
        pattern = "(?:" + "|".join(re.escape(case) for case in runtime_names(files)) + ")$"
        return ["node", "--test", "--test-reporter=tap", "--test-concurrency=2",
                "--test-name-pattern", pattern, *[
                    f"dist/{file.removesuffix('.ts')}.js" if file.endswith(".ts") else file
                    for file in files]]
    if all(file.endswith(".py") for file in files):
        return ["python3", "-B", "-m", "unittest", "-v", *files]
    raise ValueError("Protected runtime tests must use a single runner per owner")


def runtime_observed(log, cases, python=False):
    output = log.read_text()
    if not python and re.search(r"^[ \t]*not ok [1-9]\d* - ", output, re.MULTILINE):
        return False
    for case in cases:
        escaped = re.escape(case)
        pattern = (rf"^{escaped} \([^\n]+\) \.\.\. ok$" if python else
                   rf"^[ \t]*ok [1-9]\d* - {escaped}$")
        if len(re.findall(pattern, output, re.MULTILINE)) != 1:
            return False
    return bool(cases)


def temporary_environment(scratch):
    return {
        **dict.fromkeys(("TMPDIR", "TMP", "TEMP", "SQLITE_TMPDIR", "AOS_EXTERNAL_WORK_ROOT"), str(scratch)),
        "JAVA_TOOL_OPTIONS": f'-XX:-UsePerfData -Djava.io.tmpdir="{scratch}"',
    }


def run_runtime(expected, coordinates, checkout, output, scratch, env, checks, label="runtime"):
    started = time.monotonic()

    def run_owner(index, name, files):
        owner_scratch = scratch / str(index)
        owner_scratch.mkdir(mode=0o700)
        command = runtime_command(files)
        cases = runtime_names(files)
        runtime_env = {**env, **temporary_environment(owner_scratch),
                       "PYTHONPATH": str(checkout / "scripts")}
        validator = lambda log: runtime_observed(log, cases, command[0] == "python3")
        check = run_check(f"{label}-{name}", command, checkout, output, runtime_env, validator)
        return name, command, cases, check

    executions = {}
    with ThreadPoolExecutor(max_workers=RUNTIME_WORKERS) as pool:
        pending = [pool.submit(run_owner, index, name, files)
                   for index, (name, files) in enumerate(expected.items())]
        for result in pending:
            name, command, cases, check = result.result()
            executions[name] = {"argv": command, "cases": cases, **check}
            checks.append(check)
    log = output / f"{label}.log"
    with log.open("x") as stream:
        json.dump({**coordinates, "checks": executions}, stream, indent=2)
        stream.write("\n")
    try:
        verified_runtime(log, coordinates, expected)
    except (KeyError, TypeError, ValueError, OSError):
        checks.append(check_record(label, log, started, False, 1))
        raise
    checks.append(check_record(label, log, started, True, 0))


def verified_runtime(ledger, coordinates, expected):
    report = json.loads(ledger.read_text())
    if any(report.get(key) != value for key, value in coordinates.items()):
        raise ValueError("Runtime evidence is stale")
    if not expected or set(report["checks"]) != set(expected):
        raise ValueError("Runtime evidence omitted a required owner")
    for name, files in expected.items():
        command = runtime_command(files)
        cases = runtime_names(files)
        check = report["checks"][name]
        log = ledger.with_name(f"{ledger.stem}-{name}.log")
        if (check["argv"] != command or check["cases"] != cases
                or check["exit"] != 0 or check["passed"] is not True
                or check["log"] != log.name or log.is_symlink()
                or not runtime_observed(log, cases, command[0] == "python3")):
            raise ValueError(f"{name} runtime evidence did not pass its required check")
        with log.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != check["sha256"]:
                raise ValueError(f"{name} runtime log digest differs")


def verify(output, base, host_runtime=False, template_tree=None):
    policy = profile()
    require_template_baseline(policy, template_tree)
    head = git("rev-parse", "HEAD")
    tree = git("rev-parse", "HEAD^{tree}")
    if not re.fullmatch(r"[0-9a-f]{40}", base):
        raise ValueError("Use a full lowercase base commit ID")
    git("merge-base", "--is-ancestor", base, head)
    require_candidate(ROOT, head, tree)
    selected = proof_selection(policy, base)
    areas = policy["subsystems"]
    host_plan = {name: areas[name]["host_runtime"] for name in selected if "host_runtime" in areas[name]}
    if host_runtime and not host_plan:
        raise ValueError("Host proof needs an ordinary host checkout with selected host runtime cases")
    if not output.is_absolute() or output.resolve().is_relative_to(ROOT):
        raise ValueError("Use a new absolute output directory outside the checkout")
    output.mkdir(mode=0o700)
    output = output.resolve()
    coordinates = {"head": head, "base": base, "tree": tree}
    report = {"schema_version": 1, **coordinates, "subsystems": selected,
              "mode": "host-runtime" if host_runtime else "protected",
              "host_runtime_required": host_plan, "template_tree": template_tree,
              "passed": False, "checks": []}
    try:
        with tempfile.TemporaryDirectory(dir=output, prefix=".build-") as temporary:
            workspace = Path(temporary)
            checkout = workspace / "checkout"
            scratch = workspace / "tmp"
            scratch.mkdir(mode=0o700)
            env = {key: value for key, value in os.environ.items()
                   if key not in {"GH_TOKEN", "GITHUB_TOKEN", "BASH_ENV", "ENV"}}
            env.update(temporary_environment(scratch))
            env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null",
                       GIT_TERMINAL_PROMPT="0", GIT_NO_REPLACE_OBJECTS="1")
            command, trusted_source, reference = template_command(base, head, template_tree)
            report["template_guard"] = {"source": reference, "sha256": hashlib.sha256(trusted_source).hexdigest()}
            template = run_check("template", command, ROOT, output, env, source=trusted_source)
            report["checks"].append(template)
            if not template["passed"]:
                raise ValueError(f"Template integrity failed. Read {output / template['log']}")
            git("-c", "core.hooksPath=/dev/null", "clone", "--quiet", "--no-local", "--no-checkout",
                "--no-tags", "--", str(ROOT), str(checkout), env=env)
            git("-c", "core.hooksPath=/dev/null", "checkout", "--quiet", "--detach", head,
                cwd=checkout, env=env)
            require_candidate(checkout, head, tree, env)
            install = ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"]
            checks = (
                ["sh", "scripts/scan-commits.sh", f"{base}..{head}"],
                install,
                ["npm", "run", "build"],
                ["node", "scripts/check-formal-bindings.mjs"],
                ["bin/academic-os", "capabilities", "check", "--profile", "fast", "--json"],
                ["node", "--test", "dist/test/capabilities/capabilities.test.js",
                 "dist/test/cli/tasks-operate-cli.test.js"],
            )
            for name, argv in zip(BASE_CHECK_NAMES[1:], checks, strict=True):
                if host_runtime and name not in HOST_CHECK_NAMES:
                    continue
                validator = (lambda log: verify_fast_result(json.loads(log.read_text()))) if name == "fast" else None
                record = run_check(name, argv, checkout, output, env, validator,
                                   json_stdout=name == "fast")
                report["checks"].append(record)
                if not record["passed"]:
                    raise ValueError(f"{name} failed. Read {output / record['log']}")
                require_candidate(checkout, head, tree, env)
            if host_runtime:
                run_runtime(host_plan, coordinates, checkout, output, scratch, env, report["checks"], "host-runtime")
            else:
                run_models(policy, selected, coordinates, checkout, output, scratch, env, report["checks"])
                require_candidate(checkout, head, tree, env)
                protected_plan = {name: areas[name]["protected_runtime"] for name in selected}
                run_runtime(protected_plan, coordinates, checkout, output, scratch, env, report["checks"])
            require_candidate(checkout, head, tree, env)
        require_candidate(ROOT, head, tree)
        report["passed"] = True
    finally:
        with (output / "report.json").open("x") as stream:
            json.dump(report, stream, indent=2)
            stream.write("\n")
    print(output / "report.json")


def proof_bytes(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError("Use an ordinary proof JSON file")
    with path.open("rb") as stream:
        raw = stream.read(1024 * 1024 + 1)
    if len(raw) > 1024 * 1024:
        raise ValueError("Proof JSON exceeds the 1 MiB limit")
    return raw


def checked_report(path, coordinates, selected, expected, mode, template_tree, required):
    raw = proof_bytes(path)
    report = json.loads(raw)
    if (report["schema_version"] != 1 or report["mode"] != mode
            or report["passed"] is not True or report["subsystems"] != selected
            or report["host_runtime_required"] != expected or report["template_tree"] != template_tree
            or any(report.get(key) != value for key, value in coordinates.items())):
        raise ValueError(f"{mode} report is stale or did not pass the selected plan")
    observed = {}
    for check in report["checks"]:
        name = check["name"]
        if (name not in required or name in observed or check["passed"] is not True
                or (check["log"], check["exit"]) != required[name]):
            raise ValueError(f"{mode} report contains a duplicate, failed or unexpected check")
        log = path.with_name(check["log"])
        if log.is_symlink() or not log.is_file():
            raise ValueError(f"Missing {mode} log: {name}")
        with log.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != check["sha256"]:
                raise ValueError(f"Changed {mode} log: {name}")
        observed[name] = check
    if set(observed) != set(required):
        raise ValueError(f"{mode} report omitted required checks")
    return hashlib.sha256(raw).hexdigest()


def verify_host_admission(path, coordinates, selected, expected, template_tree=None):
    if path is None:
        if expected:
            raise ValueError("Squash admission requires the exact host runtime report")
        return None
    if not expected:
        raise ValueError("This proof has no selected host runtime cases")
    names = {*HOST_CHECK_NAMES, "host-runtime", *(f"host-runtime-{owner}" for owner in expected)}
    required = {name: (f"{name}.log", 0) for name in names}
    digest = checked_report(path, coordinates, selected, expected, "host-runtime", template_tree, required)
    verified_runtime(path.with_name("host-runtime.log"), coordinates, expected)
    return digest


def verify_portable_admission(path, coordinates, selected, host_plan, template_tree, policy):
    cases = {name: model_cases(policy, name) for name in selected}
    runtime = {name: policy["subsystems"][name]["protected_runtime"] for name in selected}
    names = {*CHECK_NAMES, *(f"runtime-{owner}" for owner in runtime)}
    required = {name: (f"{name}.log", 0) for name in names}
    for owner, entries in cases.items():
        for case in entries:
            name = f"{owner}-{Path(case['config']).stem}"
            exit_code = {None: 0, "deadlock": 11}.get(
                case["expected"], 13 if case.get("failure_kind") == "Action property" else 12)
            required[f"model-{name}"] = (f"{name}.log", exit_code)
    digest = checked_report(path, coordinates, selected, host_plan, "protected", template_tree, required)
    if not verify_fast_result(json.loads(path.with_name("fast.log").read_text())):
        raise ValueError("Portable evidence did not pass the complete fast profile")
    _, marker, model_ledger = path.with_name("models.log").read_text().partition("\n{")
    if not marker:
        raise ValueError("Portable evidence omitted the model ledger")
    verified_models(path.parent, coordinates, cases, json.loads("{" + model_ledger))
    verified_runtime(path.with_name("runtime.log"), coordinates, runtime)
    return digest


def github(endpoint):
    return json.loads(subprocess.check_output(["gh", "api", endpoint], text=True, timeout=60))


def require_template_baseline(policy, template_tree):
    if template_tree is not None and policy["template_baseline"]["tree"] != template_tree:
        raise ValueError("The candidate must record the independently reviewed template tree")


def ready_candidate(pull, coordinates):
    branch = github(f"repos/{REPOSITORY}/branches/main")
    requested = github(f"repos/{REPOSITORY}/pulls/{pull}")
    rules = github(f"repos/{REPOSITORY}/rules/branches/main")
    if (branch["protected"] is not True or branch["commit"]["sha"] != coordinates["base"]
            or requested["base"]["ref"] != "main" or requested["base"]["sha"] != coordinates["base"]
            or requested["head"]["sha"] != coordinates["head"]
            or requested["state"] != "open" or requested["draft"] or requested["mergeable_state"] != "clean"
            or not any(rule["type"] == "pull_request"
                       and "squash" in rule["parameters"]["allowed_merge_methods"] for rule in rules)):
        raise ValueError("Use a ready, clean PR with the exact head and current protected squash base")


def land(base, pull, reviewed_head, portable_path, host_path, template_tree, apply):
    tree = git("rev-parse", "HEAD^{tree}")
    coordinates = {"head": reviewed_head, "base": base, "tree": tree}
    if not re.fullmatch(r"[0-9a-f]{40}", base):
        raise ValueError("Use a full lowercase protected base commit ID")
    if pull < 1 or not re.fullmatch(r"[0-9a-f]{40}", reviewed_head):
        raise ValueError("Use a positive PR number and exact reviewed head")
    require_candidate(ROOT, reviewed_head, tree)
    policy = profile()
    require_template_baseline(policy, template_tree)
    selected = proof_selection(policy, base)
    areas = policy["subsystems"]
    host_plan = {name: areas[name]["host_runtime"] for name in selected if "host_runtime" in areas[name]}
    portable_digest = verify_portable_admission(portable_path, coordinates, selected, host_plan, template_tree, policy)
    host_digest = verify_host_admission(host_path, coordinates, selected, host_plan, template_tree)
    argv, guard, reference = template_command(base, reviewed_head, template_tree)
    subprocess.run(argv, cwd=ROOT, input=guard, stdout=subprocess.PIPE, check=True, timeout=60)
    ready_candidate(pull, coordinates)
    result = {**coordinates, "repository": REPOSITORY, "pull_request": pull, "action": "preflight",
              "template_tree": template_tree, "portable_proof_sha256": portable_digest,
              "template_guard": {"source": reference, "sha256": hashlib.sha256(guard).hexdigest()},
              "host_proof_sha256": host_digest}
    if apply:
        require_candidate(ROOT, reviewed_head, tree)
        started = time.monotonic()
        subprocess.run(
            ["gh", "pr", "merge", str(pull), "--repo", REPOSITORY, "--squash", "--match-head-commit", reviewed_head],
            check=True, stdout=sys.stderr, timeout=90,
        )
        result["merge_seconds"] = round(time.monotonic() - started, 3)
        request = github(f"repos/{REPOSITORY}/pulls/{pull}")
        if request["merged"] is not True or request["head"]["sha"] != reviewed_head:
            raise ValueError("GitHub did not confirm the expected reviewed head was merged")
        merge_commit = request["merge_commit_sha"]
        merged = github(f"repos/{REPOSITORY}/git/commits/{merge_commit}")
        if (merged["tree"]["sha"] != tree or [parent["sha"] for parent in merged["parents"]] != [base]):
            raise ValueError(f"Squash {merge_commit} has a different tree or parent. Reconcile before deployment")
        result.update(action="merged", merge_commit=merge_commit)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("schema")
    verifier = commands.add_parser("repo-verify")
    verifier.add_argument("--output", type=Path)
    verifier.add_argument("--base", required=True)
    modes = verifier.add_mutually_exclusive_group()
    modes.add_argument("--host-runtime", action="store_true",
                       help="run the selected native host cases and retain their revision-bound evidence")
    modes.add_argument("--land", action="store_true", help="validate evidence and preflight a protected squash")
    verifier.add_argument("--template-tree", help="independently reviewed canonical template tree")
    verifier.add_argument("--pull-request", type=int)
    verifier.add_argument("--reviewed-head")
    verifier.add_argument("--local-report", type=Path)
    verifier.add_argument("--host-report", type=Path)
    verifier.add_argument("--apply", action="store_true", help="apply the protected squash with --land")
    args = parser.parse_args()
    try:
        if args.command == "schema":
            print(json.dumps(profile(), indent=2))
        elif args.land:
            if (args.pull_request is None or args.reviewed_head is None
                    or args.local_report is None or args.output is not None):
                verifier.error("--land needs --pull-request, --reviewed-head and --local-report")
            print(json.dumps(land(args.base, args.pull_request, args.reviewed_head, args.local_report,
                                  args.host_report, args.template_tree, args.apply), indent=2))
        else:
            if args.output is None or any((args.pull_request, args.reviewed_head,
                                            args.local_report, args.host_report, args.apply)):
                verifier.error("Verification requires --output. Landing inputs require --land.")
            verify(args.output, args.base, args.host_runtime, args.template_tree)
    except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Repository verification refused. {error}\n")


if __name__ == "__main__":
    main()
