# Module JSON records

Preview conversion of the Module Definition, Task Register, Source Map, and Textbook Register
before a migration. The preview prints paths and checksums and leaves the records where they are.

## Sub-features

- Bind each candidate to exact legacy bytes and proposed canonical JSON bytes.
- Use UTF-8 JSON with sorted object keys and one final newline.
- Preserve Source Map declaration order in a JSON array.
- Record absent controls and existing destinations. Flag source comments for later preservation.

## How to get to it (user POV)

Use `migration records --root <module-root> --json` against an ordinary Module directory.
Select the Module code as the root basename.

## Driving it with the compiled CLI

Follow the parent launch and doctor steps. Run the discovery workflow in an isolated fixture, or
run the [record migration fixture](../../module-record-migration/SKILL.md) for a focused check.

```sh
node dist/src/cli.js capabilities verify --workflow discovery --json --log "$aos_proof/records-discovery.json"
```

Read both the process outcome and the fixture result. Require byte-identical repeat output,
exact source and candidate digest checks, and the expected refusal when input is unsafely
representable or the destination exists.

## Gotchas

The plan describes observed files one record at a time. It grants no activation or publication
authority. Live rollout also requires CLI and MCP writer/readback, consumer parity, an interruption
recovery proof, and readback on the actual Module cohort. A candidate checksum establishes none of
those later outcomes.
