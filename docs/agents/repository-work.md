# Repository work

Apply [Poteto mode](../../AGENTS.md#poteto-mode). Start from the relevant product contract
and use `capabilities index` to find the actions and verification journeys. For uncertain or
multi-session work, preserve the outcome, decisions, scope and evidence in the pull request,
a private checkpoint or an issue.

Load `pstack:architect` for consequential interface, state or ownership choices.
Load the installed `mattpocock-skills:diagnosing-bugs` to isolate a defect before editing.
Load the installed `writing-for-agents` when editing agent instructions or seeded procedures.

Fix evidenced defects with a regression at the public seam. Review the exact change
independently, then run the [repository verification gate](capabilities.md) and the affected
journeys. Use GitHub squash against protected main after required evidence passes. Read back
the merged tree. Record issues and follow-up when they clarify the work.

## Code and checks

Use predictable paths, small cohesive units, explicit dependencies and small public interfaces.
Explain persistent constraints near their owners. Use Biome and TypeScript for formatting, lint
and type checks. Run `npm run format` to format repository YAML and Biome inputs. Keep existing
YAML comments and mapping order. Load the [YAML format skill](../../.agents/skills/yaml-format/SKILL.md)
for formatter changes.

Keep pure conformance logic separate from filesystem and provider adapters. Use Node tests at
public seams, including the compiled CLI, synthetic mounted fixtures and shipped document
contracts. Turn repeatable mistakes into focused checks or clearer diagnostics. Keep required
verification local, bounded, and actionable. This repository owns its checks, result validation,

runner and evidence. The repo-owned squash route reads current GitHub protection and verifies
the retained reports. A change to a product check is delivered entirely in this repository.

## Worktrees and local changes

Before editing or resuming, run `git worktree list --porcelain`. Run
`git status --short --branch --untracked-files=all` in the starting checkout and each worktree
you intend to use. Check related worktrees for overlapping work before choosing a checkout.
Use a dedicated worktree for your changes unless the Owner selects a checkout for edits.

Record each worktree you use in the private task checkpoint. Include its absolute path, branch or
detached HEAD, base, current HEAD, issue or purpose, owner, and status. Update the record when
a worktree changes head or owner, and when you add, reuse, hand off, or remove it.

Inspect the diff, branch, and linked work to determine the intent of staged, unstaged, and
untracked files. Give each change an outcome.

- Deliver changes you have authority to make through a pull request.
- Remove disposable files you created by exact path. Keep private evidence in approved storage
  outside the checkout.
- Preserve changes outside your authority, including work another agent owns. If you cannot
  establish intent or authority, record the exact paths, what you found, and the decision still
  needed. Escalate only when the decision prevents necessary work.

At handoff, rerun both Git checks and compare with the starting record. A completed worktree
you own has empty `git status --porcelain --untracked-files=all` output. Record each preserved
change or parked worktree with its owner or ownership question and next action. Check any ignored
scratch and recovery locations you used or encountered.

Before removing a worktree, use `git status --short --ignored=matching --untracked-files=normal`
to find ignored files and directories. Inspect scratch and recovery locations and account for
managed build and dependency output by directory. Keep the checkout if any contents still need
preservation. Remove an owned worktree once its result is durably retained, its remaining files
are disposable, and its processes have ended.

## Subsystem verification

For every new or changed subsystem, deliver these together.

1. Keep the [agent CLI](capabilities.md) aligned with the shipped action. Record real inputs,
   prerequisites, effects and retained evidence in the capability index. Exercise its normal entry point.
2. Register the feature and workflow in the [feature map](../../.agents/skills/verify/feature-map.json).
   Extend the [verify skill](../../.agents/skills/verify/SKILL.md) and its feature instructions with
   the real journey, assertions and evidence limits. Use pstack's create or maintain verification
   skill. For rendered outputs, inspect the result as well as checking the underlying data.
3. Maintain a dedicated formal skill and source-bound runnable suite for the subsystem. Model a
   concrete failure with explicit bounds and link it to compiled probes. Chart important flows and
   reference a shared flow chart from each owner when it applies. A stateless property can use
   executable positive and negative cases. Register the owner under its feature.
4. Load the owning formal skill before changing the subsystem. Update the affected proof and
   regenerate any changed flow chart. For every covered source change, replay compiled cases and
   deliberate failures, restore the pass, and refresh the source binding.

Run `node scripts/check-formal-bindings.mjs` to check ownership, charts and source bindings, then
run the affected compiled workflow and required [capability profiles](capabilities.md). Retain the
revision, outcomes and artifacts. Use the exact-head reports at squash preflight.

At context boundaries, preserve target identities, decisions, evidence and the next executable
step. Resume from that handoff rather than replaying completed work. An ordinary reply leaves the
objective active; a blocked step does not prevent independent authorized work.

Public primary-source research belongs in `docs/research/`, one cited file per question, through
an ordinary pull request. Private operational evidence stays outside the repository.
Throwaway prototypes stay on a linked `prototype/<name>` branch; merge their validated decision
rather than their experimental implementation.
