from pathlib import Path
import runpy
import unittest
from unittest.mock import Mock, patch


here = Path(__file__).resolve()
source = here.with_name("github_pr_status.py")
if not source.is_file():
    source = here.parents[3] / "bin/github_pr_status.py"
helper = runpy.run_path(str(source))
PullRequest = helper["PullRequest"]
StatusPublisher = helper["StatusPublisher"]
verify_status = helper["verify_status"]
HEAD = "a" * 40
BASE = "b" * 40
NEW = {"id": 45, "context": "local-verification", "state": "success", "creator": {"id": 17}}
OLD = {"id": 44, "context": "local-verification", "state": "pending", "creator": {"id": 17}}


class EffectiveStatusTest(unittest.TestCase):
    def assertStatus(self, statuses):
        def response(endpoint):
            if endpoint.endswith("/status"):
                return {"sha": HEAD, "statuses": [NEW]}
            return statuses

        with patch.dict(verify_status.__globals__, api=response), patch("time.sleep"):
            verify_status("repos/example/application", HEAD, 45, "success", 17)

    def test_effective_success(self):
        self.assertStatus([NEW, OLD])

    def test_superseded_or_unexpected_status_refuses(self):
        for statuses in ([OLD], [OLD, NEW], [NEW | {"creator": {"id": 99}}]):
            with self.subTest(statuses=statuses), self.assertRaises(ValueError):
                self.assertStatus(statuses)

    def test_readback_waits_for_the_effective_view_without_republishing(self):
        responses = iter((
            {"sha": HEAD, "statuses": [OLD]}, [NEW, OLD],
            {"sha": HEAD, "statuses": [NEW]}, [NEW, OLD],
        ))
        with patch.dict(verify_status.__globals__, api=lambda _: next(responses)), patch("time.sleep") as wait:
            verify_status("repos/example/application", HEAD, 45, "success", 17)
        wait.assert_called_once_with(0.5)


class PublisherTest(unittest.TestCase):
    def setUp(self):
        self.candidate = PullRequest("example/application", 3, HEAD, BASE, Path("/candidate"))
        self.gate = StatusPublisher.__init__.__globals__

    def test_reports_arbitrary_repository_verdict(self):
        api = Mock(side_effect=({"id": 17}, {"id": 44}, {"id": 45}))
        current = Mock()
        verify = Mock()
        with patch.dict(self.gate, api=api, verify_candidate=current, verify_status=verify):
            status = StatusPublisher(self.candidate)
            pending = status.pending()
            self.assertEqual(status.finish(pending, "success"), 45)
        endpoint = f"repos/example/application/statuses/{HEAD}"
        self.assertEqual([entry.args[:2] for entry in api.call_args_list],
                         [("user",), (endpoint, "state=pending"), (endpoint, "state=success")])
        self.assertEqual(current.call_count, 2)
        verify.assert_any_call("repos/example/application", HEAD, 44, "pending", 17)

    def test_changed_candidate_or_pending_prevents_final_write(self):
        for reject_pending in (False, True):
            api = Mock(return_value={"id": 17})
            error = ValueError("stale")
            read = Mock(side_effect=error if reject_pending else None)
            current = Mock(side_effect=None if reject_pending else error)
            with self.subTest(reject_pending=reject_pending), patch.dict(
                self.gate, api=api, verify_candidate=current, verify_status=read
            ):
                with self.assertRaisesRegex(ValueError, "stale"):
                    StatusPublisher(self.candidate).finish(44, "success")
            api.assert_called_once_with("user")


if __name__ == "__main__":
    unittest.main()
