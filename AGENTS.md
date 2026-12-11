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

Read the [local engineering guide](docs/engineering.md) for the first
runnable change, verification evidence, or template guard commands. Normal
product work starts in this checkout and uses its own tools and guidance.

## Repository-specific instructions

<!-- repository-specific:start -->
### What this repo is

The system one student runs a degree on: the folder and naming contract every module folder
follows, the teaching workspace that contract reserves room for, the tasks and the calendar of a
semester, and the data the `homepage` repository reads. Undergraduate now, shaped so postgraduate
work lands in the same place.

It holds the system and **not** the coursework the system organises. The module folders live on
the RAID0 and in Drive; this repository describes them. Keep coursework out of every commit.

- **Visibility:** public
- **Organisation:** [Jerome-Group](https://github.com/Jerome-Group)

### Poteto mode

Use Poteto mode by default for design, coding, refactoring, review, and verification.
Load the installed `pstack:poteto-mode` skill when available. Apply these rules in every harness.
Load the specific skill named by the task route when it applies.

- Define the outcome and how to verify it. For a migration, capture the baseline and prove each
  unit before advancing. Keep a decision trail for long work.
- Name the data shape and ownership before writing code. Keep the smallest change that fixes the
  cause. Use a runnable prototype to settle an uncertain design. Make repeatable work rerunnable.
- Write clear code and concise instructions. Resolve reversible choices within the approved scope.
  Get independent review of the exact change before opening its pull request.
- Exercise the real entry point and inspect its result. Retain empirical results and inspect
  rendered output when relevant. Report proof limits and unresolved discrepancies.
- Give every subsystem a dedicated formal skill, source bindings and a runnable suite with a
  deliberate failure control. Chart important flows, including those shared by several owners.
  Stateless properties can use executable checks. Each subsystem change maintains its agent CLI,
  feature map entry, real-entry journey and affected proof. Update affected models and charts,
  replay compiled cases and controls, refresh source bindings, and run the drift check.

See [repository work](docs/agents/repository-work.md) for the steps and verification commands.

### Getting it running

Use Node 24 or later. macOS builds also require Xcode Command Line Tools (`/usr/bin/xcrun clang`).
The built native inventory adapter needs no compiler at runtime; other platforms report native inventory unsupported.
Install dependencies with `npm ci`, then `npm run build`. Discover supported actions, effects,
prerequisites and verification through `bin/academic-os capabilities index --json`.
Use `npm run check` for the complete local check. The capability index owns action discovery.
The [feature map](.agents/skills/verify/feature-map.json) connects each feature to its verification
workflow and formal skills. Load [verify](.agents/skills/verify/SKILL.md) for runtime proof.

What you could not have guessed: `docs/module-folder-contract.md` is **normative**. A module
folder that disagrees with it is wrong, and a rule that is not in it is not a rule — so a change
to how folders are laid out is a change to that file, in the same pull request, and never a
convention that only lives in a session.

### Plan, change and land

Use [repository work](docs/agents/repository-work.md) to select the affected contract,
skill and proof. Record the expected outcome before editing. Keep GitHub issues for work that
benefits from a durable thread, including semester tasks and maintenance follow-up.

Inventory branches and worktrees before editing and at handoff. Give each an owner and purpose.
Inspect local changes, preserve unfinished work, and retire owned branches and worktrees after
protected-main delivery when no process depends on them. Follow the
[worktree procedure](docs/agents/repository-work.md#worktrees-and-local-changes).

Review the exact change independently, then open a pull request. Run the
[repository verification gate](docs/agents/capabilities.md) for the reviewed head and current
protected base. Squash through GitHub once the required status and applicable subsystem evidence
pass. Verify the landed tree and report the remaining proof limits.

Keep credentials out of every commit. If a credential was pushed, rotate it first, then repair
the history. Keep academic inputs and outputs in their own Module or Research project folders.
Review the publication boundary before force-adding any ignored file.

### Agent skills

#### `/learn`, the skill this repository authors

**A request to be taught a module's material is `/learn`, and never a session improvised here.**
It routes into that module's own pinned procedure and holds no rule of its own. Say so and let the
Owner invoke it — it fires by their hand alone, which is a decision rather than an oversight.

Start with the [Teaching workspace contract](docs/module-folder-contract.md#the-teaching-workspace) and `skills/learn/`.

#### `/research-project`, the Research-project router

`/research-project <project identity> [-- what to work on]` reaches one synced Research-project
folder from any directory, then yields to that folder's live router and procedures. It is separate
from `/learn`: Research projects select among several project routes rather than one Module
Teaching workspace. Use `skills/research-project/` and the [project folder contract](docs/research-project-folder-contract.md).

#### `/cheatsheet`, the source-led release router

`/cheatsheet` resolves a Module and preparation intent, or an explicit create, revise, audit,
verify or package-review operation. Its pinned `docs/40 Cheatsheet Procedure.md` owns conduct. The source is
`skills/cheatsheet/`. Use the [cheatsheet artifact contract](docs/module-folder-contract.md#cheatsheet-artifacts) for release boundaries.

#### Issues and academic tasks

Use the [issue tracker](docs/agents/issue-tracker.md) for semester tasks, maintenance findings,
or work that needs a shared record. Follow the procedure of an existing automation when it owns
a label or issue lifecycle.

#### Drive safety

**Drive writes and integration tests** — before work can create, move, rename, overwrite, trash or
delete anything in Drive, read `docs/agents/safe-drive-testing.md`. It owns test isolation,
exact-ID cleanup, interrupted-run reconciliation and the recovery boundary for real modules.

#### External operational storage

When installing a LaunchAgent on a designated external volume or moving private state, use
[`docs/agents/operational-storage.md`](docs/agents/operational-storage.md). Verify the mounted
volume identity and any disk-image backing before service startup.

### Repository notes

Keep language and durable decisions with the affected product contract, operator procedure or
verification journey. Use the [operator guide](docs/operator-guide.md) for Calendar,
Tasks, shelf operations and repair. Git history retains superseded rationale.


**The contract is an interface, not a description.** `ntulearn` writes into the folders
`docs/module-folder-contract.md` names, so renaming one there changes where an importer puts
files. Read that repository's destination handling before touching the universal structure.

**Academic folder paths are configuration.** Nothing here hardcodes a path into the Owner's work —
that path is precisely the thing being kept out of a public repository, so an automation that needs
one reads it from a file the ignore rules cover. The installed router skills are the exceptions:
`/learn` and `/research-project` run on machines that may hold nothing else of this system, so they
discover a folder and leave its private path in local configuration.

### Shared template baseline

The approved public starter tree is `729dccf5c9a108ab2c4fe4b2a9e1e2cefe592647`.
Follow the [repository verification gate](docs/agents/capabilities.md) for the first adoption
and ordinary changes.
<!-- repository-specific:end -->
