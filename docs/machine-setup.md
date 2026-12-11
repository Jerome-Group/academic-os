# Setting up a machine

What a Mac needs before an agent working in a module folder can run the degree's work from it.
The mini is the exception: it runs the Operations server rather than reaching one, and its setup
is the Operations server section of `operator-guide.md`.

## Local CLI installation

From a dedicated checkout of the selected release, use Node 24 or newer and verified
external paths for the npm prefix, build and temporary files. Run the host storage launcher
before the following commands.

```sh
npm ci --ignore-scripts
npm run build
npm_config_prefix="$AOS_CLI_PREFIX" npm link --ignore-scripts
"$AOS_CLI_PREFIX/bin/academic-os" capabilities index --json
"$AOS_CLI_PREFIX/bin/academic-os" schema
```

Compare the installed index with `bin/academic-os capabilities index --json` from a
clean build of that same release. Use the resolved launcher from an unrelated working
directory. Verify exact lookups for `schema`, `repo-verify` and `repo-models` before
switching the user command to the new release. Retain the prior release and launcher
until the installed readback passes.

## The second-machine checklist

Two items. Nothing else travels — no Node, no clone of this repository, no credential file.

1. **Sign in to Tailscale**, so the machine joins the Tailnet the mini serves on.
2. **Register the Operations server once, at user scope.** Run this Codex command with the mini's
   MagicDNS name.

   ```sh
   codex mcp add academic-os --url "http://<mini-magicdns-name>:8765/mcp"
   ```

Refresh the client's tool catalog after connecting or upgrading.
`tasks_sync_capabilities` reports ordinary direct operations and optional exact-plan support.
Module calls name `semester` and `module`; Research calls name `research_project`.

Read the live register, select exact task IDs, then use create/change/complete with normal
arguments. No caller-authored plan, cloud policy or completion attestation is required for
routine changes. Titles, notes and date-only `do_date` updates reach Google and are read back;
confirm the returned task ID and register freshness. Verify the six tool names using isolated
fixtures before enabling writes. Real provider acceptance needs scoped authority.

Clock-time placement needs a supported authorized UI workflow and same-task saved-field readback.
An API date-only result proves no clock-time placement. Report unavailable timing separately from
successful ordinary Task changes. Explicit `tasks_apply_plan` workflows retain their own checks.

Reachability on the Tailnet is the whole of the authorisation, which is why there is no third
item: a machine signed in to Tailscale is one of the Owner's, and one that is not reaches nothing
[Historical Tailnet decision](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0011-tailnet-reachability-is-the-operations-server-authorisation.md).

## When the mini is unreachable

Before dispatch, an unreachable operation parks visibly. There is no offline queue or local
fallback. After dispatch, a lost response may conceal a provider mutation. Retain the response and any
known task ID, then read live state before a resend or replacement. For an explicit plan workflow,
retain its original plan and operation ID for reconciliation. It never treats lost connectivity as proof that nothing happened.

## Optional: make the machine teaching-capable

A machine that runs teaching sessions compiles the seeded LaTeX templates, which needs a full
TeX distribution:

1. Install **full MacTeX** — the templates use a stock full distribution's packages, and a
   minimal installation is the one that fails mid-session.
2. Confirm `latexmk` is on `PATH`:

   ```sh
   latexmk -version
   ```

A machine without it still runs teaching sessions: the session writes the `.tex`, parks the PDF,
and notes the parked PDF in the Learning record. The next session on a capable machine compiles
the stragglers when it opens the unit folder. Making a machine teaching-capable is this setup
step and never something an agent does mid-session.

## Optional: install the `/learn` skill

`/learn` starts a teaching session from any directory rather than only from the module folder.
What it is and what it may carry is
[ADR-0017](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0017-the-teaching-skill-routes-and-the-pinned-procedure-rules.md); this is the
install.

**It adds nothing to the checklist above.** The copied directory includes a read-only Source Map
reader that runs on macOS-provided JavaScript for Automation and Foundation. Runtime verification
used macOS 27.0 on arm64. Older macOS releases and Intel Macs remain unverified. Copy the whole
skill into the user's skills directory.

```sh
rsync -a "<clone>/skills/learn/" "<machine>:~/.agents/skills/learn/"
```

Updating it is the same command again — a copy has no `git pull`, so a skill edit reaches a machine
when someone sends it. A machine that holds the repository for other reasons may symlink
`skills/learn` into the user skills directory. The mini does this.

## Optional: install the `/cheatsheet` skill

`/cheatsheet <module code> <operation>` discovers one synced Module and yields to its pinned
Cheatsheet procedure ([ADR-0029](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0029-cheatsheet-releases-are-source-led-and-portable.md)).
Academic OS owns `skills/cheatsheet/`; distribution is an explicit directory copy. There is no
machine inventory, background installer or account-wide skill sync in this repository.

Inventory the configured destination machines and installed clients first; retain private host/path
identities outside this public repository. Current Codex and local Cursor support the shared
`~/.agents/skills/` user directory. Existing `.codex/skills/` installations remain a compatibility
surface. Update the paths actually in use and verify each client's discovery. A shared local directory does not establish cloud or remote-session discovery;
those sessions must discover the skill on their execution host.

Build/check the bundled runtime in the release checkout. The copied directory includes its helper, locked canonical authoring assets,
references and client metadata; execution needs Node 24 or later, but no repository clone or
Academic OS configuration on the target. Copy from the exact merged release:

```sh
rsync -an "<merged-clone>/skills/cheatsheet/" \
  "<machine>:~/.agents/skills/cheatsheet/"
rsync -a "<merged-clone>/skills/cheatsheet/" \
  "<machine>:~/.agents/skills/cheatsheet/"
```

Inspect every destination first. A symlink may lead into a checkout with unrelated local work;
copying through it would overwrite that checkout. Preserve its state, publish the bundle to stable
release storage and update the alias deliberately. Keep one authoritative bundle per host and
use aliases for compatibility clients. Preserve unrelated destination files.

Read back every shipped file's digest against the release checkout. Run the installed helper's
`schema` operation and `scripts/find-candidates.zsh <module code>`, then refresh the client's skill
catalog and verify the explicit-only Cheatsheet entry resolves to that installation. Run an isolated
synthetic release through the installed helper, including build, retained evidence and package
verification, with TeX and all executables advertised by `schema` available. A schema response alone
proves neither a complete runtime nor client discovery. Report an unreachable machine as pending
with its attempted command; a successful copy to another machine cannot establish its installation.

### Propagate procedure changes and preserve editable templates

After merge, run `pinned refresh` from the merged checkout using the private active-cohort
configuration; review the complete preview before `--apply`. It updates the pinned procedure and
other shared controls with checksum-verified backups/journals. Run one writer against the configured
mount, then read back the synced procedure digest on each reachable machine. Follow
[Drive safety](agents/safe-drive-testing.md) before mounted writes. The procedure governs a Module
only once that Module's pinned copy has arrived.

Before upgrading an existing Module, inspect its current and historical cheatsheet manifests and
construction provenance for every target path. Module-editable does not mean unreferenced: a
byte-identical old seed can be a digested source of a frozen release. Preserve such a path's exact
bytes. Hold its compatible template pair together, record the source binding and the adoption
exception, and verify that the existing release still audits. Do not change a frozen manifest's
fingerprints to make an upgrade pass. Preexisting incompatible historical bindings remain explicit.

Keep the complete new canonical authoring assets and logo as immutable assets from the same reviewed revision
in the host's release archive. New authoring uses the installed helper's `template --mode dense` or `--mode open-book` output,
which inlines the locked assets. Adopt the bundle as a whole and require `--template canonical`
for new/revised audit, verification and packaging. Stage provenance under the artifact's support home. It need not overwrite a path an older
release owns. Distributing the helper alone does not establish template adoption: read back both the
versioned assets and each Module's actual adopted or deliberately held pair.

The `.tex` files under `70 Learning/templates/` are module-editable. `pinned refresh` does not
upgrade them, and seeding preserves occupied files. For an existing Module, preserve the exact
current template and its digest, compare with the new seed and the previous seed version when known,
then merge the changed interface into a staged copy while retaining local customization. When the
baseline is unknown, review every difference rather than assuming the file is an unchanged seed.
Compile a synthetic derivative against the staged pair, inspect its rendered output and only then
replace the exact intended templates with recoverable originals retained. Verify final digests on
the configured mount and reachable replicas. Existing self-contained releases keep their own
preamble until a requested revision deliberately adopts the new interface.

## Optional: install the `/research-project` skill

`/research-project <project identity> [-- what to work on]` starts from any directory, discovers
one synced folder below `Modules/Research/`, and hands the work to that project's own router. It
does not replace `/learn`: `/learn` resolves a Module and always enters its Teaching workspace,
while a Research project selects among the routes its `AGENTS.md` currently declares. The split
is [ADR-0025](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0025-research-project-work-has-its-own-user-invoked-router.md).

Like `/learn`, the router installs as one directory. Copy it into the user's skills directory.

```sh
rsync -a "<clone>/skills/research-project/" "<machine>:~/.agents/skills/research-project/"
```

Updating it repeats that command. A machine that already holds the repository may symlink the
directory instead.

For Task recovery history, coverage inspection, approved recreation or interrupted restore, follow [Task recovery](task-recovery.md). Existing refresh and task-plan/1 clients establish snapshots through the same installed services; no additional job or credential is required.
