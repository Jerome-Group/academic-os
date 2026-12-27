# Repository pull-request verification

Use the [repository delivery procedure](../../../../docs/agents/capabilities.md) and
a clean checkout at the reviewed head. Select the exact protected base. Use the
external launcher and a fresh absolute private path outside the checkout.

## Drive

```sh
"$AOS_EXTERNAL_RUN" bin/academic-os repo-verify --base "$aos_base" --output "$aos_portable"
```

Read `report.json` and its named evidence at the retained paths. Check the head, base,
tree, protected template check, and expected outcomes.
Schema, shared runner, test helper and fixture changes require all formal owners.
If `host_runtime_required` lists cases, run the same command with `--host-runtime`
and a separate output path.
Match every required host case to its log. The host-only invocation supplies runtime
evidence and skips TLC.

If verification warns that a direct test title disappeared, review the file
and its named case in `repo-schema.json`. This advisory checks only literal
titles removed from a modified Node test file. Runtime logs remain decisive.
Failure reports identify the owner and any registered cases without exactly
one passing result.

## Protected delivery

Use `repo-verify --land` with the exact PR, head, base, and required report paths
defined by the [delivery procedure](../../../../docs/agents/capabilities.md).
Preflight checks live GitHub coordinates. Use `--apply` only for the explicit protected
squash decision. Read back the resulting tree and sole parent. Record verification
and squash timing separately, and check the installed command when deployment applies.

## Gotchas

Use `--template-tree TREE` on first adoption or a separately approved baseline
change. In a disposable fixture, check that shared-text edits and a missing engineering
guide refuse while repository-section edits pass. After adoption, repeat against the
protected-base guard without a separate seed checkout.
Use the [formal skill](../../local-verification/SKILL.md) for the model and named
failure controls.
