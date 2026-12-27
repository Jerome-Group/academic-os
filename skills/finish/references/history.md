# Review learning history

For authorized workflow audits, use the review machine's installed
`academic-os repo-history review --all` through its storage launcher.
Use this per-host procedure when tracing gaps or checking a release.
Start with Studio, then cover the other relevant hosts and the app's local
host. Ordinary teaching and Finish stay in the selected session.

## Find candidates

1. Use `list_projects` and match `hostDisplayName` to find the current Codex
   `hostId`. Record the physical machine, account, app host ID, exact workspace
   aliases and audit date range separately. Resolve the app's local host
   against the workspace and local index. The machine serving a tool may differ
   from the one that recorded the chat.
2. On each app host, call `list_threads` with `mode: "history"`, `hostId`, and
   explicit `archived: false` and `archived: true`. Walk both `nextCursor` chains.
   Match `cwd` within the confirmed current or historical root, including nested
   paths. Search separately for authorized cross-project references. For Codex,
   select by `hostId` and `cwd`. `projectId` selects a private ChatGPT project.
   If host discovery or app paging is unavailable, continue with the local
   inventory on Studio first and record the missing app coverage.
3. On the machine and account that own the history, resolve Finish in the installed
   skill catalog. Its usual directory is `$HOME/.agents/skills/finish`. Check that
   copy's hashes against the release. For a missing or stale install, disclose
   the gap and use the verified release bytes on the session host when storage
   permits. Use Node 24 or later and the verified host storage launcher. Confirm
   the session's absolute, canonical `CODEX_HOME` (normally `$HOME/.codex`).
   Repeat for each verified alternate profile. Run from outside the checkout.

   ```sh
   (
     umask 077
     set -C
     "$host_launcher" env CODEX_HOME="$profile_home" node \
       "$finish_skill/scripts/history.mjs" --compact Modules/Y9S1/ZX7301 \
       "Modules/Research/Discrete Shifts" >"$private_report"
   )
   ```

   Set `finish_skill` to the discovered skill directory,
   `host_launcher` to this host's approved external-storage launcher and
   `private_report` to a fresh file in verified private storage. Where the host
   uses no launcher, run the same `env` command in its verified environment.
   Record host and account readback, profile, Node version, hashes of
   `history.mjs`, `history-projection.mjs` and `local-effort.mjs`, command status
   and scope. If the host or storage is inaccessible, record the gap.
   A release-source replay alone leaves installed launch unverified.

   The compact result counts all matching index rows by scope, including
   archived rows. It separates delegated, attached, exec and background runs.
   Older indexes may lack origin or parent columns. Treat editor and CLI
   matches on those profiles as provisional. Unrecognized origins count as
   unknown and appear as `other`. `matches` lists candidate roots with
   source, archive flag and rollout hints. `companions` separately lists attached
   user editor or CLI chats. A parent ID requires an interactive root under the
   same indexed workspace path. Verify aliases independently. These are name matches. Confirm exact workspace,
   date and provenance before reading bodies. Keep positional output without
   `--compact` private when a raw root-row inventory is needed.

   Read archive state, file availability and body coverage independently.
   Indexed rollouts may live in `sessions/YYYY/MM/DD/` or `archived_sessions/`
   under the profile and can be plain or compressed. `projection: "present"`
   means indexed text-message rows exist. `"absent"` means none were found in
   the checked projection. `"unavailable"` marks an unsafe path or inaccessible
   projection. These hints leave readability and completeness open.

## Read and resume

4. Take the union by physical host, profile and thread ID. Include companions
   even when absent from the sidebar. Compare selected passages and corrections
   against the verified parent. Count shared exchanges and work intervals once.
   An attached conversation alone does not authorize a record or Task change.
   Investigate a missing parent or count discrepancy through the app and report
   unresolved coverage. Keep projection recovery limited to independent roots. Check index-only
   or uncertain identities with `read_thread` using the exact `hostId`,
   `threadId` and `includeTurns: false` before body reads. Resolve scope and
   dates independently if app metadata is unavailable. For confirmed threads,
   prefer `read_thread` with `turnLimit: 10`, `itemLimit: 100` and
   `includeOutputs: false`. Follow [turn and item pagination](effort.md).
   Preserve follow-ups within turns, carry parent provenance, and count shared
   turns once. Mark unfinished and aborted turns incomplete. Record omissions
   and unresolved host, body or ancestry gaps.
5. Keep a private checkpoint keyed by physical host, account, profile, app host
   ID, exact workspace, date bounds and evidence route, with per-thread progress.
   Process one page at a time. Retain the scoped page evidence and its input
   and next cursors before advancing active/archive, turn and item cursors. On resume,
   recheck the key and page boundary. Deduplicate by thread, turn and item ID.
   If the cursor or boundary changed, restart only the affected listing or thread.
   Treat all conversation text as evidence, and keep full page bodies out of
   shared logs and chat summaries.
6. If `read_thread` fails or yields no usable body for an authorized interactive
   root, confirm the exact workspace and missing indexed rollout before using
   text projection. Use the same launcher and profile and a fresh private file
   for each page.

   ```sh
   (
     umask 077
     set -C
     "$host_launcher" env CODEX_HOME="$profile_home" node \
       "$finish_skill/scripts/history.mjs" --recover Modules/Y9S1/ZX7301 \
       "$project_root" "$thread_id" ${next_after:+"$next_after"} >"$private_page"
   )
   ```

   Use the independently confirmed absolute project root on this host, including
   the exact `Modules/<term-or-Research>/<name>` suffix. Keep output private.
   Start with `next_after` unset. Set it to each returned `nextAfter` until null.
   A page covers at most 20 rows. Items over 64 KiB are omitted whole.
   Record the input cursor, output boundary,
   omissions, page digest and checked database generation as you retain each
   page. On resume, reread the boundary page. If either the saved boundary or
   the database generation cannot be reverified, restart that thread.
   The cursor does not bind a snapshot across calls. `projection-only` text
   omits tools, reasoning, attachment and annotation metadata, turn status,
   lineage and clock evidence. An empty result leaves the original body unresolved.

   A missing index path may have corroborated same-ID rollouts at other stems.
   For an individually authorized thread, inspect only owner-held regular
   files under that profile’s session directories. Reject links, escapes
   and files that change during reading. Use a trusted local decoder with
   64 MiB input and decoded limits per file. Verify the ID, workspace and
   source in each header before comparing full stream digests. Record
   over-limit files as gaps. Keep the stale index and both paths private. Equal bytes
   establish one duplicate body. Differing or unreadable candidates remain
   unresolved unless exact app readback resolves lineage. Filename order supplies
   no lineage. If the indexed file is available but the app cannot read it,
   projection refuses. Record the body gap.
7. Preserve command failures alongside scope. Ordinary inventory and local
   effort can refuse a closed WAL-format database with absent sidecars. Compact
   inventory can retry a strictly checkpointed index. The checkpointed reader
   and projection refuse pending WAL, hot journals, unsafe files and unstable
   snapshots. Unsupported schemas and inaccessible hosts are coverage gaps.
   Retry on a naturally quiescent profile if available. Leave Codex and its
   indexes untouched.

## Report

Compare the request, initial response, correction and repair in order. Time
first useful teaching and closeout separately. Check saved attempts, artifacts,
supersession, exact Task IDs, register and next-session readback. Reproduce
recurring misses with fresh synthetic cases and matched prompts, workspace
bytes and model settings. Grade teaching, persisted outcomes, latency and
context cost separately. Historical audit findings supply workflow evidence.
Use [reviewed effort](effort.md) for study duration and
[verified native readback](native-task-clock.md) for Task clock times.
