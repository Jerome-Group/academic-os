# Academic OS repository work

## Code and checks

Run `npm run format` for repository YAML and Biome inputs. Preserve YAML comments
and mapping order. For formatter changes, load the [YAML format skill](../../.agents/skills/yaml-format/SKILL.md).

Keep `src/conformance/` independent of filesystem and provider adapters.
Drive boundary changes through the compiled CLI and isolated mounted fixtures.
For changes to the Module or Research document rules, check the linked rule
evidence in [capability checks](capabilities.md).

## Worktrees and local changes

Before retiring an Academic OS worktree, run
`git status --short --ignored=matching --untracked-files=normal` in that worktree.
Account for `dist/`, `node_modules/`, and ignored private configuration and scratch
paths. A running Operations service or LaunchAgent may use a separate checkout
or installed release. Read its actual release path and the
[operational storage procedure](operational-storage.md) before removing any
checkout or artifact it may depend on. Keep recoverable private evidence
on verified external storage.

## Subsystem verification

Use the [feature map](../../.agents/skills/verify/feature-map.json) to locate the
journey and formal owner. Register the owner and required cases in
[`repo-schema.json`](../../repo-schema.json). Register additional TLC cases
in [`repo-model-cases.json`](../../repo-model-cases.json).
Run `node scripts/check-formal-bindings.mjs`, the mapped journey and
[the delivery gate](capabilities.md). Use the
[stateless property registration](capabilities.md#stateless-properties) for a
property that has no flow. Keep existing important-flow charts and their
source bindings.

## Research and prototypes

Keep primary-source research in [`docs/research/`](../research/), one cited
file per question. Use a linked `prototype/<name>` branch for disposable
Academic OS prototypes. Record the resulting decision with the affected
contract or verification journey.
