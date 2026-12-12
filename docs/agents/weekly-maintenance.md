# Repository maintenance

The scheduled repository job covers authorized public repository work. Keep private academic
state and diagnostics outside issues, PRs and Git. [Repository work](repository-work.md)

The independent weekly model run starts from protected main and reads current issues, PRs and
checks. Reuse an originating issue for a bounded fix. Follow the ordinary protected review and
squash process. Read back the merged tree and verify the installed result where applicable.
Use private receipts for intermediate context. Use the Codex task for an Owner decision that
changes scope, introduces material risk or needs new authority. Verify the installed schedule
and the on-demand route independently. Configure failed-run notifications for that automation.

## Repository diagnostics

Run on the maintenance host with its private config and verified external storage:

```sh
academic-os routine repository-status --config "$config" --json
academic-os routine repository-repair --config "$config" --check-only --json
```

For an authorized repair run, use the same command without `--check-only`. Use a dedicated
checkout through `routine.repositoryCheckout` and absolute `routine.codexPath` and
`routine.ghPath` in the private config. Confirm the configured tools, account and checkout.
The controller's repair scope is public code and tests. Route security, dependencies, workflows,
contracts and controller changes through ordinary reviewed work.

Before restarting an interrupted mutation, inspect its private receipt, exact branch, PR and
merged state. Keep unknown outcomes and locks for reconciliation. A successful provider response
and verified local rollout are separate checks.
