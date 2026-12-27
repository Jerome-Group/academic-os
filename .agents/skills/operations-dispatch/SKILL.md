---
name: operations-dispatch
description: Verify declared Operations call admission after changes to JSON-RPC routing, tools/list metadata or field parsing.
---

# Operations request admission

A declared-field tool can run only for an identified request with a known tool name and valid
arguments. Invalid fields produce a protocol error before the operation can observe or write
anything. A notification has no response and does not call the requested tool.

## Run

Build through [verify](../verify/SKILL.md). Use the compiled dispatcher and loopback transport.

```sh
node --test dist/test/operations/dispatch-mcp-message.test.js dist/test/operations/serve-operations.test.js
```

Require protocol refusal and zero invocations for the tested invalid or unidentified messages,
then exactly one invocation when the valid request arrives. In an owned compiled fixture, bypass the
undeclared-field guard in `readToolArguments`. Require the real operation counter to fail. Restore
the compiled bytes and rerun.

Run pstack `/statechart` for [OperationsDispatch.tla](OperationsDispatch.tla), `normal.cfg` and
`view.mjs`, then compare [chart.mmd](chart.mmd). `ignore-invalid-arguments.cfg` must violate
`InvocationRequiresValidRequest`.

## Source and bounds

`createMcpDispatcher` checks the JSON-RPC envelope and defined request ID. `callTool` resolves the
registered tool and passes declared fields through `readToolArguments` before invocation.
All registered tools use this admission path, including the Finish request envelope.
The model abstracts one request and one declared-field handler. Nested document checks,
target configuration, provider effects and authenticated live deployment have their
own evidence. This route does not establish runtime authorization beyond the observed handler.

Refresh [coverage.json](coverage.json), model and chart after covered changes.
