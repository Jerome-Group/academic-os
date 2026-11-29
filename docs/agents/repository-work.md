# Repository work

This repository owns the capability and outcome evidence below. The Organisation owns the
mirrored skill routes in [`workflow.md`](workflow.md).

Read `AGENTS.md`, the relevant contract and ADRs, then discover the supported surface through
`capabilities index`. Trace the requested outcome into code, instructions and verification.

Work from an issue with checkable acceptance criteria. For uncertain or multi-session work,
preserve the decisions, evidence, scope and remaining questions in the issue or a linked plan.
Resolve routine implementation choices autonomously. Ask for a material unresolved decision or
missing authority with the concrete proposed result ready for review.

Use installed engineering skills where their discipline improves the work. Their names and
availability vary by harness; an unavailable wrapper does not prevent authorized discovery,
implementation or verification. Agent-facing document changes load `writing-for-agents`.

Fix evidenced defects with a regression at the public seam. Independent review precedes the pull
request. Resolve findings, run required checks against the exact head, tick delivered issue
criteria and report drift under [`acceptance-criteria.md`](acceptance-criteria.md).
`CONTRIBUTING.md` owns issue, branch, pull-request and attribution requirements. Merge authority
comes from the Owner's current request.

## Subsystem verification

For every new or changed subsystem, deliver these together.

1. Keep the [agent CLI](capabilities.md) aligned with the shipped action. Record real inputs,
   prerequisites, effects and retained evidence in the capability index. Exercise its normal entry point.
2. Register the feature and workflow in the [feature map](../../.agents/skills/verify/feature-map.json).
   Extend the [verify skill](../../.agents/skills/verify/SKILL.md) and its feature instructions with
   the real journey, assertions and evidence limits. Use pstack's create or maintain verification
   skill. For rendered outputs, inspect the result as well as checking the underlying data.
3. Give each new subsystem its own source-bound formal skill and statechart. Use pstack's
   create-formal-verification-skill and statechart. Model a concrete failure with explicit bounds
   and link the behavior to compiled probes. Register the owner under its feature.
4. When touching an existing subsystem, check the owning formal skill first. Update the model and
   regenerate its chart when transitions change. For every covered source change, replay compiled
   cases and deliberate failures, restore the pass and refresh the source binding.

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
