# Module JSON records

Use `migration records --root <module-root> --json` for a private preview.
For a canonical Definition, add `--canonical-definition --source-sha256 <digest>`
and `--identity <module-identity-json>` using the exact archived Definition.
Check unresolved citations and distinguish declared history from qualified evidence.

For `migration stage-textbook`, use an existing mode 0700 directory outside the
Module and checkout. Compare the preview digests with `receipt.json`.
For record selection, discover `migration stage-records` and `migration apply-records`.
Apply the exact saved plan digest. Read back the Module through
`migration read-records --root <module-root> --json` and configured
`module_read_records` for its exact semester and Module.

## Drive

Follow the parent launch and doctor steps. Use disposable Module roots.

```sh
bin/academic-os capabilities verify --workflow discovery --json --log "$aos_proof/records-discovery.json"
```

For a focused drive, use the [record migration skill](../../module-record-migration/SKILL.md).
Compare exact digests, unchanged legacy inputs, and Source Map declaration order.
After an interruption, read the retained selector and the exact plan before resuming.
For selected Task Register refresh, compare retained originals and require zero
extra provider writes on stale-selector recovery.

## Typed Context candidate

For historical text only, run `migration preview-context` on an existing source
with a selected Definition. Never seed a missing source to enable migration. Bind its target, authority, source, and plan digest in a
[version 1 candidate](../../../../src/migration/context-review/schemas/module-context-review-1.schema.json).
Keep ordered byte ranges and preserve unsupported material as unresolved.
Pass the private file as `--candidate`. Keep the preview and candidate private.
[Typed review proof](../../module-record-migration/SKILL.md#typed-context-candidate)

## Context record proposal

Add `--records` with `--candidate`. Read back the exact selector, offering,
source, and range digests. The proposed Terms and Decisions remain unadmitted.
[Context preview proof](../../module-record-migration/SKILL.md#module-context-conversion-preview)

## Context transition check

Use `migration check-context-transition` with the source, typed candidate, plan,
and separate owner-private destination. Bind the fresh proposal, exact destination
head, accepted decisions, and retained evidence. Check both roots are unchanged.
[Transition proof](../../module-record-migration/SKILL.md#context-transition-check)

## Gotchas

A complete Contract 9 structural audit can return overall `partial`. Read the
separate structural result and rule coverage before interpreting the exit code.
[Canonical audit proof](../../module-record-migration/SKILL.md#native-terms-and-decisions)

For copied Source Map readback, use the [Teaching journey](teaching.md) and
[copied reader proof](../../module-record-migration/SKILL.md#copied-source-map-readback).
Require same-generation readback and refusal of changed controls without fallback.

For missing workspace controls, use `module workspace stage` and
`module workspace apply` with the exact digest. Preserve custom controls and inspect
retained claims before reconciling an interrupted directory. A preview supplies
no migration authority. For approved YAML retirement, verify lineage and independent
backups, then compare mounted recovery and unchanged selected JSON. Repeat with a
fresh empty plan and require `current`.
[YAML retirement](../../module-yaml-retirement/SKILL.md)

## Archived Context qualification

Use the independently retained Context proposal digest and one detached selected
Definition. Verify both archived member bindings and the detached offering.
Keep the projection unadmitted. Use transition and publication separately for adoption.

```sh
bin/academic-os migration preview-context --archive-input "$aos_packet" \
  --input-sha256 "$aos_packet_sha" --release-sha256 "$aos_release_sha" \
  --acceptance-sha256 "$aos_acceptance_sha" --context-proposal-sha256 "$aos_proposal_sha" --json
node --test dist/test/migration/context-preview-cli.test.js
```

On the compiled fixture, require exact Terms and Decisions replay and unchanged
roots. Check refusals for a borrowed archive, changed Context, different offering,
and stale proposal.
