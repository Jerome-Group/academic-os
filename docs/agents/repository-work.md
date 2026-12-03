# Repository work

Apply the [Poteto rules](../../AGENTS.md#poteto-mode) for design, implementation, refactoring,
review, and verification. Keep the Organisation's mirrored guidance and policies in force.
Use individual skills from the [Organisation skill reference](workflow.md) when they fit the task.

Read the relevant contract and ADRs, then use `capabilities index` to find the affected actions
and journeys. Trace the requested outcome into code, instructions and verification.

Work from an issue with checkable acceptance criteria. For uncertain or multi-session work,
preserve the decisions, evidence, scope and remaining questions in the issue or a linked plan.
Resolve routine implementation choices autonomously. Ask for a material unresolved decision or
missing authority with the concrete proposed result ready for review.

Use Poteto's playbook for the work. If the harness lacks the skill, apply the root rules directly.
Load `writing-for-agents` when changing agent instructions, skills, or seeded procedures.

Fix evidenced defects with a regression at the public seam. Independent review precedes the pull
request. Resolve findings, run required checks against the exact head, tick delivered issue
criteria and report drift under [`acceptance-criteria.md`](acceptance-criteria.md).
`CONTRIBUTING.md` owns issue, branch, pull-request and attribution requirements. Merge authority
comes from the Owner's current request.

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

- Deliver changes you have authority to make through the relevant issue and pull request.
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
3. Maintain a dedicated formal skill and source-bound statechart for the subsystem. Use pstack's
   create-formal-verification-skill and statechart to fill a gap. Model a concrete failure with
   explicit bounds and link the behavior to compiled probes. Register the owner under its feature.
4. Load the owning formal skill before changing the subsystem. Update the model and regenerate the
   chart when behavior changes. For every covered source change, replay compiled cases and
   deliberate failures, restore the pass, and refresh the source binding.

Run `node scripts/check-formal-bindings.mjs` to check ownership, charts and source bindings, then
run the affected compiled workflow and required [capability profiles](capabilities.md). Retain the
revision, outcomes and artifacts. Hosted Organisation conformance supplies separate policy evidence.

At context boundaries, preserve target identities, decisions, evidence and the next executable
step. Resume from that handoff rather than replaying completed work. An ordinary reply leaves the
objective active; a blocked step does not prevent independent authorized work.

Public primary-source research belongs in `docs/research/`, one cited file per question, through
an ordinary pull request. Private operational evidence stays outside the repository.
Throwaway prototypes stay on a linked `prototype/<name>` branch; merge their validated decision
rather than their experimental implementation.
