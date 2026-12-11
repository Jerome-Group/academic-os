# Working in this repository

Use `pstack:poteto-mode` for engineering. Find the installed skill by name in
your agent's skill catalog and invoke it through the host's skill interface.
Read the repository's own entry points before editing. Define the user
outcome, the smallest change that delivers it, and an observable check. Own
routine decisions within the request. Ask the owner about product direction,
material risk, or major gaps. Prototype an uncertain choice when an
observable result can settle it. Use `pstack:architect` for consequential
interfaces, `pstack:figure-it-out` for multi-stage migrations, and Poteto's
bug-fix playbook for hard regressions.

## Start and close out

At task start and closeout, account for dirty or diverged checkouts, local and
remote branches, and open PRs. Keep one branch per active PR, with an owner
and purpose. Isolate dirty or diverged work and preserve unique work and
evidence with a verified recovery point. Then fetch and prune remote refs and
fast-forward clean main to the protected base. Check job and service
dependencies before retiring branches or checkouts. Verify branch deletion
locally and on GitHub and sync main after delivery. Record exceptions. Use
verified external storage where the host requires it and keep credentials and
private data out of Git.

## Put rules in code

Make the safe operation the easy call. Express ownership and boundaries in
the API, types, directory structure, or dependency rules. When a mistake
repeats, fix its cause, add an actionable lint, test, or executable constraint,
and remove the workaround agents could copy. Reproduce failures through normal
entry points and repair any verifier that missed them. Give temporary
mitigations an owner and a removal condition. Keep prose for intent,
operation, and decisions that require judgment.

Issues, specs and ADRs are optional for authorized engineering. Use
`pstack:no-prose` when substantially revising guidance. Encode repeatable
constraints first and prune only where matched behavior checks justify it.

Update README when described behavior changes. During dependency upkeep,
group and cap routine Dependabot updates, prioritize security fixes, and run
the checks relevant to the affected dependency or workflow.

## Give agents a way to verify

This repository owns its runnable driver, feature map, skills, checks and
pass criteria. Read its discoverable verify skill and the relevant feature
entry before changing a journey. When the first runnable path exists, add
or repair the agent CLI, feature map and verify skill together. The CLI must
start, inspect, drive and verify real behavior with isolated state. The map
names the entry point, intended outcome and evidence. Use
`pstack:create-verification-skill` for missing coverage and
`pstack:maintain-verification-skill` when a journey changes. Keep the underlying
repo commands callable locally without Pstack or another repository.
Version the schema, profile, coverage, proof format and capability pointers
in this repository.

Give each real subsystem a dedicated formal skill, source bindings, a
runnable suite and a named negative control that fails for the expected
reason. Use `pstack:create-formal-verification-skill` to add missing coverage
and `pstack:maintain-formal-verification-skill` when covered code changes.
Chart important user and internal flows, including flows across subsystems.
Use `pstack:statechart` to compare chart transitions with the executed model and
real behavior. Replay normal, failure, and recovery cases through the product
entry point. Record bounds, source identity, counterexamples, unreplayed edges,
and environment limits. Use runtime evidence suited to the claim. Keep
model, fixture and live evidence distinct.
Use a lightweight profile only with the owner's explicit decision.

## Review, land and check delivery

Review the change and its verification at the exact PR head and protected
base. Open a focused PR with the reason and evidence. Run local verification,
confirm the required checks on those same coordinates, and resolve review
comments. Make an explicit protected squash decision. Read back the merged
commit and tree, and exercise the deployed or installed result where it
applies. Record verification and merge timings separately. Report what's
observed and any blocked checks. Close out the checkout after preserving
evidence and verified recovery.

## Keep the template baseline

Use the template versions of AGENTS.md, CODE_OF_CONDUCT.md, CONTRIBUTING.md
and SECURITY.md. Keep their complete shared text and put repo-specific
instructions only inside the section each file designates. Preserve the
repo's recorded LICENSE choice, including absence before a choice.
Run the template guard using protected-base code and bytes. Review shared
baseline and license changes explicitly before applying them.

During adoption, start a fresh AGENTS.md by copying the complete approved
template file verbatim. Read the old AGENTS.md only to extract every
instruction genuinely specific to this repository. Add those instructions
only inside the copy's existing repository-specific section. Review agent
instruction files at every level and their linked guides. Delete inherited
common rules from local content.

Read the [local engineering guide](docs/engineering.md) for the first
runnable change, verification evidence, or template guard commands. Normal
product work starts in this checkout and uses its own tools and guidance.

## Repository-specific instructions

<!-- repository-specific:start -->
### Academic files and publication

Academic OS is a public Jerome-Group repository. It owns the Module and Research
folder contracts, Teaching workspaces, Tasks, Calendar, and the data
`homepage` reads. The folder contracts serve undergraduate work and make
room for postgraduate use. Keep academic inputs and outputs in their owning
Module or Research folder on RAID0 or Drive. Keep coursework and provider
state outside Git. Use ignored local configuration for academic paths. The installed `/learn` and
`/research-project` routers discover folders and store the path locally.
Read the [publication boundary](.agents/skills/repository-publication-boundary/SKILL.md)
before force-adding ignored files.

[`docs/module-folder-contract.md`](docs/module-folder-contract.md) is normative
for Module layouts. The [Research folder contract](docs/research-project-folder-contract.md)
owns Research layouts. NTULearn writes to Module paths. Before renaming a path in
the contract, check NTULearn's destination handling and update the Module
contract with the implementation.

### Build and verify

Run `npm ci`, then `npm run build` with Node 24 or later. macOS native
builds need Xcode Command Line Tools (`/usr/bin/xcrun clang`). The compiled
inventory adapter runs without the compiler. Other platforms report native
inventory unsupported.

Use `bin/academic-os capabilities index --json` for action IDs, prerequisites,
effects and evidence. Run `npm run check` for the full local quality profile.
Use the [feature map](.agents/skills/verify/feature-map.json)
and [verify skill](.agents/skills/verify/SKILL.md) for the owning journey.
[Repository work](docs/agents/repository-work.md) covers local code rules,
disposable build roots and binding checks. The [delivery gate](docs/agents/capabilities.md)
documents `repo-verify` and protected squash. [`repo-schema.json`](repo-schema.json)
records the approved public template tree.

### Owner routes

The Owner invokes `/learn`, `/research-project` and `/cheatsheet`.

- **Teach a Module** through `/learn`. Follow that
  Module’s pinned Teaching procedure via [`skills/learn/`](skills/learn/)
  and the [Teaching workspace contract](docs/module-folder-contract.md#the-teaching-workspace).
- **Work on a Research project** through `/research-project <project identity> [-- what to work on]`.
  [`skills/research-project/`](skills/research-project/) resolves the synced
  project and hands off to its live router. Follow the [Research folder contract](docs/research-project-folder-contract.md).
- **Prepare or review a cheatsheet** through [`/cheatsheet`](skills/cheatsheet/).
  Its selected Module’s `docs/40 Cheatsheet Procedure.md` owns create, revise,
  audit, verify and package review. The [artifact contract](docs/module-folder-contract.md#cheatsheet-artifacts)
  defines release boundaries.
- **Manage semester or maintenance issues** through the [Academic OS issue
  tracker procedure](docs/agents/issue-tracker.md). Follow the existing
  automation’s procedure for labels and lifecycle it owns.
- **Run Calendar, Tasks, Textbook Shelf or repair** through the [operator
  guide](docs/operator-guide.md).
- **Write to Drive or run a Drive integration test** only after reading the
  [Drive safety procedure](docs/agents/safe-drive-testing.md). It owns fixture
  isolation, exact-ID cleanup, interrupted-run reconciliation and Module
  recovery boundaries.
- **Install a LaunchAgent on external storage or move private state** through
  the [storage procedure](docs/agents/operational-storage.md). Verify the
  mounted volume and disk-image backing before service startup.
<!-- repository-specific:end -->
