#!/usr/bin/env python3
"""Exercise proof selection and fail-closed Academic OS evidence readback."""

import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch


gate = runpy.run_path(str(Path(__file__).with_name("repository-profile.py")))
BINDING_CHECK = Path(__file__).resolve().with_name("check-formal-bindings.mjs")


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.coordinates = {"head": "a" * 40, "base": "b" * 40, "tree": "c" * 40}

    def write(self, name, data):
        path = self.root / name
        path.write_text(json.dumps(data) if isinstance(data, dict) else data)
        return path

    def ledger(self, log):
        return {"log": log.name, "sha256": hashlib.sha256(log.read_bytes()).hexdigest()}

    def stateless_fixture(self):
        owner = ".agents/skills/revision-property"
        source = "src/revision_property.py"
        probe = "scripts/test_revision_property.py"
        for name, data in {
            "bin/academic-os": (BINDING_CHECK.parent.parent / "bin/academic-os").read_text(),
            "scripts/repository-profile.py": BINDING_CHECK.with_name("repository-profile.py").read_text(),
            "package.json": '{"type":"module"}\n',
            f"{owner}/SKILL.md": "# Exact revision property\n",
            ".agents/skills/verify/SKILL.md": "# Fixture verification\n",
            ".agents/skills/verify/features/revision.md": "# Revision property\n",
            source: "def matches(candidate, reviewed):\n    return candidate == reviewed\n",
            probe: (
                "import unittest\nfrom src.revision_property import matches\n"
                "class RevisionProperty(unittest.TestCase):\n"
                "    def test_accepts_exact_revision(self):\n"
                "        self.assertTrue(matches('approved', 'approved'))\n"
                "    def test_rejects_changed_revision(self):\n"
                "        self.assertFalse(matches('changed', 'approved'))\n"
            ),
        }.items():
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(data)
        (self.root / "bin/academic-os").chmod(0o700)
        self.write(f"{owner}/coverage.json", {"sourceHashes": {
            path: hashlib.sha256((self.root / path).read_bytes()).hexdigest()
            for path in (source, probe)
        }})
        self.write(".agents/skills/verify/feature-map.json", {"schemaVersion": 1, "features": {
            "revision": {"formalSkills": ["revision-property"], "workflows": ["revision"],
                         "entryPoint": "bin/academic-os revision", "observation": "Compares exact revisions."},
        }})
        area = {
            "journey": ".agents/skills/verify/features/revision.md",
            "behavior": ["bin/academic-os", "revision"],
            "formal": {
            "kind": "stateless", "skill": f"{owner}/SKILL.md", "bindings": f"{owner}/coverage.json",
            "properties": {"sources": [source], "positive": "test_accepts_exact_revision",
                           "negative_control": "test_rejects_changed_revision"},
        }, "protected_runtime": {probe: ["test_accepts_exact_revision", "test_rejects_changed_revision"]}}
        return source, area

    def write_property_policy(self, area):
        self.write("repo-model-cases.json", {})
        return self.write("repo-schema.json", {
            "schema_version": 1, "proof_version": 1, "profile": "formal",
            "template_baseline": {"seed": "public", "tree": "a" * 40},
            "capabilities": {"cli": "bin/academic-os",
                             "feature_map": ".agents/skills/verify/feature-map.json",
                             "verify_skill": ".agents/skills/verify/SKILL.md"},
            "verification_adapter": {
                "schema": ["bin/academic-os", "schema"],
                "verify": ["bin/academic-os", "repo-verify", "--output", "{output}", "--base", "{base}"],
            },
            "supplemental_model_cases": "repo-model-cases.json",
            "subsystems": {"revision-property": area},
        })

    def test_stateless_property_runs_bound_cases_without_a_chart(self):
        source, area = self.stateless_fixture()
        self.write_property_policy(area)
        admitted = subprocess.run(["bin/academic-os", "schema"], cwd=self.root,
                                  capture_output=True, text=True, check=True, timeout=30)
        policy = json.loads(admitted.stdout)
        with patch.dict(gate["profile"].__globals__, {"ROOT": self.root}):
            self.assertEqual(gate["model_cases"](policy, "revision-property"), [])
            result = subprocess.run(["node", str(BINDING_CHECK)], cwd=self.root,
                                    capture_output=True, text=True, check=True, timeout=30)
            self.assertIn("1 formal skills and 2 source bindings match.", result.stdout)
            runtime = {"revision-property": area["protected_runtime"]}
            passed = self.root / "passed"
            passed.mkdir()
            (passed / "tmp").mkdir()
            gate["run_runtime"](runtime, self.coordinates, self.root, passed, passed / "tmp", os.environ, [])
            proof = json.loads((passed / "runtime.log").read_text())
            self.assertEqual(proof["checks"]["revision-property"]["cases"],
                             ["test_accepts_exact_revision", "test_rejects_changed_revision"])
            self.write(source, "def matches(candidate, reviewed):\n    return True\n")
            failed = self.root / "failed"
            failed.mkdir()
            (failed / "tmp").mkdir()
            with self.assertRaisesRegex(ValueError, "did not pass its required check"):
                gate["run_runtime"](runtime, self.coordinates, self.root, failed, failed / "tmp", os.environ, [])
            transcript = (failed / "runtime-revision-property.log").read_text()
            self.assertIn("test_rejects_changed_revision", transcript)
            self.assertIn("AssertionError: True is not false", transcript)

    def test_important_flow_without_a_chart_is_refused(self):
        _, area = self.stateless_fixture()
        formal = area["formal"]
        formal["kind"] = "flow"
        formal.pop("properties")
        formal["model"] = ".agents/skills/revision-property/RevisionFlow.tla"
        formal["config"] = ".agents/skills/revision-property/normal.cfg"
        self.write(formal["model"], "---- MODULE RevisionFlow ----\n====\n")
        self.write(formal["config"], "INIT Init\n")
        self.write_property_policy(area)
        refused = subprocess.run(["bin/academic-os", "schema"], cwd=self.root,
                                 capture_output=True, text=True, timeout=30)
        self.assertEqual(refused.returncode, 1)
        self.assertIn("needs a statechart for its important flow", refused.stderr)
        result = subprocess.run(["node", str(BINDING_CHECK)], cwd=self.root,
                                capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 1)
        self.assertIn("important flow statechart missing", result.stderr)
        formal["chart"] = ".agents/skills/verify/shared-flow.mmd"
        formal["controls"] = [".agents/skills/revision-property/broken.cfg"]
        formal["control_expectations"] = {formal["controls"][0]: "ExactRevision"}
        self.write(formal["chart"], "stateDiagram-v2\n  [*] --> Observe\n  Unreachable --> Settled\n")
        self.write(formal["controls"][0], "INVARIANT ExactRevision\n")
        self.write_property_policy(area)
        with patch.dict(gate["profile"].__globals__, {"ROOT": self.root}):
            self.assertEqual(gate["profile"]()["subsystems"]["revision-property"]["formal"]["chart"], formal["chart"])
        broken = subprocess.run(["node", str(BINDING_CHECK)], cwd=self.root,
                                capture_output=True, text=True, timeout=30)
        self.assertNotEqual(broken.returncode, 0)
        self.assertIn("unreachable", broken.stderr)
        self.write(formal["chart"], "stateDiagram-v2\n  [*] --> Observe\n  Observe --> Settled\n")
        subprocess.run(["node", str(BINDING_CHECK)], cwd=self.root,
                       capture_output=True, text=True, check=True, timeout=30)

    def test_model_readback_requires_exact_run_inventory_verdict_and_log(self):
        case = {"model": "Model.tla", "config": "broken.cfg", "expected": "Denied"}
        path = self.write("owner-broken.log", "Error: Invariant Denied is violated.\n")
        result = {**case, **self.ledger(path), "passed": True, "exit": 12}
        receipt = {
            "schema_version": 1, "proof_version": 1,
            "revision": self.coordinates["head"], "base": self.coordinates["base"],
            "tree": self.coordinates["tree"], "checks": {"owner": [result]},
        }
        self.write("results.json", receipt)
        validate = gate["verified_models"]
        self.assertEqual(len(validate(self.root, self.coordinates, {"owner": [case]})), 1)
        for variant in (
            {**receipt, "base": "d" * 40},
            {**receipt, "checks": {}},
            {**receipt, "checks": {"owner": []}},
            {**receipt, "checks": {"owner": [{**result, "exit": 0}]}},
            {**receipt, "checks": {"owner": [{**result, "passed": False}]}},
        ):
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                self.write("results.json", variant)
                validate(self.root, self.coordinates, {"owner": [case]})
        self.write("results.json", receipt)
        self.write(path.name, "Error: Invariant DifferentRule is violated.\n")
        with self.assertRaisesRegex(ValueError, "expected model result"):
            validate(self.root, self.coordinates, {"owner": [case]})

    def test_runtime_readback_requires_executed_exact_passing_checks(self):
        files = {"test/owner.test.ts": ["positive", "required refusal"]}
        path = self.write("runtime-owner.log", "ok 1 - positive\nok 2 - required refusal\n")
        argv = gate["runtime_command"](files)
        result = {"argv": argv, "cases": list(files.values())[0],
                  **self.ledger(path), "exit": 0, "passed": True}
        receipt = {**self.coordinates, "checks": {"owner": result}}
        ledger = self.write("runtime.log", receipt)
        validate = gate["verified_runtime"]
        validate(ledger, self.coordinates, {"owner": files})
        for variant in (
            {**receipt, "head": "d" * 40},
            {**receipt, "checks": {}},
            {**receipt, "checks": {"owner": {**result, "argv": ["true"]}}},
            {**receipt, "checks": {"owner": {**result, "exit": 1}}},
        ):
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                self.write("runtime.log", variant)
                validate(ledger, self.coordinates, {"owner": files})
        self.write("runtime.log", receipt)
        for transcript in (
            "ok 1 - positive\nok 2 - required refusal # SKIP bad fixture\n",
            "ok 1 - positive\n",
            "ok 1 - positive\nok 2 - required refusal # TODO\n",
            "    ok 1 - positive\n    ok 2 - required refusal\nnot ok 1 - suite teardown\n# fail 0\n",
        ):
            self.write(path.name, transcript)
            self.write("runtime.log", {**receipt, "checks": {"owner": {**result, **self.ledger(path)}}})
            with self.assertRaisesRegex(ValueError, "did not pass"):
                validate(ledger, self.coordinates, {"owner": files})

    def test_runtime_owners_overlap_and_keep_ordered_failure_evidence(self):
        (self.root / "scripts").mkdir()
        fixture = """import os
from pathlib import Path
import time
import unittest

class Owner(unittest.TestCase):
    def test_owner(self):
        scratch = Path(os.environ["TMPDIR"])
        for key in ("TMP", "TEMP", "SQLITE_TMPDIR", "AOS_EXTERNAL_WORK_ROOT"):
            self.assertEqual(Path(os.environ[key]), scratch)
        self.assertEqual(os.environ["JAVA_TOOL_OPTIONS"],
                         f'-XX:-UsePerfData -Djava.io.tmpdir="{scratch}"')
        with (scratch / "result").open("x") as result:
            result.write(Path(__file__).stem)
"""
        owners = {
            "waiter": """
        deadline = time.monotonic() + 3
        while not Path(os.environ["RUNTIME_FIXTURE_SIGNAL"]).exists():
            self.assertLess(time.monotonic(), deadline, "owners did not overlap")
            time.sleep(0.01)
""",
            "signal": """
        Path(os.environ["RUNTIME_FIXTURE_SIGNAL"]).touch()
        self.assertEqual(os.environ["RUNTIME_FIXTURE_FAIL"], "0")
""",
            "third": "",
            "fourth": "",
        }
        expected = {}
        for owner, body in owners.items():
            file = f"scripts/test_{owner}.py"
            self.write(file, fixture + body)
            expected[owner] = {file: ["test_owner"]}
        for failed in (False, True):
            output = self.root / ("failed" if failed else "passed")
            scratch = output / "tmp"
            scratch.mkdir(parents=True)
            env = {**os.environ, "RUNTIME_FIXTURE_SIGNAL": str(output / "signal"),
                   "RUNTIME_FIXTURE_FAIL": "1" if failed else "0"}
            checks = []
            args = (expected, self.coordinates, self.root, output, scratch, env, checks)
            if failed:
                with self.assertRaisesRegex(ValueError, "signal runtime evidence did not pass"):
                    gate["run_runtime"](*args)
            else:
                gate["run_runtime"](*args)
            self.assertEqual([check["name"] for check in checks],
                             [*(f"runtime-{owner}" for owner in expected), "runtime"])
            self.assertEqual(checks[-1]["passed"], not failed)
            ledger = json.loads((output / "runtime.log").read_text())
            self.assertEqual(list(ledger["checks"]), list(expected))
            self.assertEqual(ledger["checks"]["signal"]["passed"], not failed)
            self.assertTrue(ledger["checks"]["fourth"]["passed"])
            self.assertCountEqual(
                [result.read_text() for result in scratch.glob("*/result")],
                [f"test_{owner}" for owner in expected],
            )

    def test_squash_refuses_missing_stale_failed_or_changed_host_evidence(self):
        cases = {"test/host.test.ts": ["retained recovery"]}
        expected = {"owner": cases}
        check_log = self.write("host-runtime-owner.log", "ok 1 - retained recovery\n")
        run = {"name": "host-runtime-owner", **self.ledger(check_log), "exit": 0, "passed": True,
               "argv": gate["runtime_command"](cases), "cases": gate["runtime_names"](cases)}
        checks = [{**run}]
        ledger = self.write("host-runtime.log", {**self.coordinates, "checks": {"owner": run}})
        for name in ("template", "install", "build", "formal-bindings", "host-runtime"):
            path = ledger if name == "host-runtime" else self.write(f"{name}.log", "passed\n")
            checks.append({"name": name, **self.ledger(path), "exit": 0, "passed": True})
        base = {"schema_version": 1, **self.coordinates, "mode": "host-runtime",
                "passed": True, "subsystems": ["owner"], "host_runtime_required": expected,
                "template_tree": None, "checks": checks}
        verify = gate["verify_host_admission"]
        path = self.write("report.json", base)
        self.assertEqual(verify(path, self.coordinates, ["owner"], expected), self.ledger(path)["sha256"])
        with self.assertRaisesRegex(ValueError, "requires the exact host runtime report"):
            verify(None, self.coordinates, ["owner"], expected)
        for variant in ({**base, "base": "e" * 40}, {**base, "passed": False},
                        {**base, "host_runtime_required": {}}, {**base, "checks": checks[1:]}):
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                self.write("report.json", variant)
                verify(path, self.coordinates, ["owner"], expected)
        self.write("report.json", base)
        self.write(check_log.name, "ok 1 - retained recovery # SKIP unsupported host\n")
        with self.assertRaisesRegex(ValueError, "Changed host-runtime log"):
            verify(path, self.coordinates, ["owner"], expected)

    def test_template_source_is_protected_base_or_reviewed_first_adoption_tree(self):
        base, head, approved = "a" * 40, "b" * 40, "c" * 40
        command = gate["template_command"]
        mode = "100755 blob " + "d" * 40 + "\tbin/check-template"
        for has_protected_guard in (False, True):
            def git(*args):
                if args[0] == "cat-file":
                    return "tree"
                return mode if has_protected_guard or args[1] == approved else ""
            with self.subTest(protected=has_protected_guard), patch.dict(command.__globals__, {"git": git}):
                with patch("subprocess.check_output", return_value=b"trusted guard") as read:
                    if not has_protected_guard:
                        with self.assertRaisesRegex(ValueError, "First adoption requires"):
                            command(base, head, None)
                    argv, guard, reference = command(base, head, approved)
                    self.assertEqual((guard, reference), (b"trusted guard", base if has_protected_guard else approved))
                    self.assertEqual(argv[-2:], ["--template-tree", approved])
                    self.assertEqual(read.call_args.args[0][-1], f"{reference}:bin/check-template")

    def test_ready_candidate_rejects_a_moved_head_or_base_before_squash(self):
        coordinates = self.coordinates
        branch = {"protected": True, "commit": {"sha": coordinates["base"]}}
        request = {"base": {"ref": "main", "sha": coordinates["base"]},
                   "head": {"sha": coordinates["head"]}, "draft": False,
                   "state": "open", "mergeable_state": "clean"}
        rules = [{"type": "pull_request", "parameters": {"allowed_merge_methods": ["squash"]}}]
        admit = gate["ready_candidate"]
        for proposed, current, valid in (
            (request, branch, True),
            ({**request, "head": {"sha": "d" * 40}}, branch, False),
            (request, {**branch, "commit": {"sha": "e" * 40}}, False),
            ({**request, "draft": True}, branch, False),
        ):
            with self.subTest(valid=valid), patch.dict(admit.__globals__, {
                "github": lambda endpoint: rules if "/rules/" in endpoint else proposed if "/pulls/" in endpoint else current,
            }):
                if valid:
                    admit(851, coordinates)
                else:
                    with self.assertRaisesRegex(ValueError, "exact head"):
                        admit(851, coordinates)

    def report(self):
        return {
            "profile": "fast", "outcome": "passed",
            "checks": [
                {"action": f"npm run {name}", "outcome": "passed", "exitCode": 0}
                for name in sorted(gate["FAST_CHECKS"])
            ],
        }

    def test_complete_current_report_passes(self):
        self.assertTrue(gate["verify_fast_result"](self.report()))

    def test_missing_duplicate_and_failed_checks_refuse_success(self):
        missing = self.report()
        missing["checks"].pop()
        duplicate = self.report()
        duplicate["checks"][-1] = duplicate["checks"][0]
        failed = self.report()
        failed["checks"][0]["exitCode"] = 1
        for report in (missing, duplicate, failed):
            with self.subTest(report=report):
                self.assertFalse(gate["verify_fast_result"](report))

    def test_malformed_report_refuses_success(self):
        for report in (None, [], {}, {"checks": None}, {"checks": [None]}):
            with self.subTest(report=report):
                self.assertFalse(gate["verify_fast_result"](report))

    def test_wrong_profile_and_failed_outer_verdict_refuse_success(self):
        wrong = self.report()
        wrong["profile"] = "full"
        failed = self.report()
        failed["outcome"] = "failed"
        for report in (wrong, failed):
            self.assertFalse(gate["verify_fast_result"](report))

    def test_outer_zero_exit_requires_complete_project_report(self):
        fast = self.report()
        fast["checks"].pop()
        checks = []
        for name in gate["CHECK_NAMES"]:
            log = self.write(f"{name}.log", fast if name == "fast" else "passed\n")
            checks.append({"name": name, **self.ledger(log), "exit": 0, "passed": True})
        path = self.write("report.json", {
            "schema_version": 1, **self.coordinates, "mode": "protected",
            "subsystems": [], "host_runtime_required": {}, "template_tree": None,
            "passed": True, "checks": checks,
        })
        with self.assertRaisesRegex(ValueError, "complete fast profile"):
            gate["verify_portable_admission"](path, self.coordinates, [], {}, None, {"subsystems": {}})

    def test_removing_an_owner_requires_retiring_or_rebinding_its_implementation(self):
        (self.root / "src").mkdir()
        self.write("src/live.ts", "export const live = true;")
        self.write("current.json", {"sourceHashes": {"src/other.ts": "digest"}})
        current = {"subsystems": {"keeper": {"formal": {"bindings": "current.json"}}}}
        base = {"subsystems": {"old": {"formal": {"bindings": "prior.json"}}}}
        select = gate["proof_selection"]
        def git(*args):
            return ("repo-schema.json" if args[0] == "diff" else
                    json.dumps(base if args[1].endswith("repo-schema.json")
                               else {"sourceHashes": {"src/live.ts": "digest"}}))
        with patch.dict(select.__globals__, {"ROOT": self.root, "git": git}):
            with self.assertRaisesRegex(ValueError, "live sources"):
                select(current, self.coordinates["base"])
            self.write("current.json", {"sourceHashes": {"src/live.ts": "digest"}})
            self.assertEqual(select(current, self.coordinates["base"]), ["keeper"])

    def test_runtime_schema_appends_keep_affected_owners_and_refuse_unsupported_diffs(self):
        select = gate["proof_selection"]
        git_env = {**os.environ, "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null"}

        def git(*args):
            return gate["git"](*args, cwd=self.root, env=git_env)

        def commit():
            git("add", "--all")
            git("-c", "user.name=Proof Fixture", "-c", "user.email=proof@example.invalid",
                "-c", "commit.gpgsign=false", "commit", "--quiet", "--message", "Fixture")
            return git("rev-parse", "HEAD")

        git("init", "--quiet")
        areas = {}
        for name in ("local-verification", "owner", "shared", "idle"):
            directory = self.root / ".agents/skills" / name
            directory.mkdir(parents=True)
            binding = directory / "coverage.json"
            binding.write_text(json.dumps({"sourceHashes": {f"src/{name}.ts": "digest"}}))
            areas[name] = {
                "formal": {"bindings": binding.relative_to(self.root).as_posix()},
                "protected_runtime": {f"test/{name}.test.ts": [f"{name} positive", f"{name} refusal"]},
                "journey": f"docs/{name}.md",
            }
        primary = "test/owner.test.ts"
        extra = "test/extra.test.ts"
        host = "test/host.test.ts"
        areas["owner"]["protected_runtime"][extra] = ["extra refusal"]
        areas["owner"]["host_runtime"] = {host: ["host refusal"]}
        policy = {"subsystems": areas, "enabled": True, "ceiling": 0.1}
        self.write("repo-schema.json", policy)
        base = commit()
        narrow = ["local-verification", "owner"]
        all_owners = sorted(areas)
        changed_file = None

        with patch.dict(select.__globals__, {"ROOT": self.root, "git": git}):
            for label, change, expected in (
                ("protected append", None, narrow),
                ("host append", None, narrow),
                ("new host plan", None, ["local-verification", "shared"]),
                ("new runtime file", None, narrow),
                ("other bound source", "src/shared.ts", ["local-verification", "owner", "shared"]),
                ("unbound source", "src/unbound.ts", all_owners),
                ("unbound test", "test/unbound.test.ts", all_owners),
                ("unbound shipped skill runtime", "skills/learn/scripts/shared.mjs", all_owners),
                ("unbound private skill runtime", ".agents/skills/no-owner/probe.mjs", all_owners),
                ("ordinary documentation", "docs/guide.md", narrow),
                ("build dependency", "package.json", all_owners),
                ("dependency lock", "package-lock.json", all_owners),
                ("TypeScript settings", "tsconfig.json", all_owners),
                ("shared runner", "bin/academic-os", all_owners),
                ("shared model inventory", "repo-model-cases.json", all_owners),
                ("feature assignments", ".agents/skills/verify/feature-map.json", all_owners),
                ("approved template", "AGENTS.md", all_owners),
                ("bool changed to number", None, all_owners),
                ("number changed below float precision", None, all_owners),
                ("duplicate object key", None, all_owners),
                ("duplicate cases", None, all_owners),
                ("malformed mapping", None, all_owners),
                ("reordered cases", None, all_owners),
                ("reordered files", None, all_owners),
                ("removed host plan", None, all_owners),
                ("replaced case", None, all_owners),
                ("moved case", None, all_owners),
                ("owner added", None, [*all_owners, "z-new"]),
                ("no addition", None, all_owners),
                ("schema mode changed", None, all_owners),
            ):
                with self.subTest(label=label):
                    if changed_file:
                        changed_file.unlink()
                    changed_file = self.root / change if change else None
                    if changed_file:
                        changed_file.parent.mkdir(parents=True, exist_ok=True)
                        changed_file.write_text("synthetic change")
                    candidate = json.loads(json.dumps(policy))
                    owner = candidate["subsystems"]["owner"]
                    runtime = owner["protected_runtime"]
                    if label not in {"host append", "new host plan", "new runtime file", "no addition"}:
                        runtime[primary].append("new protected witness")
                    if label == "host append":
                        owner["host_runtime"][host].append("new hosted witness")
                    if label == "new host plan":
                        candidate["subsystems"]["shared"]["host_runtime"] = {host: ["new host case"]}
                    if label == "new runtime file":
                        runtime["test/new.test.ts"] = ["new file witness"]
                    if label == "bool changed to number":
                        candidate["enabled"] = 1
                    if label == "duplicate cases":
                        runtime[extra].append("new protected witness")
                    if label == "malformed mapping":
                        runtime[extra] = "extra refusal"
                    if label == "reordered cases":
                        runtime[primary].reverse()
                    if label == "reordered files":
                        runtime[primary] = runtime.pop(primary)
                    if label == "removed host plan":
                        del owner["host_runtime"]
                    if label == "replaced case":
                        runtime[primary][0] = "replacement"
                    if label == "moved case":
                        runtime[extra].append(runtime[primary].pop(0))
                    if label == "owner added":
                        candidate["subsystems"]["z-new"] = areas["idle"]
                    schema = json.dumps(candidate)
                    if label == "duplicate object key":
                        schema = schema.replace('"enabled": true', '"enabled": false, "enabled": true')
                    if label == "number changed below float precision":
                        schema = schema.replace('"ceiling": 0.1', '"ceiling": 0.10000000000000001')
                    if label == "no addition":
                        schema += "\n"
                    path = self.write("repo-schema.json", schema)
                    path.chmod(0o755 if label == "schema mode changed" else 0o644)
                    commit()
                    self.assertEqual(select(candidate, base), expected)

    def test_selection_uses_protected_and_current_source_owners(self):
        binding = self.write("coverage.json", {"sourceBlobs": {"src/current.ts": "digest"}})
        unrelated = self.write("unrelated.json", {"sourceBlobs": {"src/unrelated.ts": "digest"}})
        area = {"formal": {"bindings": binding.name}, "protected_runtime": {"test/owner.test.ts": ["positive"]},
                "journey": "journey.md"}
        other = {**area, "formal": {"bindings": unrelated.name}}
        profile = {"subsystems": {"local-verification": other, "owner": area, "unrelated": other}}
        nested = ".agents/skills/owner/nested/coverage.json"
        nested_path = self.root / nested
        nested_path.parent.mkdir(parents=True)
        nested_path.write_text(json.dumps({"sourceHashes": {"src/nested.ts": "digest"}}))
        protected_nested = ".agents/skills/owner/previous/bindings.json"
        protected_files = {
            "repo-schema.json": profile,
            binding.name: {"sourceBlobs": {"src/previous.ts": "digest"}},
            unrelated.name: {"sourceBlobs": {"src/unrelated.ts": "digest"}},
            protected_nested: {"guardedRun": {"sourceHashes": {"src/previous-nested.ts": "digest"}}},
        }
        select = gate["proof_selection"]
        affected = ["local-verification", "owner"]
        for changed, expected in (
            ("src/current.ts", affected),
            ("src/previous.ts", affected),
            ("src/nested.ts", affected),
            ("src/previous-nested.ts", affected),
            ("docs/guide.md", ["local-verification"]),
            ("repo-schema.json", [*affected, "unrelated"]),
            ("src/unmapped.ts", [*affected, "unrelated"]),
        ):
            def git(*args):
                if args[0] == "diff":
                    return changed + "\0"
                if args[0] == "ls-tree":
                    return protected_nested + "\0"
                return json.dumps(protected_files[args[1].split(":", 1)[1]])

            with self.subTest(changed=changed), patch.dict(select.__globals__, {"ROOT": self.root, "git": git}):
                self.assertEqual(select(profile, self.coordinates["base"]), expected)


if __name__ == "__main__":
    unittest.main()
