# Academic OS repository work

## Code and checks

Run `npm run format` for repository YAML and Biome inputs. Preserve YAML comments
and mapping order. For formatter changes, load the [YAML format skill](../../.agents/skills/yaml-format/SKILL.md).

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

## Research and prototypes

Keep primary-source research in [`docs/research/`](../research/), citing the sources used.
Record decisions with the affected contract or verification journey.
