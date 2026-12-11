#!/usr/bin/env python3
"""Exercise proof selection and fail-closed Academic OS evidence readback."""

import hashlib
import json
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch


gate = runpy.run_path(str(Path(__file__).with_name("repository-profile.py")))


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

    def test_squash_refuses_missing_stale_failed_or_changed_host_evidence(self):
        cases = {"test/host.test.ts": ["retained recovery"]}
        expected = {"owner": cases}
        check_log = self.write("host-runtime-owner.log", "ok 1 - retained recovery\n")
        run = {"name": "host-runtime-owner", **self.ledger(check_log), "exit": 0, "passed": True,
               "argv": gate["runtime_command"](cases), "cases": gate["runtime_names"](cases)}
        checks = [{**run}]
        ledger = self.write("host-runtime.log", {**self.coordinates, "checks": {"owner": run}})
        for name in ("install", "build", "formal-bindings", "host-runtime"):
            path = ledger if name == "host-runtime" else self.write(f"{name}.log", "passed\n")
            checks.append({"name": name, **self.ledger(path), "exit": 0, "passed": True})
        base = {"schema_version": 1, **self.coordinates, "mode": "host-runtime",
                "passed": True, "subsystems": ["owner"], "host_runtime_required": expected,
                "checks": checks}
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
        with self.assertRaisesRegex(ValueError, "Changed host log"):
            verify(path, self.coordinates, ["owner"], expected)

    def test_selection_uses_protected_and_current_source_owners(self):
        binding = self.write("coverage.json", {"sourceBlobs": {"src/current.ts": "digest"}})
        area = {"formal": {"bindings": binding.name}, "protected_runtime": {"test/owner.test.ts": ["positive"]},
                "journey": "journey.md"}
        profile = {"subsystems": {name: area for name in ("local-verification", "owner")}}
        nested = ".agents/skills/owner/nested/coverage.json"
        nested_path = self.root / nested
        nested_path.parent.mkdir(parents=True)
        nested_path.write_text(json.dumps({"sourceHashes": {"src/nested.ts": "digest"}}))
        base_profile = json.dumps(profile)
        prior_binding = json.dumps({"sourceBlobs": {"src/previous.ts": "digest"}})
        select = gate["proof_selection"]
        for changed, expected in (
            ("src/previous.ts", ["local-verification", "owner"]),
            ("src/nested.ts", ["local-verification", "owner"]),
            ("docs/guide.md", ["local-verification"]),
            ("repo-schema.json", ["local-verification", "owner"]),
            ("src/unmapped.ts", ["local-verification", "owner"]),
        ):
            with self.subTest(changed=changed), patch.dict(select.__globals__, {
                "ROOT": self.root,
                "git": lambda *args: (changed + "\0" if args[0] == "diff" else
                                      "" if args[0] == "ls-tree" else
                                      base_profile if args[1].endswith("repo-schema.json") else prior_binding),
            }):
                self.assertEqual(select(profile, self.coordinates["base"]), expected)


if __name__ == "__main__":
    unittest.main()
