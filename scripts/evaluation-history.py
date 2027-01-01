"""Private, on-demand Codex evaluation corpus. Only synthetic data belongs in Git."""
import argparse
from collections import Counter
import contextlib
from datetime import datetime, timezone
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import select
import signal
import sqlite3
import stat
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
READER = ROOT / "scripts/evaluation-source.py"
MAX_LINE = 16 * 1024 * 1024
DEFAULT_TIMEOUT_SECONDS = 300
MAX_TIMEOUT_SECONDS = 3600
ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
SHA = re.compile(r"[0-9a-f]{64}")
PROBLEMS = (ValueError, KeyError, TypeError, OSError, OverflowError, sqlite3.Error, subprocess.SubprocessError)
LABEL = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}")
EVIDENCE = {"rollout", "projected", "partial", "metadata", "excluded", "prompts"}
SCHEMA = """
BEGIN IMMEDIATE;
PRAGMA application_id=0x414f5348;
PRAGMA user_version=1;
CREATE TABLE refreshes(
    run INTEGER PRIMARY KEY, profile TEXT NOT NULL, binding TEXT NOT NULL,
    observed TEXT NOT NULL, result TEXT
);
CREATE INDEX by_profile ON refreshes(profile, run);
CREATE TABLE editions(
    edition INTEGER PRIMARY KEY, profile TEXT NOT NULL, thread TEXT NOT NULL,
    created_in INTEGER NOT NULL REFERENCES refreshes, digest TEXT,
    scope TEXT, kind TEXT NOT NULL, evidence TEXT NOT NULL, archived INTEGER,
    header TEXT NOT NULL, footer TEXT, UNIQUE(profile, thread, digest)
);
CREATE TABLE heads(
    profile TEXT, thread TEXT, fingerprint TEXT NOT NULL, edition INTEGER NOT NULL REFERENCES editions,
    first_seen INTEGER NOT NULL REFERENCES refreshes, changed INTEGER NOT NULL REFERENCES refreshes,
    present INTEGER NOT NULL, PRIMARY KEY(profile,thread)
) WITHOUT ROWID;
CREATE TABLE native(
    original INTEGER PRIMARY KEY REFERENCES editions, augmented INTEGER UNIQUE NOT NULL REFERENCES editions
);
CREATE TABLE fragments(hash BLOB PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE events(
    edition INTEGER REFERENCES editions ON DELETE CASCADE, seq INTEGER,
    hash BLOB NOT NULL REFERENCES fragments, PRIMARY KEY(edition,seq)
) WITHOUT ROWID;
CREATE TABLE cases(
    name TEXT, edition INTEGER REFERENCES editions, first INTEGER, last INTEGER,
    purpose TEXT NOT NULL, note TEXT NOT NULL,
    PRIMARY KEY(name,edition,first,last)
) WITHOUT ROWID;
CREATE TABLE trials(
    trial TEXT PRIMARY KEY, name TEXT NOT NULL, release TEXT NOT NULL,
    captured TEXT NOT NULL, result TEXT NOT NULL
);
COMMIT;
"""


def require(condition, reason="Invalid or incomplete history stream"):
    if not condition:
        raise ValueError(reason)


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def regular_private(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
            and not info.st_mode & 0o077, "Expected a private ordinary file")


@contextlib.contextmanager
def database(folder, action):
    require(folder.is_absolute() and folder.resolve(strict=True) == folder and folder.is_dir()
            and folder.stat().st_uid == os.getuid() and not folder.stat().st_mode & 0o077
            and all(not (p / ".git").exists() for p in (folder, *folder.parents)),
            "Use an owner-only directory outside any checkout")
    path = folder / "conversations.sqlite"
    if action == "init":
        if not any(folder.iterdir()):
            os.close(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
        else:
            require(all(p in (path, path.with_name(path.name + "-journal")) for p in folder.iterdir())
                    and path.lstat().st_size == 0,
                    "Only an empty directory or interrupted empty store can be initialized")
    regular_private(path)
    for suffix in ("-journal", "-wal", "-shm"):
        sidecar = path.with_name(path.name + suffix)
        if os.path.lexists(sidecar):
            regular_private(sidecar)
    mode = "rw" if action in {"init", "refresh", "pin", "grade", "review", "corroborate"} else "ro"
    with contextlib.closing(sqlite3.connect(path.as_uri() + "?mode=" + mode, uri=True, timeout=2)) as db:
        db.row_factory = sqlite3.Row
        db.executescript("""
            PRAGMA trusted_schema=OFF;
            PRAGMA foreign_keys=ON;
            PRAGMA temp_store=MEMORY;
            PRAGMA cache_size=-8192;
            PRAGMA synchronous=FULL;
        """)
        if action == "init":
            db.executescript(SCHEMA)
        require(db.execute("PRAGMA application_id").fetchone()[0] == 0x414f5348 and
                db.execute("PRAGMA user_version").fetchone()[0] == 1, "Unsupported corpus version")
        with db:
            yield db


def classify(header):
    cwd = header.get("cwd") or ""
    roots = re.findall(r"(?:^|/)Modules/((?:Y\d+S\d+|Research)/[^/]+)(?=/|$)", cwd)
    scope = roots[-1] if roots else None
    activity = header["meta"]["activity"]
    require(activity in {"interactive", "companion", "exec", "delegated", "agent-created", "unknown", "background", "prompt-log"})
    return scope, "user" if activity == "interactive" else activity


def read_record(stream):
    raw = stream.readline(MAX_LINE + 1)
    require(raw.endswith(b"\n") and len(raw) <= MAX_LINE)
    item = json.loads(raw)
    require(isinstance(item, dict) and isinstance(item.get("kind"), str))
    return item


def edition(db, next_item, run, profile, header):
    thread, evidence = header["id"], header["evidence"]
    require(evidence in EVIDENCE and isinstance(header.get("source"), str)
            and isinstance(header.get("archived"), (bool, type(None))))
    scope, kind = classify(header)
    require((kind == "prompt-log") == (evidence == "prompts"))
    text = encoded(header)
    row = db.execute("""INSERT INTO editions(profile,thread,created_in,scope,kind,evidence,archived,header)
                        VALUES(?,?,?,?,?,?,?,?)""",
                     (profile, thread, run, scope, kind, evidence, header["archived"], text)).lastrowid
    digest = hashlib.sha256(text.encode())
    count = seq = 0
    while True:
        item = next_item()
        if item["kind"] == "done":
            require(item.get("id") == thread and item.get("messages") == count)
            break
        require(evidence not in {"metadata", "excluded"} and kind in {"user", "companion", "exec", "agent-created", "prompt-log"}
                and not (kind == "exec" and header.get("origin") != "user"))
        if item["kind"] == "message":
            require(item.get("role") in {"assistant", "user"} and isinstance(item.get("text"), str)
                    and isinstance(item.get("key"), str) and item.get("phase") in (None, "final_answer", "commentary")
                    and item.keys() <= {"kind", "role", "phase", "text", "key", "at", "parts", "turn"})
            require(kind != "prompt-log" or item["role"] == "user")
            count += 1
        else:
            require(kind != "prompt-log" and item["kind"] == "turn" and isinstance(item.get("turn"), str)
                    and item.keys() <= {"kind", "turn", "started", "ended", "meta"})
        seq += 1
        body = encoded(item)
        key = hashlib.sha256(body.encode()).digest()
        digest.update(key)
        db.execute("INSERT OR IGNORE INTO fragments VALUES(?,?)", (key, body))
        db.execute("INSERT INTO events VALUES(?,?,?)", (row, seq, key))
    footer = encoded(item)
    digest.update(footer.encode())
    rev = digest.hexdigest()
    existing = db.execute("SELECT edition FROM editions WHERE profile=? AND thread=? AND digest=?",
                          (profile, thread, rev)).fetchone()
    if existing:
        db.execute("DELETE FROM editions WHERE edition=?", (row,))
        return existing[0]
    db.execute("UPDATE editions SET digest=?,footer=? WHERE edition=?", (rev, footer, row))
    return row


def ingest(db, stream, run, profile, prior, hints):
    pending = set(prior)
    seen = set()
    changes = Counter()
    while True:
        header = read_record(stream)
        if header["kind"] == "end":
            require(header.get("count") == len(seen) and isinstance(header.get("stats"), dict)
                    and stream.read(1) == b"")
            break
        thread, fingerprint = header["id"], header["fingerprint"]
        require(ID.fullmatch(thread) and SHA.fullmatch(fingerprint) and thread not in seen)
        seen.add(thread)
        pending.discard(thread)
        previous = prior.get(thread)
        if header["kind"] == "same":
            require(hints.get(thread) == fingerprint)
            changes["unchanged"] += 1
            continue
        require(header["kind"] == "thread")
        number = edition(db, lambda: read_record(stream), run, profile, header)
        native = db.execute("SELECT augmented FROM native WHERE original=?", (number,)).fetchone()
        if native:
            number = native[0]
        if previous and previous["edition"] == number:
            changes["unchanged"] += 1
            continue
        changes["updated" if previous else "added"] += 1
        db.execute("""INSERT INTO heads VALUES(?,?,?,?,?,?,1)
                      ON CONFLICT(profile,thread) DO UPDATE SET
                        fingerprint=excluded.fingerprint,edition=excluded.edition,
                        changed=excluded.changed,present=1""",
                   (profile, thread, fingerprint, number, run, run))
    for thread in pending:
        db.execute("UPDATE heads SET changed=?,present=0 WHERE profile=? AND thread=?",
                   (run, profile, thread))
    return {"profile": profile, "run": run, "indexed": len(seen), **changes,
            "absent": len(pending), "stats": header["stats"]}


def timeout_seconds(value):
    require(type(value) is int and 1 <= value <= MAX_TIMEOUT_SECONDS,
            f"Use a history reader timeout from 1 to {MAX_TIMEOUT_SECONDS} seconds")
    return value


def remaining_time(deadline):
    remaining = deadline - time.monotonic()
    require(remaining > 0, "History reader timed out")
    return remaining


def ready_pipe(fd, event, deadline):
    poller = select.poll()
    poller.register(fd, event)

    def wait():
        require(poller.poll(math.ceil(remaining_time(deadline) * 1000)), "History reader timed out")
    return wait


class ReaderOutput(io.RawIOBase):
    def __init__(self, fd, deadline):
        super().__init__()
        self.fd = fd
        self.wait = ready_pipe(fd, select.POLLIN, deadline)

    def readable(self):
        return True

    def readinto(self, buffer):
        self.wait()
        return os.readv(self.fd, [buffer])


def read_profile(db, command, seconds, run, profile, prior, hints):
    deadline = time.monotonic() + seconds
    proc = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, start_new_session=True)
    with proc.stdin, proc.stdout:
        try:
            pending = memoryview(encoded({"version": 1, "seen": hints}).encode() + b"\n")
            fd = proc.stdin.fileno()
            os.set_blocking(fd, False)
            writable = ready_pipe(fd, select.POLLOUT, deadline)
            while pending:
                writable()
                pending = pending[os.write(fd, pending):]
            proc.stdin.close()

            with io.BufferedReader(ReaderOutput(proc.stdout.fileno(), deadline)) as stream:
                result = ingest(db, stream, run, profile, prior, hints)
            try:
                exit_code = proc.wait(timeout=remaining_time(deadline))
            except subprocess.TimeoutExpired:
                raise ValueError("History reader timed out") from None
            require(exit_code == 0, "History reader did not finish cleanly")
            return result
        finally:
            # The direct child keeps this process group ID reserved until reaped.
            if proc.returncode is None:
                # Darwin can return EPERM for a group containing only an exited leader.
                with contextlib.suppress(ProcessLookupError, PermissionError):
                    os.killpg(proc.pid, signal.SIGKILL)
                proc.wait(timeout=2)


def refresh(db, args, *, source_command=None, source_reader=READER, source_identity=None):
    require(LABEL.fullmatch(args.profile) and args.home.is_absolute(), "Specify a stable profile and absolute home")
    seconds = timeout_seconds(args.timeout_seconds)
    if args.via:
        require(args.via.is_absolute(), "The transport must be explicit")
        command = [str(args.via), args.profile, str(args.home), str(READER)]
    else:
        command = [sys.executable, "-I", "-B", str(READER), str(args.home)]
    binding = sha(encoded([str(args.home), source_identity or str(args.via or "local")]).encode())

    def reader_digest():
        source = READER.read_bytes()
        if source_reader != READER:
            source += b"\0" + source_reader.read_bytes()
        return sha(source)

    reader = reader_digest()
    if source_command is not None:
        command = source_command()
    db.execute("BEGIN IMMEDIATE")
    prior_run = db.execute("SELECT binding,result FROM refreshes WHERE profile=? ORDER BY run DESC LIMIT 1",
                           (args.profile,)).fetchone()
    require(not prior_run or prior_run["binding"] == binding, "The profile has a different source binding")
    prior = {row["thread"]: row for row in db.execute(
        "SELECT * FROM heads WHERE profile=? AND present=1", (args.profile,))}
    same_reader = prior_run and json.loads(prior_run["result"])["reader"] == reader
    hints = {k: v["fingerprint"] for k, v in prior.items()} if same_reader and not args.full else {}
    run = db.execute("INSERT INTO refreshes(profile,binding,observed) VALUES(?,?,?)",
                     (args.profile, binding, now())).lastrowid
    result = read_profile(db, command, seconds, run, args.profile, prior, hints)
    require(reader_digest() == reader, "History reader changed during the refresh")
    result["reader"] = reader
    db.execute("UPDATE refreshes SET result=? WHERE run=?", (encoded(result), run))
    return result


def profile_differences(stored, profiles):
    configured = {spec.profile for spec in profiles}
    return {"notConfigured": sorted(stored - configured), "missing": sorted(configured - stored)}


def overview(db, configured=None):
    profiles = []
    for row in db.execute("""SELECT observed,result FROM refreshes WHERE run IN
                             (SELECT max(run) FROM refreshes GROUP BY profile) ORDER BY profile"""):
        profile = json.loads(row["result"])
        counts = db.execute("""SELECT e.kind,e.evidence,count(*) AS threads,sum(e.archived) AS archived,
                               sum(json_extract(e.footer,'$.messages')) AS messages
                               FROM heads h JOIN editions e USING(edition)
                               WHERE h.profile=? AND h.present=1 GROUP BY e.kind,e.evidence
                               ORDER BY e.kind,e.evidence""", (profile["profile"],))
        profiles.append({**profile, "observed": row["observed"], "coverage": [dict(c) for c in counts]})
    result = {"version": 1, "profiles": profiles}
    if configured is not None:
        result.update(profile_differences({profile["profile"] for profile in profiles}, configured))
    return result


def candidates(db, args):
    filters = ["h.present=1", "h.changed>?"]
    params = [args.after]
    inventory = getattr(args, "inventory", False)
    if args.side_chats:
        filters.append("e.kind='companion'")
    elif not args.all and not inventory:
        filters.extend(["e.scope IS NOT NULL", "e.kind IN ('user','companion')", "e.evidence='rollout'"])
    if not inventory or args.search:
        filters.append("e.kind IN ('user','companion','agent-created','prompt-log')")
    for key, val in (("e.scope", args.scope), ("h.profile", args.profile)):
        if val is not None:
            filters.append(key + "=?")
            params.append(val)
    if args.archived:
        filters.append("e.archived=1")
    if args.search:
        require(len(args.search) <= 10 and all(0 < len(term.strip()) <= 128 for term in args.search),
                "Use up to ten literal search terms of at most 128 characters")
        def match(column):
            params.extend(args.search)
            return "(" + " OR ".join(f"instr(lower({column}),lower(?))" for _ in args.search) + ")"
        title = match("json_extract(e.header,'$.title')")
        message = match("json_extract(body,'$.text')")
        filters.append(f"""({title} OR EXISTS(
            SELECT 1 FROM events v CROSS JOIN fragments USING(hash)
            WHERE v.edition=e.edition AND json_extract(body,'$.role')='user' AND {message}
        ))""")
    rows = db.execute("""SELECT h.profile,h.thread,e.digest,e.scope,e.kind,e.evidence,e.archived,
                         h.first_seen,h.changed,json_extract(e.header,'$.meta.readThread.added') AS native,
                         json_extract(e.header,'$.parent') AS parent,
                         json_extract(e.header,'$.updated') AS updated,
                         json_extract(e.footer,'$.messages') AS messages
                         FROM heads h JOIN editions e USING(edition)
                         WHERE """ + " AND ".join(filters) +
                      " ORDER BY h.changed DESC,updated DESC,h.profile,h.thread LIMIT ? OFFSET ?",
                      (*params, args.limit + 1, args.offset)).fetchall()
    return {"items": [dict(row) for row in rows[:args.limit]],
            "nextOffset": args.offset + args.limit if len(rows) > args.limit else None}


def fleet(config):
    regular_private(config)
    require(config.stat().st_size <= 32768, "Use a small private profile list")
    data = json.loads(config.read_bytes())
    require(data["version"] == 1 and isinstance(data["profiles"], list) and 1 <= len(data["profiles"]) <= 32,
            "Expected a version 1 fleet profile list")
    names = set()
    profiles = []
    for spec in data["profiles"]:
        name, home = spec["profile"], Path(spec["home"])
        require(LABEL.fullmatch(name) and name not in names and home.is_absolute(), "Invalid or duplicate profile")
        via = Path(spec["via"]) if "via" in spec else None
        if via:
            require(via.is_absolute(), "Use an absolute transport path")
        names.add(name)
        seconds = timeout_seconds(spec.get("timeoutSeconds", DEFAULT_TIMEOUT_SECONDS))
        profiles.append(argparse.Namespace(profile=name, home=home, via=via, full=False, timeout_seconds=seconds))
    return Path(data["store"]), profiles


def review(db, args, profiles):
    require(profiles, "Review requires a private fleet configuration")
    watermark = db.execute("SELECT coalesce(max(run),0) FROM refreshes").fetchone()[0]
    failed, completed = [], []
    for profile in profiles:
        try:
            with db:
                result = refresh(db, profile)
            completed.append({k: result[k] for k in ("profile", "run", "indexed", "added", "updated",
                                                      "unchanged", "absent") if k in result})
        except PROBLEMS:
            failed.append(profile.profile)
    if args.changes:
        args.after = watermark
    stored = {row[0] for row in db.execute("SELECT DISTINCT profile FROM refreshes")}
    return {"previousRun": watermark, "completed": completed, "staleOrMissing": failed,
            **profile_differences(stored, profiles), **candidates(db, args)}


def selection(db, args):
    result = db.execute("""SELECT e.*, h.present=1 AND h.edition=e.edition AS current FROM editions e
                           JOIN heads h USING(profile,thread)
                           WHERE e.profile=? AND e.thread=? AND e.digest=?""",
                        (args.profile, args.thread, args.digest)).fetchone()
    require(result, "Unknown profile, thread or revision")
    return result


def native_messages(document):
    import runpy
    visible = runpy.run_path(str(READER))["visible"]
    seen = set()
    require(document.keys() == {"id", "cwd", "turns"})
    for turn in document["turns"]:
        require(isinstance(turn, dict) and turn.keys() == {"id", "messages"})
        tid = turn["id"]
        require(ID.fullmatch(tid) and tid not in seen and isinstance(turn["messages"], list))
        seen.add(tid)
        for item in turn["messages"]:
            require(isinstance(item, list) and len(item) == 2)
            tag, text = item
            require(tag in {"userMessage", "agentMessage", "final_answer", "commentary"})
            role = "user" if tag == "userMessage" else "assistant"
            phase = tag if tag in {"final_answer", "commentary"} else None
            body = visible(text, role, 0)
            require(body and body.strip(), "Supply only public, non-empty messages")
            yield tid, role, phase, body


def matched_events(db, row, native, inherited):
    index = 0
    previous = None
    for record, in db.execute("""SELECT body FROM events JOIN fragments USING(hash)
                                  WHERE edition=? ORDER BY seq""", (row["edition"],)):
        item = json.loads(record)
        if item["kind"] == "message":
            target = (item.get("turn"), item["role"], item.get("phase"), item["text"])
            while index < len(native) and native[index] != target:
                turn, role, phase, text = native[index]
                inherited_turn = previous is None and inherited and turn != target[0]
                bracketed_reply = turn == previous == target[0] and role == "assistant"
                require(inherited_turn or bracketed_reply,
                        "Capture diverged from the stored conversation")
                yield {"kind": "message", "key": f"read_thread:{index}", "turn": turn,
                       "role": role, "phase": phase, "text": text}
                index += 1
            require(index < len(native), "Capture is missing stored messages")
            index += 1
            previous = target[0]
        yield item
    require(previous and index == len(native), "Capture lacks a final exact anchor")
    yield {**json.loads(row["footer"]), "messages": index}


def corroborate(db, args):
    raw = sys.stdin.buffer.read(MAX_LINE + 1)
    require(len(raw) <= MAX_LINE, "Supply one bounded read_thread capture")
    document = json.loads(raw)
    db.execute("BEGIN IMMEDIATE")
    row = selection(db, args)
    header = json.loads(row["header"])
    require(row["kind"] in {"user", "companion"} and row["evidence"] in {"rollout", "partial", "projected"}
            and isinstance(document, dict) and document["id"] == args.thread and header["cwd"] == document["cwd"]
            and "readThread" not in header["meta"], "Expected an original indexed human conversation")
    existing = db.execute("""SELECT e.digest FROM native n JOIN editions e ON e.edition=n.augmented
                             JOIN heads h ON h.edition=e.edition WHERE n.original=? AND h.present""",
                          (row["edition"],)).fetchone()
    require(row["current"] or existing, "Refresh and select the current original revision")
    native = list(native_messages(document))
    inherited = header["meta"].get("lineage") and "inherited-prefix" in header["meta"].get("gaps", [])
    records = matched_events(db, row, native, inherited)
    added = len(native) - json.loads(row["footer"])["messages"]
    if added == 0:
        for _ in records:
            pass
        return {"revision": args.digest, "added": 0}
    require(added > 0)
    header["meta"]["readThread"] = {"original": args.digest, "capture": sha(encoded(document).encode()),
                                    "added": added}
    augmented = edition(db, records.__next__, row["created_in"], args.profile, header)
    revision = db.execute("SELECT digest FROM editions WHERE edition=?", (augmented,)).fetchone()[0]
    if existing:
        require(revision == existing[0], "Conflicting native capture")
        return {"revision": revision, "added": 0}
    db.execute("INSERT INTO native VALUES(?,?)", (row["edition"], augmented))
    db.execute("UPDATE heads SET edition=? WHERE edition=?", (augmented, row["edition"]))
    return {"revision": revision, "added": added}


def show(db, args):
    row = selection(db, args)
    entries = []
    size = 0
    for seq, body in db.execute("""SELECT seq,body FROM events JOIN fragments USING(hash)
                                   WHERE edition=? AND seq>? ORDER BY seq LIMIT ?""",
                                (row["edition"], args.offset, args.limit + 1)):
        if len(entries) == args.limit or (size and size + len(body) > 65536):
            break
        size += len(body)
        entries.append({"seq": seq, **json.loads(body)})
    else:
        seq = None
    return {"current": bool(row["current"]), "header": json.loads(row["header"]),
            "items": entries, "nextOffset": entries[-1]["seq"] if seq is not None else None,
            "footer": json.loads(row["footer"])}


def family(db, args):
    rows, edges, aliases = [], {}, {}
    for row in db.execute("""
        SELECT e.profile,e.thread,e.digest,e.kind,e.scope,e.evidence,e.edition,
               json_extract(e.header,'$.parent') AS parent,
               json_extract(e.header,'$.meta.nativeThreadId') AS native,
               json_extract(e.header,'$.meta.codexThreads') AS providers,
               json_extract(e.footer,'$.messages') AS messages
          FROM heads h JOIN editions e USING(edition)
         WHERE h.present=1 AND (e.kind IN ('user','companion') OR
               (e.kind='agent-created' AND json_extract(e.header,'$.source')='t3'
                AND json_extract(e.header,'$.meta.relationship') IS NULL))
         ORDER BY e.kind,e.profile,e.thread
    """):
        item = dict(row)
        thread = item["thread"]
        if item["native"]:
            aliases[item["native"]] = thread
        item["providers"] = json.loads(item["providers"] or "[]")
        for other in [item["parent"], *item["providers"]]:
            if other:
                edges.setdefault(thread, set()).add(other)
                edges.setdefault(other, set()).add(thread)
        rows.append(item)
    pending, found = [aliases.get(args.thread, args.thread)], set()
    while pending:
        current = pending.pop()
        if current not in found:
            found.add(current)
            pending.extend(edges.get(current, ()))
    items = [item for item in rows if item["thread"] in found]
    require(items, "No current conversation found")
    canonical = {}
    def identity(key):
        while key in canonical:
            key = canonical[key]
        return key
    for item in items:
        for ref in item["providers"]:
            left, right = sorted((identity(item["thread"]), identity(ref)))
            if left != right:
                canonical[right] = left
    sides = set()
    for item in items:
        item["conversation"] = identity(item["thread"])
        if item["kind"] == "companion":
            sides.add(item["conversation"])
        item["coverage"] = dict(db.execute("""
            SELECT count(*) AS turns,count(json_extract(body,'$.meta.model')) AS models,
                   count(json_extract(body,'$.meta.effort')) AS efforts,
                   count(json_extract(body,'$.meta.tokens.total_tokens')) AS totals
              FROM events JOIN fragments USING(hash)
             WHERE edition=? AND json_extract(body,'$.kind')='turn'
        """, (item.pop("edition"),)).fetchone())
    return {"sideChats": len(sides), "items": items}


def links(db):
    parents = {}
    def root(node):
        while node in parents:
            node = parents[node]
        return node
    for child, parent, base, providers in db.execute("""
        SELECT thread,json_extract(header,'$.parent'),json_extract(header,'$.meta.lineage.baseThreadId'),
               json_extract(header,'$.meta.codexThreads')
        FROM editions WHERE kind NOT IN ('delegated','exec','background')"""):
        for other in (parent, base, *json.loads(providers or "[]")):
            if other and root(child) != root(other):
                parents[root(child)] = root(other)
    pins = [dict(r) for r in db.execute("""
        SELECT c.name,c.purpose,e.profile,e.thread,e.digest,c.first,c.last,c.note,
               (h.present AND e.edition=h.edition) AS current
        FROM cases c JOIN editions e USING(edition) JOIN heads h USING(profile,thread)
        ORDER BY c.name,e.edition,c.first,c.last""")]
    groups = {}
    for item in pins:
        for group in (("case", item["name"]), ("thread", root(item["thread"]))):
            groups.setdefault(group, set()).add(item["purpose"])
    for item in pins:
        item["conflict"] = (len(groups[("case", item["name"])]) > 1 or
                            len(groups[("thread", root(item["thread"]))]) > 1)
    return pins


def bindings(db, name):
    pins = [item for item in links(db) if item["name"] == name]
    require(not any(item["conflict"] for item in pins), "Separate the linked evaluation and development sources")
    return [item for item in pins if item["current"]]


def pin(db, args):
    note = sys.stdin.read(2049).strip()
    require(0 < len(note) <= 2048, "Explain the behavior and desired evaluation on stdin")
    db.execute("BEGIN IMMEDIATE")
    row = selection(db, args)
    require(row["current"] and row["evidence"] == "rollout" and row["kind"] in {"user", "companion"}
            and row["scope"], "Choose a current human learning conversation with rollout evidence")
    require(LABEL.fullmatch(args.name) and 0 < args.first <= args.last, "Specify a case and inclusive sequence range")
    first, last, end = db.execute("""
        SELECT min(CASE WHEN json_extract(body,'$.role')='user' THEN seq END),
               max(CASE WHEN json_extract(body,'$.role')='assistant' AND json_extract(body,'$.phase') IS NOT 'commentary' AND length(trim(json_extract(body,'$.text'))) > 0 THEN seq END), max(seq)
        FROM events JOIN fragments USING(hash) WHERE edition=? AND seq BETWEEN ? AND ?
        """, (row["edition"], args.first, args.last)).fetchone()
    require(first and last and first < last and end == args.last,
            "Include the request followed by a substantive answer within the stored sequence")
    prior = db.execute("""SELECT purpose,note FROM cases WHERE name=? AND edition=? AND first=? AND last=?""",
                       (args.name, row["edition"], args.first, args.last)).fetchone()
    if prior:
        require(tuple(prior) == (args.purpose, note), "Existing pin differs")
    else:
        db.execute("INSERT INTO cases VALUES(?,?,?,?,?,?)",
                   (args.name, row["edition"], args.first, args.last, args.purpose, note))
    bindings(db, args.name)
    return {"outcome": "matched" if prior else "pinned", "case": args.name, "revision": args.digest}


def grade(db, args):
    require(LABEL.fullmatch(args.release) and SHA.fullmatch(args.fixture), "Specify the release label and fixture digest")
    result = subprocess.run(["node", str(ROOT / "scripts/native-evaluation.mjs"), "grade",
                             str(args.trial), args.fixture], capture_output=True, timeout=120)
    require(result.returncode in (0, 2) and result.stdout, "Native evaluation rejected this trial")
    report = json.loads(result.stdout)
    require(report["outcome"] in {"passed", "failed", "partial"} and report["fixtureSha256"] == args.fixture,
            "Wait for an independent judgment")
    db.execute("BEGIN IMMEDIATE")
    sources = bindings(db, report["case"])
    require(sources, "Link a current conversation to this case first")
    summary = {k: report[k] for k in ("fixtureSha256", "captureSha256", "outcome", "elapsedMsByTurn")}
    summary["firstSubstantiveMsByTurn"] = report.get("firstSubstantiveMsByTurn", [])
    summary["provenance"] = "sources linked at grading, operator-reported capture timing"
    summary["sources"] = sources
    summary["criteria"] = {k: v["verdict"] for k, v in report["judgment"]["criteria"].items()}
    summary["reportSha256"] = sha(result.stdout)
    identity = (report["trial"], report["case"], args.release, encoded(summary))
    db.execute("INSERT OR IGNORE INTO trials(trial,name,release,result,captured) VALUES(?,?,?,?,?)", (*identity, now()))
    saved = db.execute("SELECT trial,name,release,result FROM trials WHERE trial=?", (report["trial"],)).fetchone()
    require(tuple(saved) == identity, "This trial was previously recorded with different evidence")
    return {"trial": report["trial"], "outcome": report["outcome"]}


def progress(db, args):
    pins = links(db)
    trials = []
    for row in db.execute("SELECT * FROM trials WHERE ? IS NULL OR name=? ORDER BY name,captured,trial",
                          (args.name, args.name)):
        report = json.loads(row["result"])
        current = [item for item in pins if item["name"] == row["name"]]
        state = ("conflict" if any(item["conflict"] for item in current)
                 else "grade-time-links-match" if report["sources"] == [item for item in current if item["current"]]
                 else "historical")
        trials.append({"trial": row["trial"], "case": row["name"], "declaredRelease": row["release"],
                       "gradedAt": row["captured"], "result": report, "evidence": state})
    return {"links": [item for item in pins if args.name is None or item["name"] == args.name], "trials": trials}


def verify(db):
    require(db.execute("PRAGMA quick_check").fetchall()[0][0] == "ok"
            and not db.execute("PRAGMA foreign_key_check").fetchone(), "Store integrity check failed")
    require(not db.execute("""SELECT 1 FROM heads h JOIN editions e USING(edition)
                              WHERE h.profile<>e.profile OR h.thread<>e.thread
                              OR h.fingerprint<>json_extract(e.header,'$.fingerprint') LIMIT 1""").fetchone(),
            "Head identity mismatch")
    require(not db.execute("""SELECT 1 FROM native n JOIN editions a ON n.original=a.edition
                              JOIN editions b ON n.augmented=b.edition WHERE a.profile<>b.profile
                              OR a.thread<>b.thread OR a.digest IS NOT json_extract(b.header,'$.meta.readThread.original')
                              LIMIT 1""").fetchone(), "Native evidence mismatch")
    counts = Counter()
    for edition_id, header, footer, revision in db.execute("SELECT edition,header,footer,digest FROM editions"):
        digest = hashlib.sha256(header.encode())
        messages = seq = 0
        for ordinal, key, body in db.execute("""SELECT seq,hash,body FROM events JOIN fragments USING(hash)
                                              WHERE edition=? ORDER BY seq""", (edition_id,)):
            seq += 1
            require(ordinal == seq and hashlib.sha256(body.encode()).digest() == key, "Event integrity check failed")
            digest.update(key)
            messages += json.loads(body)["kind"] == "message"
        digest.update(footer.encode())
        require(digest.hexdigest() == revision and messages == json.loads(footer)["messages"], "Edition mismatch")
        counts.update(editions=1, events=seq, messages=messages)
    return dict(counts)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--store", type=Path, help="Owner-only local database directory")
    source.add_argument("--fleet", type=Path, help="Private profile list (default ~/.config/academic-os/history.json)")
    actions = parser.add_subparsers(dest="action", required=True)
    for name in ("init", "status", "verify"):
        actions.add_parser(name)
    update = actions.add_parser("refresh")
    update.add_argument("profile")
    update.add_argument("home", type=Path)
    update.add_argument("--via", type=Path)
    update.add_argument("--full", action="store_true")
    update.add_argument("--timeout-seconds", type=int, default=DEFAULT_TIMEOUT_SECONDS,
                        help=f"Reader deadline in seconds (default {DEFAULT_TIMEOUT_SECONDS})")
    filters = argparse.ArgumentParser(add_help=False)
    actions.add_parser("family").add_argument("thread")
    filters.add_argument("--side-chats", action="store_true")
    filters.add_argument("--profile")
    filters.add_argument("--scope")
    filters.add_argument("--after", type=int, default=0, help="Last successful refresh number already reviewed")
    filters.add_argument("--archived", action="store_true")
    filters.add_argument("--all", action="store_true", help="Include unscoped and incomplete conversations and input histories")
    filters.add_argument("--search", action="append", help="Search titles and human inputs for any of these terms")
    listing = actions.add_parser("list", parents=[filters], help="Read the last committed snapshot, no host calls")
    listing.add_argument("--inventory", action="store_true", help="Include index-only activity and excluded workers")
    reviewing = actions.add_parser("review", parents=[filters], help="Refresh configured profiles before discovery")
    reviewing.add_argument("--changes", action="store_true", help="Only new or changed conversations in this refresh")
    read = actions.add_parser("show")
    link = actions.add_parser("pin")
    attach = actions.add_parser("corroborate", help="Match a filtered native read_thread capture on stdin")
    for command in (read, link, attach):
        command.add_argument("profile")
        command.add_argument("thread")
        command.add_argument("digest")
    for command in (listing, reviewing, read):
        command.add_argument("--offset", type=int, default=0)
        command.add_argument("--limit", type=int, default=20)
    link.add_argument("name")
    link.add_argument("first", type=int)
    link.add_argument("last", type=int)
    link.add_argument("--purpose", choices=["development", "evaluation"], required=True)
    grading = actions.add_parser("grade")
    grading.add_argument("release")
    grading.add_argument("trial", type=Path)
    grading.add_argument("fixture")
    actions.add_parser("progress").add_argument("--name")
    args = parser.parse_args()
    require(1 <= getattr(args, "limit", 1) <= 100 and getattr(args, "offset", 0) >= 0,
            "Use a non-negative offset and a page of 1 to 100 items")
    require(not (getattr(args, "changes", False) and args.after), "Choose either --after or --changes")
    folder, profiles = ((args.store, None) if args.store else
                        fleet(args.fleet or Path.home() / ".config/academic-os/history.json"))
    with database(folder, args.action) as db:
        action = args.action
        if action in {"init", "status"}:
            result = overview(db, profiles if action == "status" else None)
        elif action == "review":
            result = review(db, args, profiles)
        elif action == "verify":
            result = verify(db)
        else:
            result = {"refresh": refresh, "list": candidates, "show": show, "family": family, "pin": pin,
                      "corroborate": corroborate, "grade": grade, "progress": progress}[action](db, args)
    print(encoded(result))
    if result.get("staleOrMissing"):
        sys.exit(2)


if __name__ == "__main__":
    try:
        main()
    except PROBLEMS as error:
        reason = str(error) if type(error) is ValueError else type(error).__name__
        print(f"Evaluation history unavailable ({reason}). Check the selected source and last committed refresh.", file=sys.stderr)
        sys.exit(2)
