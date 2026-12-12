# Discovery, readiness and importer observations

Use `--help` and `capabilities index --json` to find action usage, effects, and mapped tests.
Look up `config validate`, `naming plan`, `module inspect`, `module validate`,
`offering readiness`, `imports status`, and `imports preflight`.

## Drive

Follow the parent skill's launch and doctor steps. Use synthetic importer roots.

```sh
bin/academic-os capabilities index --action 'capabilities verify' --json --log "$aos_proof/action.json"
bin/academic-os capabilities verify --workflow discovery --json --log "$aos_proof/discovery.json"
bin/academic-os capabilities verify --workflow imports --json --log "$aos_proof/imports.json"
```

Compare the focused lookup with its full-index entry. A prefix such as `capabilities`
must exit 2 with `invalid-arguments`. For changes to dispatch, stage selection, or freshness,
follow the [action lookup](../../capability-discovery/SKILL.md), [configuration](../../configuration/SKILL.md),
[naming](../../artifact-naming/SKILL.md),
[Discovery workflow](../../discovery-workflow/SKILL.md), or
[import receipt](../../import-receipts/SKILL.md) skill.

## Evidence

Read both Discovery stage results, including after a failure in the first stage.
For a read-only or preview claim, check the mapped fixture's unchanged-state assertions.
For selected Modules, confirm the exact control generation and the coverage reported by
the action. Structural validation does not qualify native bytes, academic evidence,
or mathematical correctness.

## Select local quality checks

Look up the current profiles with `capabilities index --json`.
Use `fast` for the basic development checks, `templates` for template fidelity,
`coverage` for rule or verification selection changes, and `full` for maintenance.
Follow the [publication boundary skill](../../repository-publication-boundary/SKILL.md)
after changing public file classification or distributed TeX paths.
Reuse earlier evidence only with matching source, selection, assertions, and platform.

## Gotchas

Configuration validation checks shape. Follow the owning action for containment,
cohort consistency, and credentials. Import receipts record producer observations.
Preflight needs explicit NTULearn configuration and a checkout root. Existing private
state must already be present. Preflight checks route agreement and does not run NTULearn.
Readiness uses local controls and recorded Task bindings. Verify provider access,
current attachments, and real Task freshness separately.
