# Tasks, Calendar and Operations

Use the index's Tasks, Calendar, Operations, and schedule actions. Choose an exact
Module or Research-project target for configured Tasks. Read the
[Calendar operator procedure](../../../../docs/operator-guide.md#availability-and-recovery-limits)
and [Task recovery procedure](../../../../docs/task-recovery.md) before recovery.

## Drive

Follow the parent skill's launch and doctor steps. Use synthetic provider state and
temporary launchd homes. The default HTTP fixture uses IPv4 and IPv6 loopback TCP.

```sh
bin/academic-os capabilities verify --workflow services --json --log "$aos_proof/services.json"
```

In the known TCP-denying repository sandbox, set
`ACADEMIC_OS_REPOSITORY_FIXTURE_TRANSPORT=unix`. If that sandbox also denies Unix
listeners, use `stream` for the listener-free HTTP parser and handler fixture.
Record the transport exercised. Use the default transport on a normal host.

## Evidence

Inspect the state-refresh job and its per-reader status. It must select only
active Calendar and Tasks work. Calendar failure must still allow Tasks to run.

Check provider and local readback. Failed recovery capture must leave provider Tasks
unchanged. Inspect the refresh receipt and verify recovery after a missing or
damaged snapshot. Check that direct Tasks calls reject a plan argument and that the exact-plan
route refuses a new Module completion while allowing a previously sent completion to reconcile
without another provider write.

For covered changes, follow the matching formal skill.
[Task recovery](../../tasks-recovery/SKILL.md) ·
[Calendar promotion](../../calendar-promotion/SKILL.md) ·
[Operations dispatch](../../operations-dispatch/SKILL.md) ·
[LaunchAgent replacement](../../launchd-installation/SKILL.md)

## Configured client readback (live host)

Use one authorized target. A register read can refresh private local state and retain
recovery history. Verify the external mount and backing before resident service recovery.
[Operational storage](../../../../docs/agents/operational-storage.md)

1. Inspect the installed caller's registration and advertised tool schema privately.
   For Codex, use `codex mcp get academic-os --json`. Initialize the installed
   app-server protocol, create an ephemeral project thread, and use
   `mcpServer/tool/call` with that thread, server, tool, and arguments.
2. Health-check the service. Call `research_tasks_read_register` with the exact
   `research_project` identity, or `tasks_read_register` with the configured
   `semester` and `module`. Check Tailnet reachability and the scheduled Google
   reader separately. Module pulls use the direct JSON Task Register. Research
   uses its own project records.
3. Read the envelope and JSON in `content`. Require no protocol error, `isError: false`,
   `outcome: "read"`, and `register.freshness: "fresh"`. Retain the observed row count
   and date. HTTP 200 can carry a tool failure.
4. On failure, record transport, authentication, target, or provider-refresh evidence.
   Recheck health and repeat the same scoped read after recovery. Close the owned
   session. Report separately if only a direct server probe ran.

Keep account details, endpoint, private target, and Task content private. Retain the
route, deployed revision when available, freshness, and recovery observation.
This evidence applies to the exact caller, target, and observation time.

## Gotchas

Synthetic Google and scheduler fixtures prove local behavior. Interactive
`credentials authorize` and `calendar local setup` require the Owner's session.
Test the resident service, launchd, Tailnet, and scheduled PATH
on their installed hosts when applicable. Use separately scoped targets and cleanup
for any live provider write. Google allows races between observation and mutation.
[Calendar refresh snapshot procedure](../../../../docs/operator-guide.md#calendar-refresh)
