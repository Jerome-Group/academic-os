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

On the service host, validate the absolute private config with
`academic-os config validate --config "$config" --json`. Restrict network access to the Owner's
Tailnet. Refresh the client's tool catalog after connecting or upgrading. Exercise Module and
Research operations with isolated fixtures before enabling writes.

Read the live register using `semester` and `module` for a Module, or `research_project` for
Research. Use the ordinary create/change/complete arguments against the selected scope and
exact Task ID where applicable. Read back the provider ID and register freshness.

For initial scheduling, rescheduling, duration changes and actual-time matching during
`/finish`, control signed-in Chrome through computer use where the task began. The
Operations host can stay remote. Use the Mac mini only if the originating editor
is unavailable. Keep the same configured journal and receipt. Open the
Google Calendar Task editor for the intended account and list. Save, reopen the same
Task and verify both start and end, including on completed Tasks. Preserve manual edits,
completion and evidence of separate work intervals. Leave timing pending if sign-in,
the native editor or either endpoint cannot be verified. See the
[native clock procedure](../skills/finish/references/native-task-clock.md).

If the server is unreachable, preserve the parked request. A lost response after dispatch can
hide a saved change. Read the live list before retrying. Preserve the original fields and
occurrence ID for a direct create. If the Owner confirms the exact ID of an unknown create,
add the reconciliation evidence to the same create request. For an exact-plan operation,
retain the original plan and operation ID. [Task recovery](task-recovery.md)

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
rsync -a "$release/skills/finish/" "${machine}:~/.agents/skills/finish/"
```

- `/learn` uses macOS JavaScript for Automation to read the live Module's JSON Source Map.
- `/cheatsheet` needs Node 24 and carries its assets and helper. Run the installed helper's
  `schema`, test its finder and exercise an isolated release.
- `/research-project` resolves the exact synced folder and follows its router.
- `/finish` uses Node 24 for its bundled helpers and the installed CLI or Operations MCP for
  configured work. Check skill discovery and helper paths from the installed copy.
  Install Finish for authorized history audits, even when Learn or Research is installed separately.
  Verify the [installed history lookup](../skills/finish/references/history.md).

Check copied digests and refresh each client's skill catalog. For a remote execution host, check
its own installation. Preserve held paths and report unavailable hosts.

### Private history

For authorized engineering reviews choose one private collector outside
checkouts, synced folders and provider state. Use Python 3.11 or newer with
SQLite JSON functions on the collector, and Python 3.9 or newer on readers.
Readers need a zstd decoder for compressed sessions. Use the host's verified
external launcher. Create a new empty directory with mode 0700, then run
`academic-os repo-history --store "$dir" init`. Reuse that store across releases.

Save a private, owner-only ordinary file at `~/.config/academic-os/history.json`
or select it with `--fleet "$file"` before the subcommand. Here is a synthetic
single-profile example.

```json
{
  "version": 1,
  "store": "/external/private/history",
  "profiles": [
    {
      "profile": "study",
      "home": "/home/student/.codex",
      "via": "/external/private/bin/read-study"
    }
  ]
}
```

Use one stable name per machine, account and Codex home, including alternate
profiles. The optional executable receives the profile name, absolute remote
home and local path of the release's standalone reader. Use an approved
transport that validates the host, account, mount and release, streams the
reader to isolated Python with writes and network denied on the source,
forwards stdin and stdout unchanged and propagates the exit code. Omit
`via` for a trusted local reader launched under the appropriate host controls.
The default per-profile reader deadline is 300 seconds. Set `timeoutSeconds` on a
profile, or supply `refresh --timeout-seconds`, to use 1–3600 seconds. A timeout
ends the local reader group and rolls back that profile. Set a remote limit on
the transport if it can outlive the connection.
Keep credentials in the host's authentication facility. Never put them in this file.
Check every profile after installation with the
[private history journey](../.agents/skills/verify/features/evaluation-history.md).
Retain the directory privately under the owner's backup and deletion policy.
The history is an explicit engineering command and needs no scheduled job.

### Propagate procedure changes and preserve editable templates

Use [pinned refresh](operator-guide.md#pinned-refresh) from the approved release. Verify the
actual synced copies on each reachable host. Pinned refresh leaves Module-editable TeX intact.

Before changing a local template, inspect the Module's existing release and history manifests.
Preserve every digested template and compatible asset used by a frozen release. For other template
updates, retain originals, stage the merged local changes, compile a synthetic derivative and
read back the exact installed bytes. Use the supported helper template for new releases.

### Weekly chat import

Use a private `history` directory under Academic OS `stateRoot`. Set the fleet
store there. The collector reuses unchanged revisions and stores identical
message fragments once. It retains earlier revisions for pinned evaluations.
T3 reads completed visible messages from each server's `statev2.sqlite`.
The reader joins threads to project IDs and workspace roots. A project under
`Modules/<semester>/<module>` needs no separate chat subscription. Use
`repo-history list --all --scope "$semester/$module"` after the next import.
The private store records linked Codex IDs, fork parents, provider turns,
model, effort and usage when available. Match T3 native turn IDs to Codex
turns for missing settings. Missing counters stay unknown. Thread settings
describe the index snapshot and can differ from individual turns.
It skips unfinished messages, forwarded user inputs and messages over 256 KiB.
The receipt reports omissions. No chat text goes to the dashboard.

Create a private mode 0600 T3 file with version 1 and a `sources` array.
Each entry needs a unique `profile`, an absolute `home` containing the
database, and the host root `volumeUUID`. Add an `ssh` host alias for a
remote device. Use the verified launcher and Python 3.11 or newer on the Mini.

```sh
"$launcher" python3 -I -B scripts/sync-evaluation-history.py --fleet "$fleet" --t3-sources "$sources" --status "$stateRoot/history-sync-status.json"
"$launcher" python3 -I -B scripts/install-evaluation-history-launchd.py --launcher "$launcher" --fleet "$fleet" --t3-sources "$sources" --status "$stateRoot/history-sync-status.json" --dry-run
```

Remove `--dry-run` to install from a stable release. The job runs Thursdays
at 09:00 Singapore time. Each profile commits separately. Exit 2 means
at least one source or the collector needs attention. Check Chat history
on the dashboard and retry the first command. An unavailable source keeps
its last complete snapshot.
