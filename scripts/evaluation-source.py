#!/usr/bin/env python3
"""Read a local Codex profile into the private evaluation history protocol."""

import collections
import contextlib
import datetime
import hashlib
import json
import os
import re
import sqlite3
import stat
import subprocess
import sys
from pathlib import Path


VERSION = 1
EXTRACTOR_REVISION = 3
MAX_LINE = 16 * 1024 * 1024
MAX_MESSAGE = 4 * 1024 * 1024
PROTOCOL_MESSAGE_BUDGET = MAX_LINE - 8192
MAX_HEADER = 256 * 1024
MAX_ENTRIES = 150_000
MAX_VARIANTS = 128
UUID_PATTERN = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
UUID = re.compile(UUID_PATTERN)
FINGERPRINT = re.compile(r"[0-9a-f]{64}")
ROLLOUT = re.compile(
    rf"rollout-\d{{4}}-\d{{2}}-\d{{2}}T\d{{2}}-\d{{2}}-\d{{2}}-"
    rf"({UUID_PATTERN})(?:_({UUID_PATTERN}))?\.jsonl(?:\.zst)?"
)
SAFE_LABEL = re.compile(r"[A-Za-z0-9_.:-]{1,96}")
MEMORY_CITATION = "<oai-mem-citation>"
READ_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
INJECTED_PREFIXES = (
    "[T3 Code: the agent in T3 thread ",
    "Side conversation boundary.\n\nEverything before",
    "# AGENTS.md instructions for", "<environment_context>", "<permissions instructions>",
    "<skills_instructions>", "<system_instruction>", "<subagent_notification>",
    "<turn_aborted>", "<codex_delegation>", "<developer_instructions>",
    "<skill>", "<recommended_plugins>", "<external_codex_apps_open_page>", "<codex_internal_context", "<heartbeat>",
)
SECRET = re.compile(
    r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|"
    r"\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|"
    r"github_pat_[A-Za-z0-9_]{20,}|AIza[A-Za-z0-9_-]{35}|AKIA[A-Z0-9]{16}|"
    r"xox[baprs]-[A-Za-z0-9-]{12,})\b|"
    r"(?i:\bauthorization\s*:\s*bearer\s+[A-Za-z0-9._~+/=-]{12,}|"
    r"\b(?:api[_ -]?key|access[_ -]?token|client[_ -]?secret|password)\s*=\s*['\"]?[^\s'\";,]{8,})"
)


class Unavailable(Exception):
    pass


class Changed(Exception):
    pass


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")


def emit(value):
    row = encode(value)
    if len(row) >= MAX_LINE:
        raise Unavailable()
    sys.stdout.buffer.write(row + b"\n")


def signature(info):
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def owned(path, directory=False):
    info = path.lstat()
    expected = stat.S_ISDIR if directory else stat.S_ISREG
    if (
        not expected(info.st_mode) or (not directory and info.st_nlink != 1)
        or info.st_uid != os.getuid() or info.st_mode & 0o022 or path.resolve() != path
    ):
        raise Unavailable()
    return info


def optional_status(path):
    try:
        return signature(owned(path))
    except FileNotFoundError:
        return None


@contextlib.contextmanager
def database(path):
    wal = Path(str(path) + "-wal")
    shm = Path(str(path) + "-shm")
    journal = Path(str(path) + "-journal")
    info = signature(owned(path))
    wal_info = optional_status(wal)
    shm_info = optional_status(shm)
    if optional_status(journal) is not None or (wal_info and wal_info[2] and not shm_info):
        raise Unavailable()
    use_wal = wal_info is not None and shm_info is not None
    with os.fdopen(os.open(path, READ_FLAGS), "rb") as handle:
        prefix = handle.read(20)
        if (
            len(prefix) != 20 or prefix[:16] != b"SQLite format 3\0"
            or prefix[18] not in (1, 2) or prefix[19] != prefix[18]
            or signature(os.fstat(handle.fileno())) != info
        ):
            raise Unavailable()
    immutable = prefix[18] == 2 and not use_wal
    uri = path.as_uri() + "?mode=ro" + ("&immutable=1" if immutable else "")
    with contextlib.closing(sqlite3.connect(uri, uri=True, timeout=3)) as connection:
        connection.row_factory = sqlite3.Row
        for pragma in ("query_only=ON", "trusted_schema=OFF", "temp_store=MEMORY", "cache_size=-4096", "mmap_size=0"):
            connection.execute("PRAGMA " + pragma)
        if connection.execute("PRAGMA temp_store").fetchone()[0] != 2:
            raise Unavailable()
        connection.execute("BEGIN")
        # Pin the snapshot before the caller opens a second database or reads files.
        connection.execute("SELECT count(*) FROM sqlite_master").fetchone()
        yield connection
        current = signature(owned(path))
        current_wal = optional_status(wal)
        current_shm = optional_status(shm)
        if optional_status(journal) is not None or current[:2] != info[:2]:
            raise Changed()
        if use_wal:
            if not current_wal or not current_shm or current_wal[:2] != wal_info[:2] or current_shm[:2] != shm_info[:2]:
                raise Changed()
        elif current != info or current_wal != wal_info or current_shm != shm_info:
            raise Changed()


def table_columns(database_handle, name):
    row = database_handle.execute(
        "SELECT sql FROM sqlite_master WHERE name = ? AND type = 'table'", (name,)
    ).fetchone()
    if row is None or not re.match(r"CREATE TABLE\b", row["sql"] or "", re.I):
        raise Unavailable()
    return {row["name"] for row in database_handle.execute(f"PRAGMA table_info({name})")}


def get_uuid(value):
    return value if isinstance(value, str) and UUID.fullmatch(value) else None


def label(value):
    return value if isinstance(value, str) and SAFE_LABEL.fullmatch(value) else None


def field_text(value, maximum=16_384):
    if isinstance(value, str) and len(value) <= maximum and "\0" not in value and not SECRET.search(value):
        return value if valid_unicode(value) else None
    return None


def valid_unicode(text):
    try:
        text.encode("utf-8")
    except UnicodeError:
        return False
    return True


def milliseconds(value):
    if type(value) is int and 0 <= value <= 253_402_300_799_999:
        return value
    if not isinstance(value, str) or len(value) > 64:
        return None
    try:
        moment = datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if moment.tzinfo is not None:
            delta = moment - datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc)
            return milliseconds(delta.days * 86_400_000 + delta.seconds * 1_000 + delta.microseconds // 1_000)
    except (ValueError, OverflowError):
        pass
    return None


def indexed_time(row, name):
    result = milliseconds(row.get(name + "_ms"))
    if result is None and type(row.get(name)) is int:
        return milliseconds(row[name] * 1000)
    return result


def source_type(value, agent_path):
    if isinstance(value, str) and value.startswith(("{", '"')):
        try:
            value = json.loads(value)
        except ValueError:
            value = None
    if (
        agent_path not in (None, "", "/root") or value == "subagent"
        or (isinstance(value, dict) and "subagent" in value)
    ):
        return "delegated"
    return value if value in ("cli", "vscode", "exec") else "other"


def activity(source, origin, parent):
    if source == "delegated":
        return source
    if origin in ("guardian_review", "security_scan", "automation", "background", "subagent", "tooling"):
        return "background"
    if source == "exec":
        return source
    if origin == "agent_created_thread":
        return "agent-created"
    if parent and origin in (None, "user"):
        return "companion"
    if origin in ("user", "realtime_voice", "voice_chat") or (origin is None and source in ("cli", "vscode")):
        return "interactive"
    return "unknown"


def body_allowed(source, origin, classified):
    if classified in ("interactive", "companion"):
        return True
    if classified == "exec":
        return origin == "user"
    return classified == "agent-created" and source in ("cli", "vscode")


def index_rows(connection):
    columns = table_columns(connection, "threads")
    required = {"id", "rollout_path", "cwd"}
    if not required.issubset(columns):
        raise Unavailable()
    optional = {
        "title", "archived", "source", "agent_path", "thread_source",
        "model", "reasoning_effort", "model_provider", "tokens_used",
        "attached_thread_parent_id", "created_at", "created_at_ms", "updated_at", "updated_at_ms",
    }
    selections = sorted(required | (optional & columns))
    bounded = {"id": 64, "title": 65_536, "cwd": 65_536, "rollout_path": 65_536,
               "source": 16_384, "thread_source": 1_024, "agent_path": 1_024,
               "model": 128, "reasoning_effort": 128, "model_provider": 128, "tokens_used": 32,
               "attached_thread_parent_id": 1_024}
    limits = [
        f"CASE WHEN {name} IS NULL OR length(CAST({name} AS BLOB)) <= {bounded[name]} THEN {name} ELSE 'invalid' END AS {name}"
        if name in bounded else name for name in selections
    ]
    return connection.execute(f"SELECT {', '.join(limits)} FROM threads ORDER BY id COLLATE BINARY")


def inventory(home):
    stats = collections.Counter()
    by_id = collections.defaultdict(dict)
    for folder in ("sessions", "archived_sessions"):
        top = home / folder
        try:
            owned(top, directory=True)
        except FileNotFoundError:
            continue
        for root, dirs, names in os.walk(top, followlinks=False, onerror=_raise):
            dirs[:] = [name for name in dirs if safe_directory(Path(root) / name, stats)]
            for name in names:
                if not name.endswith((".jsonl", ".jsonl.zst")):
                    continue
                path = Path(root) / name
                relative = path.relative_to(home)
                match = ROLLOUT.fullmatch(name)
                if match is None or not canonical_layout(relative):
                    stats["unsupportedFiles"] += 1
                    continue
                try:
                    info = owned(path)
                except (Unavailable, FileNotFoundError):
                    stats["unsafeFiles"] += 1
                    continue
                tid = match[1]
                by_id[tid][str(path)] = signature(info)
                if len(by_id[tid]) > MAX_VARIANTS:
                    raise Unavailable()
                stats["rolloutFiles"] += 1
                if match[2]:
                    stats["generationFiles"] += 1
                if stats["rolloutFiles"] > MAX_ENTRIES:
                    raise Unavailable()
    return by_id, stats


def _raise(error):
    raise error


def safe_directory(path, stats):
    try:
        owned(path, directory=True)
    except (Unavailable, FileNotFoundError):
        stats["unsafeDirectories"] += 1
        return False
    return True


def canonical_layout(path):
    if path.parts[0] == "archived_sessions":
        return len(path.parts) == 2
    return len(path.parts) == 5 and all(
        re.fullmatch(pattern, value)
        for pattern, value in zip((r"\d{4}", r"\d{2}", r"\d{2}"), path.parts[1:4])
    )


def decoder():
    for candidate in ("/opt/homebrew/bin/zstd", "/usr/local/bin/zstd", "/usr/bin/zstd"):
        try:
            path = Path(candidate).resolve(strict=True)
            info = path.stat()
        except OSError:
            continue
        allowed = path == Path(candidate) or re.fullmatch(
            r"(?:/opt/homebrew|/usr/local)/Cellar/zstd/[^/]+/bin/zstd", str(path)
        )
        if (
            allowed and stat.S_ISREG(info.st_mode) and info.st_uid in (0, os.getuid())
            and not info.st_mode & 0o022 and os.access(path, os.X_OK)
        ):
            return str(path)
    raise Unavailable()


class BoundedFile:
    def __init__(self, handle, size):
        self.handle = handle
        self.remaining = size

    def read(self, size):
        data = self.handle.read(min(size, self.remaining))
        self.remaining -= len(data)
        return data

    def readline(self, size):
        data = self.handle.readline(min(size, self.remaining))
        self.remaining -= len(data)
        return data


def at_snapshot(observed, expected, appendable):
    return observed == expected or (appendable and observed[:2] == expected[:2] and observed[2] > expected[2])


@contextlib.contextmanager
def rollout_stream(path, expected, zstd):
    compressed = path.suffix == ".zst"
    appendable = not compressed and path.parts[-5:-4] == ("sessions",)
    if not at_snapshot(signature(owned(path)), expected, appendable):
        raise Changed()
    with os.fdopen(os.open(path, READ_FLAGS), "rb") as handle:
        if not at_snapshot(signature(os.fstat(handle.fileno())), expected, appendable):
            raise Changed()
        if compressed:
            with subprocess.Popen(
                [zstd, "-dq", "-c", "-M64MB"], stdin=handle,
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            ) as process:
                try:
                    yield process.stdout
                finally:
                    process.stdout.close()
                    try:
                        exit_code = process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()
                        raise Unavailable() from None
                if exit_code:
                    raise Unavailable()
        else:
            stream = BoundedFile(handle, expected[2])
            yield stream
            if stream.remaining:
                raise Changed()
        if not all(at_snapshot(observed, expected, appendable) for observed in (
            signature(os.fstat(handle.fileno())), signature(owned(path))
        )):
            raise Changed()


def choose_rollout(raw_path, variants):
    if not variants:
        return None, "missing"
    if isinstance(raw_path, str):
        if raw_path in variants:
            return raw_path, "exact"
        if not raw_path.endswith(".zst") and raw_path + ".zst" in variants:
            return raw_path + ".zst", "compressed"
        stem = Path(raw_path).name.removesuffix(".zst")
        alternate = sorted(path for path in variants if Path(path).name.removesuffix(".zst") == stem)
        if len(alternate) == 1:
            return alternate[0], "relocated"
    return None, "alternate"


def equivalent_rollout(variants, zstd):
    expected_hash = None
    for candidate, expected in sorted(variants.items()):
        with rollout_stream(Path(candidate), expected, zstd) as stream:
            digest = hashlib.sha256()
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(block)
            observed = digest.digest()
        if expected_hash is not None and expected_hash != observed:
            return None
        expected_hash = observed
    return sorted(variants, key=lambda name: (name.endswith(".zst"), name))[0]


def line_record(raw):
    value = json.loads(raw.decode("utf-8"))
    if not isinstance(value, dict) or not isinstance(value.get("payload"), dict):
        raise ValueError()
    return value


def lineage_from(header):
    base = header.get("history_base")
    if base is None:
        return None
    if not isinstance(base, dict):
        return {}
    tid = get_uuid(base.get("thread_id"))
    end = base.get("end_ordinal_exclusive")
    if tid is None or type(end) is not int or not (0 <= end < 2**53):
        return {}
    lineage = {"baseThreadId": tid, "endOrdinalExclusive": end}
    offset = base.get("end_byte_offset")
    if type(offset) is int and 0 < offset < 2**53:
        lineage["endByteOffset"] = offset
    generation = get_uuid(base.get("rollout_id"))
    if generation:
        lineage["baseRolloutId"] = generation
    return lineage


def visible(text, role, parts):
    if role == "assistant" and isinstance(text, str):
        text = text.partition(MEMORY_CITATION)[0]
    if text is None and parts:
        text = ""
    if not isinstance(text, str) or (not text and not parts) or len(text) > MAX_MESSAGE or not valid_unicode(text):
        return None
    if len(text.encode("utf-8")) > MAX_MESSAGE or SECRET.search(text):
        return None
    if len(text) >= PROTOCOL_MESSAGE_BUDGET // 6 and len(encode(text)) > PROTOCOL_MESSAGE_BUDGET:
        return None
    if role == "user" and text.lstrip().startswith(INJECTED_PREFIXES):
        return None
    return text


def text_parts(parts, allowed):
    if not isinstance(parts, list):
        return None, 0, True, None
    texts = []
    mirror = []
    attachments = 0
    omitted = False
    skip = 0
    for index, part in enumerate(parts):
        if index < skip:
            continue
        if not isinstance(part, dict):
            omitted = True
            continue
        kind, text = part.get("type"), part.get("text")
        if kind in allowed and isinstance(text, str):
            if (kind == "input_text" and text.startswith("<image name=") and index + 2 < len(parts)
                    and isinstance(parts[index + 1], dict) and parts[index + 1].get("type") == "input_image"
                    and isinstance(parts[index + 2], dict) and parts[index + 2].get("text") == "</image>"):
                texts.append("[localImage]")
                attachments += 1
                skip = index + 3
            else:
                texts.append(text)
                mirror.append(text)
        elif kind in ("input_image", "localImage", "image"):
            attachments += 1
            texts.append("[localImage]" if kind == "localImage" else "[image]")
        else:
            omitted = True
    text = "\n".join(texts) if texts else None
    return text, attachments, omitted, "\n".join(mirror) if attachments else text


def phase(value):
    return value if value in ("final_answer", "commentary") else None


def counter_values(value):
    if not isinstance(value, dict):
        return {}
    names = ("input_tokens", "cached_input_tokens", "output_tokens", "reasoning_output_tokens", "total_tokens")
    return {name: value[name] for name in names if type(value.get(name)) is int and 0 <= value[name] < 2**53}


class Rollout:
    def __init__(self, tid, cwd):
        self.tid = tid
        self.cwd = cwd
        self.source_cwd = None
        self.activity = None
        self.lineage = None
        self.paginated = False
        self.gaps = collections.Counter()
        self.counts = collections.Counter()
        self.coverage = collections.defaultdict(list)
        self.digest = hashlib.sha256()
        self.message_candidates = 0
        self.tools = collections.Counter()
        self.tokens = {}
        self.turn = None
        self.context = (None, {})
        self.status = None

    def consume(self, stream, selected_messages=None):
        raw_header = stream.readline(MAX_HEADER + 1)
        self.digest.update(raw_header)
        if len(raw_header) > MAX_HEADER or not raw_header.endswith(b"\n"):
            raise Unavailable()
        header = line_record(raw_header)
        payload = header["payload"]
        if (
            header.get("type") != "session_meta" or payload.get("id") != self.tid
            or source_type(payload.get("source"), payload.get("agent_path")) == "delegated"
            or activity("other", payload.get("thread_source"), None) == "background"
        ):
            raise Unavailable()
        self.activity = activity(source_type(payload.get("source"), payload.get("agent_path")),
                                 payload.get("thread_source"), None)
        self.source_cwd = field_text(payload.get("cwd"))
        if not self.source_cwd or self.cwd != self.source_cwd:
            self.gaps["workspace-changed"] += 1
        self.paginated = payload.get("history_mode") == "paginated"
        self.lineage = lineage_from(payload)
        if self.lineage == {}:
            self.gaps["unverified-lineage"] += 1
        elif self.lineage:
            self.gaps["inherited-prefix"] += 1
        active_key = None
        ordinal = 0
        while True:
            raw = stream.readline(MAX_LINE + 1)
            if not raw:
                break
            self.digest.update(raw)
            ordinal += 1
            if len(raw) > MAX_LINE:
                self.gaps["oversize-rollout-row"] += 1
                while raw and not raw.endswith(b"\n"):
                    raw = stream.readline(MAX_LINE + 1)
                    self.digest.update(raw)
                continue
            if not raw.endswith(b"\n"):
                self.gaps["incomplete-rollout-tail"] += 1
                break
            try:
                row = line_record(raw)
            except (ValueError, RecursionError):
                self.gaps["invalid-rollout-row"] += 1
                continue
            payload = row["payload"]
            timestamp = milliseconds(row.get("timestamp"))
            kind = payload.get("type")
            if row.get("type") == "turn_context":
                settings = {"model": label(payload.get("model")),
                            "effort": label(payload.get("effort") or payload.get("reasoning_effort"))}
                context_id = get_uuid(payload.get("turn_id"))
                self.context = (context_id, settings)
                if self.turn and (context_id is None or context_id == self.turn["turn"]):
                    self.turn["meta"].update(settings)
                    self.context = (None, {})
                continue
            if row.get("type") == "event_msg":
                if kind in ("task_started", "turn_started"):
                    active_key = get_uuid(payload.get("turn_id")) or f"turn:{ordinal}"
                    if self.turn and self.turn["turn"] == active_key:
                        continue
                    if self.turn:
                        yield self.finish_turn(None, None, "incomplete")
                    self.turn = {"kind": "turn", "turn": active_key, "started": timestamp,
                                 "ended": None, "meta": dict(self.context[1]) if self.context[0] in (None, active_key) else {}}
                    self.context = (None, {})
                    self.status = "running"
                    continue
                if kind in ("task_complete", "turn_completed", "turn_aborted", "task_failed"):
                    turn_id = get_uuid(payload.get("turn_id"))
                    if self.turn and turn_id is not None and self.turn["turn"] != turn_id:
                        self.gaps["turn-identity-mismatch"] += 1
                        continue
                    self.status = {"turn_aborted": "aborted", "task_failed": "failed"}.get(kind, "completed")
                    if self.turn:
                        yield self.finish_turn(timestamp, payload, self.status)
                    active_key = None
                    continue
                if kind == "token_count":
                    info = payload.get("info")
                    if isinstance(info, dict):
                        totals = counter_values(info.get("total_token_usage"))
                        if totals and totals != self.tokens:
                            self.tokens = totals
                            if self.turn:
                                last = counter_values(info.get("last_token_usage"))
                                token_counts = self.turn["meta"].setdefault("tokens", {})
                                for name, amount in last.items():
                                    token_counts[name] = token_counts.get(name, 0) + amount
                    continue
                if kind not in ("user_message", "agent_message"):
                    continue
                role = "user" if kind == "user_message" else "assistant"
                representation = "event"
                text, parts = payload.get("message"), 0
                if role == "user":
                    parts = sum(len(value) for name in ("images", "local_images")
                                if isinstance((value := payload.get(name)), list))
                omitted = not isinstance(text, str) and (text is not None or not parts)
                mirror = text
            elif row.get("type") == "response_item":
                if kind in ("function_call", "custom_tool_call", "web_search_call", "local_shell_call"):
                    name = label(payload.get("name")) or kind
                    if len(self.tools) < 256 or name in self.tools:
                        self.tools[name] += 1
                    if self.turn:
                        tools = self.turn["meta"].setdefault("tools", {})
                        if len(tools) < 256 or name in tools:
                            tools[name] = tools.get(name, 0) + 1
                    continue
                role = payload.get("role")
                if kind != "message" or role not in ("user", "assistant"):
                    continue
                representation = "response"
                text, parts, omitted, mirror = text_parts(payload.get("content"), ("input_text", "output_text", "text"))
            else:
                continue
            if role == "assistant" and (payload.get("phase") not in (None, "commentary", "final_answer")
                                        or payload.get("delivery") is not None):
                self.counts["nonConversation"] += 1
                continue
            approved = visible(text, role, parts)
            if approved is None and isinstance(text, str):
                if role == "user" and text.lstrip().startswith(INJECTED_PREFIXES):
                    self.counts["injected"] += 1
                    continue
                if role == "assistant" and not omitted:
                    body, separator, _ = text.partition(MEMORY_CITATION)
                    if separator and not body.strip():
                        self.counts["nonConversation"] += 1
                        continue
            if omitted or (approved is None and text):
                self.counts["omittedMessages"] += 1
                self.gaps["omitted-messages"] += 1
            if approved is None:
                continue
            if role == "assistant" or not parts:
                mirror = approved
            elif representation == "event":
                mirror = "\n".join(line for line in approved.split("\n")
                                   if line.strip() not in ("[image]", "[localImage]"))
            text = approved
            self.counts[f"{representation}:{role}"] += 1
            turn = get_uuid(payload.get("turn_id")) or active_key
            if selected_messages is None:
                self.message_candidates += 1
                if self.message_candidates > MAX_ENTRIES:
                    raise Unavailable()
                message_hash = hashlib.sha256(mirror.encode("utf-8")).digest() if mirror and mirror.strip() else None
                self.coverage[(turn, role, representation)].append((ordinal, message_hash))
                continue
            if ordinal not in selected_messages:
                continue
            yield {"kind": "message", "role": role, "text": text,
                   "phase": phase(payload.get("phase")) if role == "assistant" else None,
                   "turn": turn,
                   "key": f"rollout:{ordinal}", "at": timestamp, "parts": parts}
        if self.turn:
            yield self.finish_turn(None, None, "incomplete")

    def selected_messages(self):
        selected = set()
        for turn, role in {(turn, role) for turn, role, _ in self.coverage}:
            responses = self.coverage.get((turn, role, "response"), ())
            events = self.coverage.get((turn, role, "event"), ())
            if not responses:
                selected.update(ordinal for ordinal, _ in events)
                continue
            selected.update(ordinal for ordinal, _ in responses)
            unmatched = {}
            represented = collections.Counter(digest for _, digest in responses)
            for ordinal, digest in events:
                if represented[digest]:
                    represented[digest] -= 1
                else:
                    unmatched[ordinal] = digest
            if any(amount for digest, amount in represented.items() if digest is not None):
                disagreement = sum(digest is not None for digest in unmatched.values())
                if disagreement:
                    self.gaps["unmatched-message-events"] += disagreement
            elif represented[None]:
                selected.update(ordinal for ordinal, digest in unmatched.items() if digest is not None)
            else:
                selected.update(unmatched)
        return selected

    def finish_turn(self, timestamp, payload, status):
        turn, self.turn = self.turn, None
        turn["ended"] = timestamp
        turn["meta"]["status"] = status
        duration = payload.get("duration_ms") if payload else None
        if type(duration) is int and 0 <= duration < 2**53:
            turn["meta"]["durationMs"] = duration
        return turn

    def summary(self):
        return {"counts": dict(self.counts), "gaps": dict(self.gaps), "status": self.status,
                "tools": dict(self.tools), "tokens": self.tokens}


class Projection:
    def __init__(self, connection):
        self.connection = connection
        columns = table_columns(connection, "thread_items")
        required = {"thread_id", "turn_id", "item_id", "item_type", "item_json", "rollout_ordinal"}
        if not required.issubset(columns):
            raise Unavailable()
        extras = ", ".join(name if name in columns else f"NULL AS {name}"
                           for name in ("created_at_ms", "updated_at_ordinal"))
        self.query = f"""
            SELECT CASE WHEN length(CAST(turn_id AS BLOB)) <= 64 THEN turn_id END,
                   CASE WHEN length(CAST(item_id AS BLOB)) <= 128 THEN item_id END,
                   item_type, rollout_ordinal, {extras},
                   CASE WHEN typeof(item_json) = 'text' AND length(CAST(item_json AS BLOB)) <= ?
                        THEN CAST(item_json AS BLOB) END
            FROM thread_items
            WHERE thread_id COLLATE BINARY = ? AND item_type COLLATE BINARY IN ('userMessage','agentMessage')
              AND rollout_ordinal < ?
            ORDER BY rollout_ordinal COLLATE BINARY
        """
        plan = connection.execute("EXPLAIN QUERY PLAN " + self.query, (MAX_MESSAGE, "", 2**63 - 1)).fetchall()
        if not any("SEARCH thread_items USING" in row[3] for row in plan):
            raise Unavailable()

    def messages(self, tid, counts, digest, end=2**63 - 1):
        preceding = -1
        for row in self.connection.execute(self.query, (MAX_MESSAGE, tid, end)):
            omitted = False
            turn, key, kind, ordinal, created, updated, raw = row
            counts["projectionRows"] += 1
            metadata = [
                get_uuid(turn), field_text(key, 128), kind,
                ordinal if type(ordinal) is int else None, milliseconds(created),
                updated if type(updated) is int else None,
            ]
            digest.update(encode(metadata) + b"\n")
            if raw is not None:
                digest.update(raw)
            digest.update(b"\n")
            if (
                get_uuid(turn) is None or field_text(key, 128) is None or type(ordinal) is not int
                or ordinal <= preceding or not isinstance(raw, bytes)
            ):
                counts["omittedMessages"] += 1
                continue
            preceding = ordinal
            try:
                item = json.loads(raw.decode("utf-8"))
            except (ValueError, RecursionError):
                counts["omittedMessages"] += 1
                continue
            if not isinstance(item, dict) or item.get("id") != key or item.get("type") != kind:
                counts["omittedMessages"] += 1
                continue
            if kind == "agentMessage":
                role, parts = "assistant", 0
                body = item.get("text") if (item.get("delivery") is None and
                                            item.get("phase") in (None, "final_answer", "commentary")) else None
            else:
                role = "user"
                body, parts, omitted, _ = text_parts(item.get("content"), ("text",))
                if not isinstance(item.get("clientId"), str):
                    body, parts = None, 0
            body = visible(body, role, parts)
            if body is None:
                counts["omittedMessages"] += 1
                continue
            if omitted:
                counts["omittedMessages"] += 1
            counts["visibleMessages"] += 1
            yield {"kind": "message", "role": role, "text": body,
                   "phase": phase(item.get("phase")) if role == "assistant" else None,
                   "turn": turn, "key": f"projection:{ordinal}:{key}",
                   "at": milliseconds(created), "parts": parts}


def inspect_rollout(path, expected, zstd, tid, cwd):
    inspected = Rollout(tid, cwd)
    try:
        with rollout_stream(Path(path), expected, zstd) as stream:
            for _ in inspected.consume(stream):
                pass
    except (OSError, Unavailable, ValueError, RecursionError):
        return None
    return inspected


def thread_header(row, variants):
    tid = get_uuid(row["id"])
    if tid is None:
        raise Unavailable()
    source = source_type(row.get("source"), row.get("agent_path"))
    origin = field_text(row.get("thread_source"), 96)
    parent = get_uuid(row.get("attached_thread_parent_id"))
    classified = activity(source, row.get("thread_source"), parent)
    if classified in ("interactive", "companion", "agent-created") and parent is None and row.get("attached_thread_parent_id") is not None:
        classified = "unknown"
    return {
        "kind": "thread", "id": tid, "cwd": field_text(row["cwd"]),
        "title": field_text(row.get("title")) if body_allowed(source, origin, classified) else None,
        "source": source, "origin": origin,
        "archived": bool(row["archived"]) if type(row.get("archived")) is int and row["archived"] in (0, 1) else None,
        "parent": parent, "created": indexed_time(row, "created_at"), "updated": indexed_time(row, "updated_at"),
        "evidence": "metadata", "meta": {"activity": classified, "variants": len(variants)},
    }


def fingerprint(header, metadata_key, file_key=None, projection_key=None):
    basis = dict(header)
    basis.pop("evidence")
    basis["meta"] = {key: header["meta"][key] for key in ("activity", "variants", "pathStatus")}
    return hashlib.sha256(encode([VERSION, EXTRACTOR_REVISION, basis, metadata_key, file_key, projection_key])).hexdigest()


class InheritedPrefix:
    def __init__(self, projection, tid, end, suffix_turns):
        self.projection = projection
        self.tid = tid
        self.end = end
        self.suffix_turns = suffix_turns
        counts = collections.Counter()
        digest = hashlib.sha256()
        for _ in self.messages(counts, digest):
            pass
        self.key = digest.hexdigest() if projection is not None else "projection-unavailable"
        self.counts = dict(counts)

    def messages(self, counts, digest):
        if self.projection is None:
            return
        for record in self.projection.messages(self.tid, counts, digest, self.end):
            if record["turn"] in self.suffix_turns:
                counts["overlappingTurnMessages"] += 1
                continue
            counts["inheritedMessages"] += 1
            yield record


def emit_thread(header, records, summary, seen, stats):
    tid = header["id"]
    key = header["fingerprint"]
    stats["evidence:" + header["evidence"]] += 1
    if seen.get(tid) == key:
        stats["unchanged"] += 1
        emit({"kind": "same", "id": tid, "fingerprint": key})
        return
    emit(header)
    count = 0
    for record in records:
        emit(record)
        count += record["kind"] == "message"
    emit({"kind": "done", "id": tid, "messages": count, "meta": summary})
    stats["messages"] += count


def read_thread(row, home, variants, projected, seen, stats):
    try:
        variants = {name: signature(owned(Path(name))) for name in variants}
    except (OSError, Unavailable):
        raise Changed() from None
    header = thread_header(row, variants)
    tid, metadata = header["id"], header["meta"]
    selected, path_status = choose_rollout(row["rollout_path"], variants)
    metadata["pathStatus"] = path_status
    def relative(path):
        return str(Path(path).relative_to(home))

    file_key = [(relative(name), value) for name, value in sorted(variants.items())]
    locator = field_text(row["rollout_path"])
    index_key = hashlib.sha256(encode([locator, row.get("source") if isinstance(row.get("source"), str) else None,
                                      field_text(row.get("agent_path")), row.get("archived")])).hexdigest()
    legacy = (row.get("source") == "unknown" and row.get("thread_source") is None
              and row.get("agent_path") is None and row.get("attached_thread_parent_id") is None)
    if not legacy and not body_allowed(header["source"], header["origin"], metadata["activity"]):
        header["evidence"] = "excluded"
        header["fingerprint"] = fingerprint(header, index_key, file_key)
        emit_thread(header, (), {}, seen, stats)
        return
    metadata["settings"] = {key: label(row.get(key)) for key in ("model", "reasoning_effort", "model_provider")}
    if type(row.get("tokens_used")) is int and 0 <= row["tokens_used"] < 2**53:
        metadata["settings"]["tokens_used"] = row["tokens_used"]
    index_key = hashlib.sha256(encode([index_key, metadata["settings"], "turn-effort-v1"])).hexdigest()
    rollout_key = fingerprint(header, index_key, file_key)
    if selected is not None and seen.get(tid) == rollout_key:
        stats["unchanged"] += 1
        emit({"kind": "same", "id": tid, "fingerprint": rollout_key})
        return
    zstd = None
    compressed = selected is not None and selected.endswith(".zst")
    if compressed or (path_status == "alternate" and any(name.endswith(".zst") for name in variants)):
        try:
            zstd = decoder()
        except Unavailable:
            metadata["gaps"] = ["decoder-unavailable"]
            selected = None
    if path_status == "alternate" and "gaps" not in metadata:
        if len(variants) <= 8:
            try:
                selected = equivalent_rollout(variants, zstd)
            except (OSError, Unavailable):
                selected = None
        if selected is not None:
            metadata["pathStatus"] = "alternate-recovered"
            rollout_key = fingerprint(header, index_key, file_key)
            if seen.get(tid) == rollout_key:
                stats["unchanged"] += 1
                emit({"kind": "same", "id": tid, "fingerprint": rollout_key})
                return
    if selected is not None:
        expected = variants[selected]
        inspected = inspect_rollout(selected, expected, zstd, tid, row["cwd"])
        if inspected is not None and legacy:
            if inspected.activity not in ("interactive", "agent-created"):
                inspected = None
            else:
                metadata["activity"] = inspected.activity
                inspected.gaps["origin-from-rollout"] += 1
        if inspected is not None:
            if "workspace-changed" in inspected.gaps:
                metadata["originalCwd"] = inspected.source_cwd
            selected_messages = inspected.selected_messages()
            metadata["lineage"] = inspected.lineage
            metadata["gaps"] = sorted(inspected.gaps)
            physical_archive = Path(relative(selected)).parts[0] == "archived_sessions"
            if header["archived"] is not None and header["archived"] != physical_archive:
                metadata["gaps"].append("archive-path-mismatch")
            if metadata["pathStatus"] == "alternate-recovered":
                metadata["gaps"].append("index-path-unverified")
            inherited = None
            lineage = inspected.lineage or {}
            if (
                inspected.paginated and metadata["pathStatus"] in ("exact", "compressed", "relocated")
                and lineage.get("baseThreadId") == tid and "endByteOffset" in lineage
                and lineage.get("endOrdinalExclusive", 0) > 0
            ):
                suffix_turns = {turn for turn, _, _ in inspected.coverage if turn is not None}
                inherited = InheritedPrefix(projected, tid, lineage["endOrdinalExclusive"], suffix_turns)
                rollout_key = fingerprint(header, index_key, file_key, inherited.key)
                if inherited.counts.get("inheritedMessages"):
                    metadata["inheritedEvidence"] = "typed-projection"
                if inherited.counts.get("overlappingTurnMessages"):
                    metadata["gaps"].append("inherited-turn-overlap")
            header["fingerprint"] = rollout_key
            header["evidence"] = "partial" if metadata["gaps"] else "rollout"

            def produce():
                if inherited is not None:
                    yield from inherited.messages(collections.Counter(), hashlib.sha256())
                replay = Rollout(tid, row["cwd"])
                with rollout_stream(Path(selected), expected, zstd) as stream:
                    yield from replay.consume(stream, selected_messages)
                    if replay.digest.digest() != inspected.digest.digest():
                        raise Changed()

            summary = inspected.summary()
            if inherited is not None:
                summary["inheritedCounts"] = inherited.counts
            emit_thread(header, produce(), summary, seen, stats)
            return
        metadata.setdefault("gaps", []).append("rollout-unreadable")
    elif path_status == "alternate":
        metadata.setdefault("gaps", []).append("ambiguous-generation")
    metadata.setdefault("gaps", []).append("rollout-unavailable")
    counts = collections.Counter()
    digest = hashlib.sha256()
    if projected is not None and not legacy:
        for _ in projected.messages(tid, counts, digest):
            pass
    projection_key = digest.hexdigest() if projected is not None else "projection-unavailable"
    header["fingerprint"] = fingerprint(header, index_key, file_key, projection_key)
    if counts["visibleMessages"]:
        header["evidence"] = "projected"
        metadata["gaps"].append("projection-only")
        if counts["omittedMessages"]:
            metadata["gaps"].append("projection-items-omitted")
        records = projected.messages(tid, collections.Counter(), hashlib.sha256())
    else:
        metadata["gaps"].append("projection-has-no-messages" if projected is not None else "projection-unavailable")
        records = ()
    emit_thread(header, records, {"counts": dict(counts)}, seen, stats)


def cli_prompts(home, indexed, seen, stats):
    path = home / "history.jsonl"
    expected = optional_status(path)
    if expected is None:
        return 0
    groups = collections.defaultdict(list)
    gaps = ["inputs-only"]
    digest = hashlib.sha256()
    with os.fdopen(os.open(path, READ_FLAGS), "rb") as handle:
        if not at_snapshot(signature(os.fstat(handle.fileno())), expected, True):
            raise Changed()
        stream = BoundedFile(handle, expected[2])
        for number in range(MAX_ENTRIES + 1):
            raw = stream.readline(MAX_LINE + 1)
            if not raw:
                break
            if len(raw) > MAX_LINE:
                raise Unavailable()
            digest.update(raw)
            if not raw.endswith(b"\n"):
                if stream.remaining:
                    raise Changed()
                stats["incompleteCliPromptTail"] += 1
                gaps.append("incomplete-cli-prompt-tail")
                break
            if number == MAX_ENTRIES:
                raise Unavailable()
            try:
                item = json.loads(raw)
            except (ValueError, RecursionError):
                item = None
            tid = get_uuid(item.get("session_id")) if isinstance(item, dict) else None
            if not tid or type(item.get("ts")) is not int:
                stats["invalidCliPrompts"] += 1
                continue
            if tid in indexed:
                stats["indexedCliPrompts"] += 1
                continue
            if visible(item.get("text"), "user", 0) is None:
                stats["omittedCliPrompts"] += 1
                continue
            groups[tid].append((handle.tell() - len(raw), len(raw), hashlib.sha256(raw).hexdigest(), item["ts"]))
        if stream.remaining:
            raise Changed()
        for tid, rows in groups.items():
            created = milliseconds(rows[0][-1] * 1000)
            updated = milliseconds(rows[-1][-1] * 1000)
            header = {"kind": "thread", "id": tid, "source": "cli", "evidence": "prompts",
                      "archived": None, "created": created, "updated": updated,
                      "meta": {"activity": "prompt-log", "gaps": gaps},
                      "fingerprint": hashlib.sha256(encode([VERSION, EXTRACTOR_REVISION, "prompts", gaps, rows])).hexdigest()}

            def records():
                for offset, size, checksum, timestamp in rows:
                    handle.seek(offset)
                    data = handle.read(size)
                    if hashlib.sha256(data).hexdigest() != checksum:
                        raise Changed()
                    yield {"kind": "message", "text": json.loads(data)["text"], "role": "user",
                           "turn": None, "phase": None, "at": milliseconds(timestamp * 1000),
                           "key": f"prompt:{offset}", "parts": 0}

            emit_thread(header, records(), {}, seen, stats)
        # Verify every acquired byte, including ignored rows, before accepting growth.
        handle.seek(0)
        replay = BoundedFile(handle, expected[2])
        confirmed = hashlib.sha256()
        for block in iter(lambda: replay.read(1024 * 1024), b""):
            confirmed.update(block)
        if replay.remaining or confirmed.digest() != digest.digest():
            raise Changed()
        if not all(at_snapshot(observed, expected, True) for observed in (
            signature(os.fstat(handle.fileno())), signature(owned(path))
        )):
            raise Changed()
    return len(groups)


def request():
    raw = sys.stdin.buffer.read(MAX_LINE + 1)
    if len(raw) > MAX_LINE:
        raise Unavailable()
    value = json.loads(raw.decode("utf-8"))
    if not isinstance(value, dict) or set(value) != {"version", "seen"} or type(value["version"]) is not int or value["version"] != VERSION:
        raise Unavailable()
    seen = value["seen"]
    if not isinstance(seen, dict) or len(seen) > MAX_ENTRIES or any(
        get_uuid(key) is None or not isinstance(digest, str) or FINGERPRINT.fullmatch(digest) is None
        for key, digest in seen.items()
    ):
        raise Unavailable()
    return seen


def main():
    if len(sys.argv) != 2 or os.getuid() == 0:
        raise Unavailable()
    home = Path(sys.argv[1])
    if not home.is_absolute() or home.resolve(strict=True) != home:
        raise Unavailable()
    owned(home, directory=True)
    seen = request()
    names = os.listdir(home)
    states = [name for name in names if re.fullmatch(r"state_\d+\.sqlite", name)]
    if len(states) != 1:
        raise Unavailable()
    variants, stats = inventory(home)
    projection_names = [name for name in names if re.fullmatch(r"thread_history_\d+\.sqlite", name)]
    with contextlib.ExitStack() as stack:
        state = stack.enter_context(database(home / states[0]))
        projected = None
        if projection_names == ["thread_history_1.sqlite"]:
            try:
                projected = Projection(stack.enter_context(database(home / projection_names[0])))
            except (OSError, Unavailable, sqlite3.Error):
                stats["projectionUnavailable"] += 1
        elif projection_names:
            stats["projectionUnavailable"] += 1
        indexed = set()
        for raw in index_rows(state):
            row = dict(raw)
            tid = get_uuid(row["id"])
            if tid is None or tid in indexed or len(indexed) >= MAX_ENTRIES:
                raise Unavailable()
            indexed.add(tid)
            read_thread(row, home, variants.get(tid, {}), projected, seen, stats)
        stats["unindexedRolloutIds"] = len(variants.keys() - indexed)
        stats["unindexedRolloutFiles"] = sum(len(variants[key]) for key in variants.keys() - indexed)
        if projected is not None:
            query = "SELECT DISTINCT thread_id FROM thread_items WHERE length(CAST(thread_id AS BLOB)) <= 64"
            plan = projected.connection.execute("EXPLAIN QUERY PLAN " + query).fetchall()
            if any("COVERING INDEX" in row[3] for row in plan):
                stats["unindexedProjectionIds"] = sum(
                    tid not in indexed for (tid,) in projected.connection.execute(query)
                )
            else:
                stats["unindexedProjectionIdsUnavailable"] = 1
    stats["indexRows"] = len(indexed)
    stats["inputHistories"] = cli_prompts(home, indexed, seen, stats)
    emit({"kind": "end", "count": len(indexed) + stats["inputHistories"], "stats": dict(stats)})
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    try:
        main()
    except (Unavailable, Changed, OSError, ValueError, TypeError, OverflowError, RecursionError, sqlite3.Error):
        print("evaluation source unavailable or changed", file=sys.stderr)
        sys.exit(1)
