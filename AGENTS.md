# AGENTS.md — academic-os

> Canonical instruction file for AI agents (Claude Code and others) working in this repo.
> `CLAUDE.md` is a symlink to this file, so the two can never drift.

## What this repo is

The system one student runs a degree on: the folder and naming contract every module folder
follows, the teaching workspace that contract reserves room for, the tasks and the calendar of a
semester, and the data the `homepage` repository reads. Undergraduate now, shaped so postgraduate
work lands in the same place.

It holds the system and **not** the coursework the system organises. The module folders live on
the RAID0 and in Drive; this repository describes them and must never contain one — that is
`docs/adr/0002`, and it is the rule that has to hold on every commit rather than once.

- **Visibility:** public
- **Organisation:** [Jerome-Group](https://github.com/Jerome-Group)

## Poteto mode

Use Poteto mode by default for design, coding, refactoring, review, and verification.
Load the installed `pstack:poteto-mode` skill when available. Apply these rules in every harness.
Individual Pocock skills can support a specific task. Organisation-owned rules still apply.

- Define the outcome and how to verify it. For a migration, capture the baseline and prove each
  unit before advancing. Keep a decision trail for long work.
- Name the data shape and ownership before writing code. Keep the smallest change that fixes the
  cause. Use a runnable prototype to settle an uncertain design. Make repeatable work rerunnable.
- Write clear code and concise instructions. Resolve reversible choices within the approved scope.
  Get independent review of the exact change before opening its pull request.
- Exercise the real entry point and inspect its result. Retain empirical results and inspect
  rendered output when relevant. Report proof limits and unresolved discrepancies.
- Give every subsystem a dedicated formal verification skill and a source-bound statechart. Each
  pull request that adds or changes a subsystem maintains its agent CLI, feature map entry, and
  real-entry verification journey alongside its formal skill and statechart. Update the model and
  chart when behavior changes. Replay compiled cases and failure controls, refresh source
  bindings, and run the drift check.

See [repository work](docs/agents/repository-work.md) for the steps and verification commands.

## Getting it running

Use Node 24 or later. macOS builds also require Xcode Command Line Tools (`/usr/bin/xcrun clang`).
The built native inventory adapter needs no compiler at runtime; other platforms report native inventory unsupported.
Install dependencies with `npm ci`, then `npm run build`. Discover supported actions, effects,
prerequisites and verification through `node dist/src/cli.js capabilities index --json`.
Use `npm run check` for the complete local check. The capability index owns action discovery.
The [feature map](.agents/skills/verify/feature-map.json) connects each feature to its verification
workflow and formal skills. Load [verify](.agents/skills/verify/SKILL.md) for runtime proof.

What you could not have guessed: `docs/module-folder-contract.md` is **normative**. A module
folder that disagrees with it is wrong, and a rule that is not in it is not a rule — so a change
to how folders are laid out is a change to that file, in the same pull request, and never a
convention that only lives in a session.

## Conventions

- Default branch: `main`.
- Domain glossary lives in `CONTEXT.md`; decisions are recorded as ADRs in `docs/adr/`.
- Load the installed `writing-for-agents` skill when changing an agent-facing document,
  skill or seeded procedure. Resolve its location from the harness's skill catalog.
- Keep secrets out of the repo. **Never commit a token.** The conformance check scans every pull
  request for one, and it fires after the push — so a caught credential is burned: rotate it
  first, then clean up. The full response is in `CONTRIBUTING.md`.
- **Nothing academic is committed.** Lecture material, tutorials, notes, submissions and graded
  work stay in the module folders. The ignore rules in `.gitignore` refuse the file types that
  carry them; a file they refuse that genuinely belongs here is added with `git add -f`, and the
  pull request says why.

## Code standards

`CODING_STANDARDS.md` is the full version: the burden is on the code, not on docs — names,
placement and small cohesive units carry the *what*, and docs carry only the *why*. `MAP.md` is
required at the root and updated in the same pull request as any top-level change.

## How work flows

`CONTRIBUTING.md` here is the full version — the Organisation's, copied so it is a file an agent
can read. In short: an issue first, then a pull request; no commit lands on `main` directly.

Inventory worktrees before editing and account for every local change at handoff.
Follow the [worktree and checkout checks](docs/agents/repository-work.md#worktrees-and-local-changes).

**A change to this repository's files is finished when its pull request is open — not when the
commit exists.** Branch, commit, **push, and open the pull request**, without asking whether to;
nothing is merged by them. This outranks any instruction that stops earlier — a skill whose last
step is "commit your work" has described the middle of the job. It reaches file changes and
nothing else: a session that changes no file owes no pull request, and the only other thing that
stops you is the author saying, here, that they want the commit alone.

Before you stop, every acceptance criterion you satisfied is ticked on the issue and every one you
did not is left unticked and explained — `docs/agents/acceptance-criteria.md`.

## Commit & PR attribution

Every commit **you write**, and every pull-request body, ends with an `Assisted-by:` trailer —
plus a `Co-authored-by:` for a model whose vendor address is verified — as its **last,
contiguous** lines. Wrote it yourself? Then it is `Assisted-by: none`, never no trailer at all.
The commits GitHub writes are not yours either: the squash on `main` and the merge the **Update
branch** button makes are the platform's text, so the check skips a merge commit and is never run
over `main`. Both are argued in ADR-0040 and ADR-0041 **in the management hub**, whose numbering is
not this repository's. The full rule and the verified allowlist are in `CONTRIBUTING.md`; an
effort suffix is recorded only when one is explicitly set, and a mode (Ultracode) is never
recorded as one.

## Agent skills

### The route through the skills

Follow [repository work](docs/agents/repository-work.md) for Poteto in Academic OS.
The [Organisation skill reference](docs/agents/workflow.md) describes optional skill routes.

### `/learn`, the skill this repository authors

**A request to be taught a module's material is `/learn`, and never a session improvised here.**
It routes into that module's own pinned procedure and holds no rule of its own. Say so and let the
Owner invoke it — it fires by their hand alone, which is a decision rather than an oversight.

The source is `skills/learn/`, and editing it is `docs/adr/0017-…`'s business first.

### `/research-project`, the Research-project router

`/research-project <project identity> [-- what to work on]` reaches one synced Research-project
folder from any directory, then yields to that folder's live router and procedures. It is separate
from `/learn`: Research projects select among several project routes rather than one Module
Teaching workspace. The source is `skills/research-project/`; its boundary is `docs/adr/0025-…`.

### `/cheatsheet`, the source-led release router

`/cheatsheet` resolves a Module and preparation intent, or an explicit create, revise, audit,
verify or package-review operation. Its pinned `docs/40 Cheatsheet Procedure.md` owns conduct. The source is
`skills/cheatsheet/`; its boundary is `docs/adr/0029-…`.

### Issue tracker

GitHub Issues on this repository, via the `gh` CLI. `docs/agents/issue-tracker.md` carries the
operations, including wayfinding (`/wayfinder` falls back to local markdown without it).

This tracker is also the semester's task list, which is the one way it differs from the rest of
the Organisation's: an issue here may be a piece of academic work rather than a change to the
repository. Both kinds carry the same closed label set, and the difference shows in the body
rather than in a fourteenth label.

### Labels

Thirteen, and the set is closed — `docs/agents/triage-labels.md`. Every issue carries exactly one
state and one category. The hub's Terraform owns the set, so a label added here by hand is deleted
by the next apply and one removed by hand comes back.

### Acceptance criteria

Ticked on the issue, never falsely; what could not be done is a not-doing line in the pull-request
body, and the drift block has a fixed shape. See `docs/agents/acceptance-criteria.md`.

### Domain docs

Single-context: `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Dependency updates

Surfaced at both ends of any session that touches a pull request — `docs/agents/dependencies.md`.
Note its **first** merge condition: this repository auto-merges nothing until it opts in, and a
repository with no build has not earned that.

### Drive safety

**Drive writes and integration tests** — before work can create, move, rename, overwrite, trash or
delete anything in Drive, read `docs/agents/safe-drive-testing.md`. It owns test isolation,
exact-ID cleanup, interrupted-run reconciliation and the recovery boundary for real modules.

### External operational storage

When installing a LaunchAgent on a designated external volume or moving private state, use
[`docs/agents/operational-storage.md`](docs/agents/operational-storage.md). Verify the mounted
volume identity and any disk-image backing before service startup.

## Repository notes

**The contract is an interface, not a description.** `ntulearn` writes into the folders
`docs/module-folder-contract.md` names, so renaming one there changes where an importer puts
files. Read that repository's destination handling before touching the universal structure.

**Academic folder paths are configuration.** Nothing here hardcodes a path into the Owner's work —
that path is precisely the thing being kept out of a public repository, so an automation that needs
one reads it from a file the ignore rules cover. The installed router skills are the exceptions:
`/learn` and `/research-project` run on machines that may hold nothing else of this system, so they
discover a folder and write no path down. `docs/adr/0017-…` and `docs/adr/0025-…` argue each route.
