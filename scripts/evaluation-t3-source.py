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
        if row["status"] != "completed" or row["streaming"]:
            gaps["incompleteMessages"] += 1
            continue
        body = visible(row["body"], role, [])
        key = field_text(row["id"], 1024)
        if body is None or not key:
            gaps["omittedMessages"] += 1
            continue
        yield {"kind": "message", "role": role, "key": key, "text": body,
               "phase": phase(row["phase"]), "at": field_text(row["updated_at"], 64),
               "turn": field_text(row["provider_turn_id"], 256)}


def t3_project(connection, seen):
    threads = connection.execute("""
        SELECT t.thread_id, t.archived_at IS NOT NULL AS archived, t.created_at,
               CASE WHEN length(CAST(t.title AS BLOB)) <= 16384 THEN t.title END AS title,
               CASE WHEN length(CAST(p.workspace_root AS BLOB)) <= 16384
                    THEN p.workspace_root END AS cwd,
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
        thread = get_uuid(tid) or str(uuid.uuid5(T3_THREAD_NAMESPACE, tid))
        activity = {"user": "interactive", "agent": "agent-created"}.get(row["author"], "unknown")
        header = {
            "kind": "thread", "id": thread, "cwd": field_text(row["cwd"]),
            "title": field_text(row["title"]), "source": "t3", "origin": activity,
            "archived": bool(row["archived"]), "created": field_text(row["created_at"], 64),
            "updated": None, "evidence": "projected", "meta": {"activity": activity, "nativeThreadId": tid},
        }
        gaps = collections.Counter()
        digest = hashlib.sha256()
        count = 0
        if activity != "unknown":
            for message in t3_messages(connection, tid, gaps):
                digest.update(encode(message) + b"\n")
                header["updated"] = max(header["updated"] or "", message["at"] or "") or None
                count += 1
        if not count:
            header["evidence"] = "metadata"
        header["fingerprint"] = hashlib.sha256(encode([header, digest.hexdigest(), gaps])).hexdigest()
        stats["indexRows"] += 1
        stats["archivedThreads"] += header["archived"]
        stats["visibleMessages"] += count
        stats.update(gaps)
        records = t3_messages(connection, tid, collections.Counter()) if count else ()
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
