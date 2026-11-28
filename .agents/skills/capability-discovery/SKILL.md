---
name: capability-discovery
description: Check changes to Academic OS action discovery, exact ID lookup, CLI usage, or retired command guidance.
---

# Agent action discovery

A focused index returns one exact action or refuses the ID. A prefix can select several actions with
different effects and prerequisites.

## Run

Follow [verify](../verify/SKILL.md) for the build and external scratch and evidence paths.
Run the compiled discovery and retired-alias fixtures.

```sh
node --test dist/test/capabilities/capabilities.test.js dist/test/cli/tasks-operate-cli.test.js
```

Require the focused CLI and MCP entries to equal their full-index entries. Check the three
argument refusals and the retired Tasks result. Retain the exit codes and JSON.

Copy `CapabilityLookup.tla`, both configurations, and `view.mjs` into owned external scratch.
Use pstack `/statechart` with `normal.cfg`, the repository's pinned TLC from
[seed ownership](../seed-ownership/SKILL.md), and Java 21 with external temp and PerfData disabled.
Require all invariants and deadlock checking to pass. Compare its chart with [chart.mmd](chart.mmd).

## Failure controls

Run the model with `allow-prefix.cfg`. `ExactActionOnly` and `UnknownRefuses` must fail.
The shortest path submits the incomplete `controls` ID and receives two entries.

In a scratch copy of `runCapabilitiesCommand`, change action matching to `id.startsWith(actionId)`.
Rebuild and run the same compiled discovery fixture. It must fail on the incomplete ID.
Restore the source and rerun the test and the unmodified model.

## Source and bounds

| Model step | Product code |
| --- | --- |
| `ReadRequest` | `runCapabilitiesCommand` parses `--action` only for `index`. |
| `ResolveLookup` | The command selects from `capabilityIndex`, passes selected entries through `indexActions`, and refuses unknown IDs. |
| `Done` | The command emits one JSON response and exits. |

The model covers three representative IDs and seven request values. It tracks selected IDs.
The compiled fixtures also compare entry metadata across both lookup routes. Usage execution,
action effects and catalog completeness require their own compiled journeys. The chart omits terminal self-loops.

Compare [coverage.json](coverage.json) with the named Git blobs before using the proof.
The commit introducing the binding records the verified version. After any covered change,
refresh the bindings, runtime proof, model, and chart together. Use pstack
`/maintain-formal-verification-skill` for stale proof.
