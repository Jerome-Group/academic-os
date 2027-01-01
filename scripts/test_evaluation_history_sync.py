"""Exercise weekly history sync through the collector and both source readers."""

import json
import os
from pathlib import Path
import plistlib
import sqlite3
import subprocess
import sys
import tempfile
import unittest


SCRIPTS = Path(__file__).resolve().parent
STAMP = "2026-01-02T03:04:05Z"
ARCHIVED_ID = "00000000-0000-0000-0000-000000000001"
T3_ID = "00000000-0000-0000-0000-000000000002"


def private_json(path, value):
    path.write_text(json.dumps(value))
    path.chmod(0o600)


class HistorySync(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "darwin", "T3 host isolation uses macOS")
    def test_archived_codex_t3_replay_and_partial_failure(self):
        root = Path(os.environ["AOS_EXTERNAL_WORK_ROOT"])
        with tempfile.TemporaryDirectory(prefix="history-sync-test.", dir=root / "tmp") as tmp:
            self.exercise(Path(tmp))

    def exercise(self, root):
        corpus, codex, t3 = (root / name for name in ("corpus", "codex", "t3"))
        for folder in (corpus, codex, t3):
            folder.mkdir(mode=0o700)
        self.codex_fixture(codex)
        self.t3_fixture(t3)
        fleet, sources, status = (root / name for name in ("fleet.json", "t3.json", "status.json"))
        private_json(fleet, {"version": 1, "store": str(corpus),
                             "profiles": [{"profile": "test.codex", "home": str(codex)}]})
        info = subprocess.check_output(["/usr/sbin/diskutil", "info", "-plist", "/"], timeout=15)
        good = {"profile": "test.t3", "home": str(t3), "volumeUUID": plistlib.loads(info)["VolumeUUID"]}
        config = {"version": 1, "sources": [good]}
        private_json(sources, config)
        subprocess.run([sys.executable, str(SCRIPTS / "evaluation-history.py"),
                        "--store", str(corpus), "init"], check=True, capture_output=True, timeout=15)

        def run(expected_exit):
            process = subprocess.run([sys.executable, str(SCRIPTS / "sync-evaluation-history.py"),
                                      "--fleet", str(fleet), "--t3-sources", str(sources), "--status", str(status)],
                                     capture_output=True, timeout=30)
            self.assertEqual(process.returncode, expected_exit, process.stderr)
            output = status.read_text()
            self.assertNotIn("Synthetic", output)
            self.assertEqual(status.stat().st_mode & 0o777, 0o600)
            return json.loads(output)

        result = run(0)
        self.assertEqual(result["outcome"], "completed")
        self.assertEqual([item["indexed"] for item in result["sources"]], [1, 1])
        self.assertEqual([item["archived"] for item in result["sources"]], [1, 1])
        self.assertEqual(result["sources"][1]["omittedMessages"], 1)
        self.assertEqual(result["sources"][1]["injected"], 1)
        self.assertEqual(result["sources"][1]["stoppedMessages"], 1)
        with sqlite3.connect(corpus / "conversations.sqlite") as db:
            self.assertEqual(self.conversations(db), [
                ("test.codex", "Synthetic archived question"),
                ("test.t3", "Synthetic T3 question"),
                ("test.t3", "Synthetic T3 answer"),
            ])
            family = json.loads(subprocess.check_output([sys.executable, str(SCRIPTS / "evaluation-history.py"),
                "--store", str(corpus), "family", ARCHIVED_ID]))
            self.assertEqual(family["sideChats"], 1)
            by_native = json.loads(subprocess.check_output([sys.executable, str(SCRIPTS / "evaluation-history.py"),
                "--store", str(corpus), "family", "00000000-0000-0000-0000-000000000003"]))
            self.assertEqual(family, by_native)
            child = family["items"][0]
            self.assertEqual((child["thread"], child["scope"]), (T3_ID, "Y9S1/ZZ0000"))
            self.assertEqual(child["coverage"], dict(turns=1, models=1, efforts=1, totals=1))
            meta = json.loads(db.execute("""SELECT body FROM heads JOIN events USING(edition)
                JOIN fragments USING(hash) WHERE profile='test.t3' AND json_extract(body,'$.kind')='turn'""").fetchone()[0])["meta"]
            self.assertEqual((meta["effort"], meta["tokens"]["total_tokens"]), ("low", 120))
            self.assertEqual(family["items"][1]["coverage"]["efforts"], 1)
            baseline = db.execute("SELECT count(*) FROM editions").fetchone()[0]
            self.assertEqual([item["unchanged"] for item in run(0)["sources"]], [1, 1])
            self.assertEqual(db.execute("SELECT count(*) FROM editions").fetchone()[0], baseline)
            original = db.execute("SELECT edition FROM heads WHERE profile='test.t3'").fetchone()[0]
            config["sources"].append({**good, "profile": "test.offline", "volumeUUID": ARCHIVED_ID})
            private_json(sources, config)
            with sqlite3.connect(t3 / "statev2.sqlite") as upstream:
                upstream.execute("""UPDATE orchestration_v2_projection_turn_items
                                      SET payload_json=json_set(payload_json,'$.text','Synthetic revised answer')
                                      WHERE turn_item_id='a'""")
            result = run(2)
            self.assertEqual(result["outcome"], "partial")
            self.assertEqual(result["sources"][1]["updated"], 1)
            self.assertEqual(result["sources"][2]["error"], "source-unavailable")
            self.assertIn(("test.t3", "Synthetic revised answer"), self.conversations(db))
            self.assertEqual(db.execute("SELECT count(*) FROM events WHERE edition=?", (original,)).fetchone()[0], 3)
            self.assertEqual(db.execute("SELECT count(*) FROM heads WHERE profile='test.offline'").fetchone()[0], 0)
            with sqlite3.connect(t3 / "statev2.sqlite") as upstream:
                for table, columns in [
                    ("threads", "project_id,archived_at,deleted_at,created_at,title,payload_json"),
                    ("provider_threads", "payload_json"),
                    ("turn_items", "ordinal,'copy',type,status,updated_at,provider_turn_id,payload_json"),
                ]:
                    name = "orchestration_v2_projection_" + table
                    upstream.execute(f"INSERT INTO {name} SELECT 'copy',{columns} FROM {name} WHERE thread_id=?"
                                     + (" AND turn_item_id='q'" if table == "turn_items" else ""), (T3_ID,))
            run(2)
            joined = json.loads(subprocess.check_output([sys.executable, str(SCRIPTS / "evaluation-history.py"),
                "--store", str(corpus), "family", "copy"]))
            self.assertEqual(len(joined["items"]), 3)
            self.assertEqual(joined["sideChats"], 1)
            with sqlite3.connect(t3 / "statev2.sqlite") as upstream:
                upstream.execute("DELETE FROM orchestration_v2_projection_provider_threads WHERE thread_id='copy'")
            run(2)
            unlinked = json.loads(subprocess.check_output([sys.executable, str(SCRIPTS / "evaluation-history.py"),
                "--store", str(corpus), "family", "copy"]))
            self.assertEqual(unlinked["sideChats"], 2)
            t3.rename(root / "offline-t3")
            result = run(2)
            self.assertEqual(result["sources"][1]["outcome"], "failed")
            self.assertIn("lastSuccessAt", result["sources"][1])
            self.assertIn(("test.t3", "Synthetic revised answer"), self.conversations(db))

    def conversations(self, db):
        return db.execute("""
            SELECT h.profile,json_extract(f.body,'$.text')
              FROM heads h JOIN events USING(edition) JOIN fragments f USING(hash)
             WHERE h.present=1 AND json_extract(f.body,'$.kind')='message' ORDER BY h.profile,seq
        """).fetchall()

    def codex_fixture(self, home):
        archive = home / "archived_sessions"
        archive.mkdir(mode=0o700)
        path = archive / f"rollout-2026-01-02T03-04-05-{ARCHIVED_ID}.jsonl"
        cwd = "/synthetic/Modules/Y9S1/ZZ0000"
        records = [
            ("session_meta", {"id": ARCHIVED_ID, "source": "vscode", "cwd": cwd}),
            ("turn_context", {"model": "fixture", "effort": "medium"}),
            ("event_msg", {"type": "task_started", "turn_id": ARCHIVED_ID}),
            ("event_msg", {"type": "user_message", "message": "[T3 Code: the agent in T3 thread synthetic]"}),
            ("response_item", {"type": "message", "role": "user",
                               "content": [{"type": "input_text", "text": "Synthetic archived question"}]}),
        ]
        path.write_text("".join(json.dumps({"timestamp": STAMP, "type": kind, "payload": body}) + "\n"
                                for kind, body in records))
        with sqlite3.connect(home / "state_5.sqlite") as db:
            db.execute("""CREATE TABLE threads(id TEXT PRIMARY KEY,rollout_path TEXT,cwd TEXT,
                           title TEXT,source TEXT,thread_source TEXT,archived INTEGER)""")
            db.execute("INSERT INTO threads VALUES(?,?,?,?,?,?,?)",
                       (ARCHIVED_ID, str(path), cwd, "Synthetic Codex", "vscode", "user", 1))

    def t3_fixture(self, home):
        with sqlite3.connect(home / "statev2.sqlite") as db:
            db.executescript("""
              CREATE TABLE projection_projects(project_id TEXT PRIMARY KEY, workspace_root TEXT);
              CREATE TABLE projection_thread_messages(message_id TEXT PRIMARY KEY);
              CREATE TABLE orchestration_v2_projection_threads(
                thread_id TEXT PRIMARY KEY, project_id TEXT, archived_at TEXT,
                deleted_at TEXT, created_at TEXT, title TEXT, payload_json TEXT);
              CREATE TABLE orchestration_v2_projection_turn_items(
                thread_id TEXT, ordinal INTEGER, turn_item_id TEXT PRIMARY KEY, type TEXT,
                status TEXT, updated_at TEXT, provider_turn_id TEXT, payload_json TEXT);
              CREATE INDEX items_by_thread ON orchestration_v2_projection_turn_items(thread_id,ordinal,turn_item_id);
              CREATE TABLE orchestration_v2_projection_provider_turns(provider_turn_id,thread_id,started_at,
                completed_at,status,payload_json,run_attempt_id,ordinal);
              CREATE TABLE orchestration_v2_projection_run_attempts(attempt_id,thread_id,run_id);
              CREATE TABLE orchestration_v2_projection_runs(run_id,thread_id,provider,payload_json);
              CREATE TABLE orchestration_v2_projection_provider_threads(thread_id,payload_json);
              INSERT INTO projection_projects VALUES('fixture','/synthetic/Modules/Y9S1/ZZ0000');
            """)
            db.execute("INSERT INTO orchestration_v2_projection_threads VALUES(?,?,?,?,?,?,?)",
                       (T3_ID, "fixture", STAMP, None, STAMP, "Synthetic T3", '{"createdBy":"user"}'))
            db.execute("UPDATE orchestration_v2_projection_threads SET payload_json=?", (json.dumps({
                "createdBy": "system", "lineage": {"parentThreadId": ARCHIVED_ID, "relationshipToParent": "fork"}}),))
            db.execute("INSERT INTO orchestration_v2_projection_provider_threads VALUES(?,?)",
                       (T3_ID, json.dumps({"driver": "codex", "nativeThreadRef": {
                           "nativeId": "00000000-0000-0000-0000-000000000003"}})))
            db.execute("INSERT INTO orchestration_v2_projection_provider_turns VALUES(?,?,?,?,?,?,1,1)",
                       (T3_ID, T3_ID, STAMP, STAMP, "completed", json.dumps({"model": "fixture",
                        "turnTokenUsage": {"inputTokens": 100, "outputTokens": 20, "cachedInputTokens": 80}})))
            db.execute("INSERT INTO orchestration_v2_projection_run_attempts VALUES(1,?,1)", (T3_ID,))
            db.execute("INSERT INTO orchestration_v2_projection_runs VALUES(1,?,?,?)",
                       (T3_ID, "codex", json.dumps({"modelSelection": {"options": [
                           {"id": "reasoningEffort", "value": "low"}]}})))
            messages = [
                ("q", "user", "Synthetic T3 question", "user"),
                ("a", "assistant", "Synthetic T3 answer", "agent"),
                ("g", "user", "Synthetic delegated input", "agent"),
                ("tool", "command_execution", "Synthetic tool output", "agent"),
                ("context", "user", "<environment_context>fixture", "user"),
                ("stop", "assistant", "Synthetic partial", "agent"),
                ("large", "assistant", "x" * 262145, "agent"),
            ]
            for ordinal, (key, role, body, author) in enumerate(messages):
                kind = role + "_message" if role in ("user", "assistant") else role
                message = json.dumps({"messageId": key, "text": body, "createdBy": author})
                db.execute("INSERT INTO orchestration_v2_projection_turn_items VALUES(?,?,?,?,?,?,?,?)",
                           (T3_ID, ordinal, key, kind, "interrupted" if key == "stop" else "completed", STAMP, T3_ID, message))


if __name__ == "__main__":
    unittest.main()
