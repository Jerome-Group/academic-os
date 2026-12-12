# Setting up a machine

Install the CLI on a host that runs local operations. For remote Tasks alone, connect to
[the Operations server](operator-guide.md#operations-server).

## Local CLI installation

Use Node 24 or later from a dedicated release checkout. Verify external storage for the npm prefix,
dependencies, build and temporary files. Run the host storage launcher before these commands:

```sh
npm ci --ignore-scripts
npm run build
npm_config_prefix="$AOS_CLI_PREFIX" npm link --ignore-scripts
"$AOS_CLI_PREFIX/bin/academic-os" capabilities index --json
```

Compare the installed index with `bin/academic-os capabilities index --json` from the same release.
Test the installed launcher from an unrelated working directory. Keep the prior launcher and
release until readback passes.

## The second-machine checklist

Join the Owner's Tailscale network and add the resident service at user scope:

```sh
codex mcp add academic-os --url "http://${mini_magicdns}:8765/mcp"
```

Refresh the client's tool catalog after connecting or upgrading. Read the live register using
`semester` and `module` for a Module, or `research_project` for Research. Select exact Task
IDs and use the ordinary create/change/complete arguments. No caller-authored plan is needed
for these calls. Read back the ID and register freshness. Confirm date-only changes through the
register. Clock-time changes need authorized native UI delegation and saved-field readback.
Exercise Module and Research operations with isolated fixtures before enabling writes.
Restrict network access to the Owner's Tailnet.

If the server is unreachable, preserve the parked request. A lost response after dispatch can
hide a saved change. Read the live list before resending. For an exact-plan operation, retain
the original plan and operation ID. [Task recovery](task-recovery.md)

## Teaching tools

Install full MacTeX on hosts that render teaching artifacts and confirm `latexmk -version`.
If the compiler is unavailable, retain the reviewed source and name the pending PDF in the record.
For cheatsheets, also install the prerequisites reported by the bundled helper's `schema` command.

## Optional: install the skills

Copy each required directory from the selected release to the user's skill directory.
Inspect destinations first, especially symlinks into checkouts, and preserve unrelated work.

```sh
rsync -a "$release/skills/learn/" "${machine}:~/.agents/skills/learn/"
rsync -a "$release/skills/cheatsheet/" "${machine}:~/.agents/skills/cheatsheet/"
rsync -a "$release/skills/research-project/" "${machine}:~/.agents/skills/research-project/"
```

- `/learn` uses macOS JavaScript for Automation to read the live Module's JSON Source Map.
- `/cheatsheet` needs Node 24 and carries its assets and helper. Run the installed helper's
  `schema`, test its finder and exercise an isolated release.
- `/research-project` resolves the exact synced folder and follows its router.

Check copied digests and refresh each client's skill catalog. For a remote execution host, check
its own installation. Preserve held paths and report unavailable hosts.

### Propagate procedure changes and preserve editable templates

Use [pinned refresh](operator-guide.md#pinned-refresh) from the approved release. Verify the
actual synced copies on each reachable host. Pinned refresh leaves Module-editable TeX intact.

Before changing a local template, inspect the Module's existing release and history manifests.
Preserve every digested template and compatible asset used by a frozen release. For other template
updates, retain originals, stage the merged local changes, compile a synthetic derivative and
read back the exact installed bytes. Use the supported helper template for new releases.
