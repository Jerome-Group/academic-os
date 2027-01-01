"""Project visible T3 messages into the evaluation-history reader protocol."""

import uuid


T3_MESSAGE_BYTES = 256 * 1024
T3_THREAD_NAMESPACE = uuid.UUID("1eb49d06-4c5e-44be-a12a-16ef385f190d")


def t3_messages(connection, thread, gaps):
    rows = connection.execute("""
        SELECT i.type, i.status, i.updated_at, i.provider_turn_id,
               json_extract(i.payload_json,'$.messageId') AS id,
               json_extract(i.payload_json,'$.phase') AS phase,
               CASE WHEN length(CAST(json_extract(i.payload_json,'$.text') AS BLOB)) <= ?
                    THEN json_extract(i.payload_json,'$.text') END AS body,
               json_extract(i.payload_json,'$.createdBy') AS author,
               json_extract(i.payload_json,'$.senderThreadId') IS NOT NULL AS forwarded,
               json_extract(i.payload_json,'$.streaming') AS streaming
          FROM orchestration_v2_projection_turn_items i
         WHERE i.thread_id=? AND i.type IN ('user_message','assistant_message')
         ORDER BY i.ordinal,i.turn_item_id
    """, (T3_MESSAGE_BYTES, thread))
    for row in rows:
        role = "user" if row["type"] == "user_message" else "assistant"
        if role == "user" and (row["author"] != "user" or row["forwarded"]):
            gaps["nonHumanInputs"] += 1
            continue
        if row["status"] in ("interrupted", "cancelled", "canceled"):
            gaps["stoppedMessages"] += 1
            continue
        if row["status"] != "completed" or row["streaming"]:
            gaps["incompleteMessages"] += 1
            continue
        if role == "user" and isinstance(row["body"], str) and row["body"].lstrip().startswith(INJECTED_PREFIXES):
            gaps["injected"] += 1
            continue
        body = visible(row["body"], role, [])
        key = field_text(row["id"], 1024)
        if body is None or not key:
            gaps["omittedMessages"] += 1
            continue
        yield {"kind": "message", "role": role, "key": key, "text": body,
               "phase": phase(row["phase"]), "at": field_text(row["updated_at"], 64),
               "turn": field_text(row["provider_turn_id"], 1024)}


def t3_id(value):
    return get_uuid(value) or str(uuid.uuid5(T3_THREAD_NAMESPACE, value))


def t3_turns(connection, thread):
    rows = connection.execute("""
        SELECT p.provider_turn_id,p.started_at,p.completed_at,p.status,r.provider,
               json_extract(p.payload_json,'$.model') AS model,
               json_extract(p.payload_json,'$.nativeTurnRef.nativeId') AS native,
               json_extract(p.payload_json,'$.turnTokenUsage') AS usage,
               json_extract(r.payload_json,'$.modelSelection.model') AS requested,
               json_extract(r.payload_json,'$.modelSelection.options') AS options
          FROM orchestration_v2_projection_provider_turns p
          LEFT JOIN orchestration_v2_projection_run_attempts a
            ON a.attempt_id=p.run_attempt_id AND a.thread_id=p.thread_id
          LEFT JOIN orchestration_v2_projection_runs r
            ON r.run_id=a.run_id AND r.thread_id=p.thread_id
         WHERE p.thread_id=? ORDER BY p.ordinal,p.provider_turn_id
    """, (thread,))
    for row in rows:
        usage = json.loads(row["usage"] or "{}")
        options = json.loads(row["options"] or "[]")
        settings = {entry.get("id"): label(entry.get("value")) for entry in options if isinstance(entry, dict)}
        meta = {name: label(row[name]) for name in ("model", "requested", "provider", "status")}
        meta.update(effort=settings.get("reasoningEffort") or settings.get("thought_level"),
                    serviceTier=settings.get("serviceTier"), nativeTurnId=get_uuid(row["native"]),
                    usageStatus=label(usage.get("usageStatus")), usageScope=label(usage.get("usageScope")))
        names = {"inputTokens": "input_tokens", "outputTokens": "output_tokens",
                 "reasoningTokens": "reasoning_output_tokens", "cachedInputTokens": "cached_input_tokens",
                 "cacheCreationTokens": "cache_write_input_tokens"}
        tokens = {key: usage[k] for k, key in names.items()
                  if type(usage.get(k)) is int and 0 <= usage[k] < 2**53}
        if "input_tokens" in tokens and "output_tokens" in tokens:
            tokens["total_tokens"] = tokens["input_tokens"] + tokens["output_tokens"]
        if tokens:
            meta["tokens"] = tokens
        yield {"kind": "turn", "turn": field_text(row["provider_turn_id"], 1024),
               "started": field_text(row["started_at"], 64), "ended": field_text(row["completed_at"], 64),
               "meta": meta}


def t3_records(connection, thread, gaps, turns):
    yield from t3_messages(connection, thread, gaps)
    if turns:
        yield from t3_turns(connection, thread)


def t3_project(connection, seen):
    tables = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    turns = "orchestration_v2_projection_provider_turns" in tables
    aliases = collections.defaultdict(set)
    if "orchestration_v2_projection_provider_threads" in tables:
        for tid, native in connection.execute("""
            SELECT thread_id,json_extract(payload_json,'$.nativeThreadRef.nativeId')
            FROM orchestration_v2_projection_provider_threads WHERE json_extract(payload_json,'$.driver')='codex'
        """):
            if get_uuid(native):
                aliases[tid].add(native)
    threads = connection.execute("""
        SELECT t.thread_id, t.project_id, t.archived_at IS NOT NULL AS archived, t.created_at,
               CASE WHEN length(CAST(t.title AS BLOB)) <= 16384 THEN t.title END AS title,
               CASE WHEN length(CAST(p.workspace_root AS BLOB)) <= 16384
                    THEN p.workspace_root END AS cwd,
               json_extract(t.payload_json,'$.lineage.parentThreadId') AS parent,
               json_extract(t.payload_json,'$.lineage.relationshipToParent') AS relation,
               json_extract(t.payload_json,'$.createdBy') AS author
          FROM orchestration_v2_projection_threads t LEFT JOIN projection_projects p USING(project_id)
         WHERE t.deleted_at IS NULL ORDER BY t.thread_id
    """)
    stats = collections.Counter()
    stats["legacyMessages"] = connection.execute("SELECT count(*) FROM projection_thread_messages").fetchone()[0]
    for row in threads:
        tid = row["thread_id"]
        if not field_text(tid, 1024) or stats["indexRows"] >= MAX_ENTRIES:
            raise Unavailable()
        thread = t3_id(tid)
        activity = {"user": "interactive", "agent": "agent-created"}.get(row["author"], "unknown")
        parent = field_text(row["parent"], 1024)
        if row["author"] == "system" and connection.execute("""
            SELECT 1 FROM orchestration_v2_projection_turn_items WHERE thread_id=? AND type='user_message'
              AND json_extract(payload_json,'$.createdBy')='user'
              AND json_extract(payload_json,'$.senderThreadId') IS NULL LIMIT 1
        """, (tid,)).fetchone():
            activity = "interactive"
        if activity == "interactive" and parent and row["relation"] == "fork":
            activity = "companion"
        header = {
            "kind": "thread", "id": thread, "cwd": field_text(row["cwd"]),
            "title": field_text(row["title"]), "source": "t3", "origin": activity,
            "archived": bool(row["archived"]), "created": field_text(row["created_at"], 64),
            "parent": t3_id(parent) if parent else None,
            "updated": None, "evidence": "projected", "meta": {"activity": activity, "nativeThreadId": tid,
                "projectId": field_text(row["project_id"], 1024),
                "relationship": label(row["relation"]), "codexThreads": sorted(aliases[tid])},
        }
        gaps = collections.Counter()
        digest = hashlib.sha256()
        count = 0
        if activity != "unknown":
            for message in t3_records(connection, tid, gaps, turns):
                digest.update(encode(message) + b"\n")
                header["updated"] = max(header["updated"] or "", message.get("at") or message.get("ended") or message.get("started") or "") or None
                count += 1
                stats["visibleMessages"] += message["kind"] == "message"
        if not count:
            header["evidence"] = "metadata"
        header["fingerprint"] = hashlib.sha256(encode([header, digest.hexdigest(), gaps])).hexdigest()
        stats["indexRows"] += 1
        stats["archivedThreads"] += header["archived"]
        stats.update(gaps)
        records = t3_records(connection, tid, collections.Counter(), turns) if count else ()
        emit_thread(header, records, gaps, seen, stats)
    return stats


def t3_main():
    home = Path(sys.argv[1])
    owned(home, directory=True)
    seen = request()
    with database(home / "statev2.sqlite") as connection:
        stats = t3_project(connection, seen)
    emit({"kind": "end", "count": stats["indexRows"], "stats": dict(stats)})
    sys.stdout.buffer.flush()
