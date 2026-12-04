#!/usr/bin/env python3
"""Exercise the repository gate's report validation and failed child behavior."""

import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from github_pr_status import PullRequest

SPEC = importlib.util.spec_from_file_location("verify_pr", Path(__file__).with_name("verify-pr.py"))
gate = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(gate)


class RepositoryGateTests(unittest.TestCase):
    def report(self):
        return {
            "profile": "fast", "outcome": "passed",
            "checks": [
                {"action": f"npm run {name}", "outcome": "passed", "exitCode": 0}
                for name in sorted(gate.CHECKS)
            ],
        }

    def test_complete_current_report_passes(self):
        self.assertTrue(gate.verify_result(self.report()))

    def test_missing_duplicate_and_failed_checks_refuse_success(self):
        missing = self.report()
        missing["checks"].pop()
        duplicate = self.report()
        duplicate["checks"][-1] = duplicate["checks"][0]
        failed = self.report()
        failed["checks"][0]["exitCode"] = 1
        for report in (missing, duplicate, failed):
            with self.subTest(report=report):
                self.assertFalse(gate.verify_result(report))

    def test_malformed_report_refuses_success(self):
        for report in (None, [], {}, {"checks": None}, {"checks": [None]}):
            with self.subTest(report=report):
                self.assertFalse(gate.verify_result(report))

    def test_wrong_profile_and_failed_outer_verdict_refuse_success(self):
        wrong = self.report()
        wrong["profile"] = "full"
        failed = self.report()
        failed["outcome"] = "failed"
        for report in (wrong, failed):
            self.assertFalse(gate.verify_result(report))

    def test_failed_child_stops_before_later_commands(self):
        candidate = PullRequest("Jerome-Group/academic-os", 1, "a" * 40, "b" * 40, Path("/candidate"))
        receipt = {"checks": []}
        with tempfile.TemporaryDirectory() as temporary:
            evidence = Path(temporary)
            failed = {"check": "secrets", "exit": 1}
            with patch.object(gate, "run_step", return_value=failed) as step:
                with self.assertRaisesRegex(ValueError, "secrets failed"):
                    gate.run_checks(candidate, evidence, receipt, Path("/external-run"), temporary)
                self.assertEqual(step.call_count, 1)
                self.assertEqual(receipt["checks"], [failed])

    def test_outer_zero_exit_requires_complete_project_report(self):
        candidate = PullRequest("Jerome-Group/academic-os", 1, "a" * 40, "b" * 40, Path("/candidate"))
        report = self.report()
        report["checks"].pop()
        with tempfile.TemporaryDirectory() as temporary:
            evidence = Path(temporary)
            (evidence / "project.log").write_text(json.dumps(report))
            with patch.object(gate, "run_step", return_value={"exit": 0}):
                with self.assertRaisesRegex(ValueError, "every expected check"):
                    gate.run_checks(candidate, evidence, {"checks": []}, Path("/external-run"), temporary)


if __name__ == "__main__":
    unittest.main()
