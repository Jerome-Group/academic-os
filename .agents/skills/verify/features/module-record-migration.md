# Module JSON records

Preview conversion of the Module Definition, Task Register, Source Map, and Textbook Register
before a migration. The preview prints paths and checksums and leaves the records where they are.

## Sub-features

- Bind each candidate to exact legacy bytes and proposed canonical JSON bytes.
- Use UTF-8 JSON with sorted object keys and one final newline.
- Preserve Source Map declaration order in a JSON array.
- Record absent controls and existing destinations. Flag source comments for later preservation.
- Stage and verify one Textbook Register outside the Module using both preview digests.
- Read a selected set of canonical JSON records using an offering identity and exact digests.
- Refresh a selected Task Register through the normal CLI and Operations actions.

## How to get to it (user POV)

Use `migration records --root <module-root> --json` against an ordinary Module directory.
Select the Module code as the root basename.
For a canonical Definition preview, add `--canonical-definition --source-sha256 <sha256>`
and `--identity <module-identity-json>`. Use the exact archived legacy Definition digest.
Check the proposed Definition, retained-original locator, citation links and unresolved
citations, including older importer-interior paths kept as text. The report asserts the archived
declarations. It leaves qualified evidence, complete graph validation and publication to the later
admission steps. Keep the report private.
For a private Textbook Register stage, look up `migration stage-textbook` with
`capabilities index --action "migration stage-textbook" --json`. Use an existing mode 0700
directory outside the Module and repository. Allow the stage to retain its original YAML
and candidate JSON and read `receipt.json` for the accepted hashes.
Use `migration read-records --root <module-root> --json` for selected-record readback.
Use `learn read-source-map` from the capability index for a copied `/learn` installation.
Drive its [copied Source Map fixture](../../module-record-migration/SKILL.md#copied-source-map-readback)
through the [Teaching journey](teaching.md). Check that the exact generated Contract 9 graph
returns its typed Source Map and that changed members refuse without falling back.
The configured Operations action `module_read_records` takes the exact semester and Module and
returns the same report. A canonical head reported without a record selector can be validated
through `module validate`.

A complete mounted Contract 9 selection supports structural `audit` for a configured target
and in the active cohort. Read the overall `partial` result and the separate structural outcome
and rule coverage. Exit 2 denotes partial coverage alone. Known operational, decision and
deviation outcomes retain their normal cohort exit statuses. Follow the
[guarded audit proof](../../module-record-migration/SKILL.md#canonical-context-conformance).

For one configured Module's organisational terminology, run `migration preview-context
--config <private-config> --semester <key> --module <code> --json`. Keep this report private.
It reads up to 256 KiB of UTF-8 CONTEXT.md for partitioning. Open the
[Context preview proof](../../module-record-migration/SKILL.md#module-context-conversion-preview)
when changing the capture or projection. Require complete byte spans, exact legacy or selected
authority, retained uncertainty and refusal after source or selector replacement.

## Typed Context candidate

Create a private [version 1 candidate](../../../../src/migration/context-review/schemas/module-context-review-1.schema.json)
from a fresh selected Contract 9 preview. Copy its `target`, `authority` and
`source` objects. Use `planSha256` as `previewSha256`.

- Keep the preview ranges in order. Carry forward scaffold, whitespace and unresolved kinds.
  Turn a literal `term-candidate` into a `term` disposition with a stable `termId`, or leave it
  unresolved.
- Give each `term` its exact preview wording and meaning. Add an evidence ID bound to that
  range. Link every term to a proposed decision. Each Term and Decision cites evidence in
  the same candidate. Keep unsupported material unresolved and preserve the source file.
- Run the same preview with `--candidate <private-file>`. Read back the candidate SHA-256,
  preview SHA-256 and unresolved count. `validated` and `needs-review` both describe unadmitted
  evidence. A refusal exits 2. Keep the preview and candidate private.

Follow the [typed review proof](../../module-record-migration/SKILL.md#typed-context-candidate)
when changing this boundary.

## Context record proposal

Add `--records` to the command with `--candidate <private-file>`. A complete
current review returns versioned term and decision proposals. The output
binds the exact current selector, offering, source bytes and every evidence
range. The proposal and each record have a canonical JSON SHA-256. Keep the
output private. Unresolved source or invalid and stale input exit 2.

The command leaves the records unadmitted and preserves proposed decision
status. The output supplies exact input for future admission and publication.

## Context transition check

Run `migration check-context-transition` with the configured source, typed candidate, a
version 1 plan and the separate owner-private destination root. The plan binds the fresh
proposal SHA-256 and exact destination head SHA-256. List each exact accepted decision and
its canonical digest. Identify the graph evidence entries retaining the whole Context,
selector and selected records. Use null for an absent optional source role. Preserve the
proposal's evidence IDs for the individual Context byte ranges.

The destination accepts a complete Contract 8 or 9 generation under its matching head.
Use a Contract 9 destination to check the shared strict head reader and exact byte binding.

Check the returned digests and unadmitted authority. Preserve both roots. Drive the refusal
cases and model from the [transition check proof](../../module-record-migration/SKILL.md#context-transition-check).

## Driving it with the compiled CLI

Follow the parent launch and doctor steps. Run the discovery workflow in an isolated fixture, or
run the [record migration fixture](../../module-record-migration/SKILL.md) for a focused check.

```sh
node dist/src/cli.js capabilities verify --workflow discovery --json --log "$aos_proof/records-discovery.json"
```

Read both the process outcome and the fixture result. Require byte-identical repeat output,
exact source and candidate digest checks, and the expected refusal when input is unsafely
representable or the destination exists.
For staging, run the focused process fixture and follow its interruption and stale-source checks.
For selection, drive the CLI and MCP fixture and require exact, repeated digests and declared
unit order. Refuse concurrent selector replacement, missing or damaged records, mismatched
identity and competing authority.
For a selected Task Register, run the focused fixture in the formal skill. Check the new
payload hash, retained originals, unchanged repeat and stale-selector refresh without a
second provider write.

## Gotchas

For missing learning workspace controls in an existing selected Module, discover
`module workspace stage` and `module workspace apply`. Stage privately, inspect the
missing/preserved path report, then apply its exact digest. Drive the focused
`test/migration/learning-workspace-cli.test.ts` journey and formal skill. Existing
custom controls, Definition version and selected authority must stay unchanged.
An interrupted unclaimed directory is preserved and refused; inspect the retained
per-entry intents and claims before any explicit reconciliation.

The plan describes observed files one record at a time. It grants no activation or publication
authority. Live rollout also requires CLI and MCP writer/readback, consumer parity, an interruption
recovery proof at the Module boundary, and readback on the actual Module cohort. The private
stage keeps the source untouched and leaves final authority with the Module's existing records.

For authorized legacy YAML retirement, follow
[module-yaml-retirement](../../module-yaml-retirement/SKILL.md). The actual CLI stages lineage and
an exact plan, independently verifies backups and moves the four Admin YAML paths into mounted
recovery without changing selected JSON. Missing lineage or changed sources refuse.
After successful retirement, stage again and apply the fresh empty plan. Require `current`,
unchanged selected JSON, and identical mounted capture and independent backup listings.

## Archived Context qualification

Use `migration preview-context --archive-input <private-packet> --input-sha256
<digest> --release-sha256 <digest> --acceptance-sha256 <digest>
--context-proposal-sha256 <digest> --json`. The packet carries the closed archived
plan, receipt, acceptance and identity fields, plus `definitionBase64`,
`contextBase64`, `detachedSelectorBase64`, `detachedDefinitionBase64` and
`reviewCandidateBase64`. Supply the independently retained reviewed proposal
digest. Supply one detached selected Definition. The complete Definition comparison
includes the offering and allows the supported Contract version normalization.

Check both archived member bindings, the original and detached Contract versions,
exact replay of the Terms and Decisions, and unchanged states. Require borrowed
archive, changed Context, same-code offering mismatch and stale proposal refusals. Keep
the unadmitted projection private. Destination adoption uses the separate
Context transition and publication gates.
