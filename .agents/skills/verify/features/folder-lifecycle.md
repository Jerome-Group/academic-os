# Module and Research-project lifecycle

Use the index entries for `seed`, `audit`, `repair`, and `pinned refresh`.
With an academic configuration and no explicit audit target, inspect the active cohort.
Select `--research-project` for Research work. For one Module cohort's pinned control,
preview `pinned refresh` with `--semester <id> --document AGENTS.md` and check its scope
before applying. Use the [pinned refresh skill](../../pinned-refresh/SKILL.md).

Check both seed paths. Each creates `AGENTS.md` as its only root instruction file.
Audit reports retired instructions without changing them. Before refresh, confirm local
instructions in the Profile and verify the original bytes in private recovery.

## Drive

Follow the parent launch and doctor steps. Use disposable mounted fixtures. For the
late-authority and moved-recovery-parent cases, set
`ACADEMIC_OS_REPAIR_FIXTURE_SNAPSHOT_TMPDIR` to approved private fixture storage on
a separate volume.

```sh
bin/academic-os capabilities verify --workflow recovery --json --log "$aos_proof/recovery.json"
```

Allow up to 20 minutes. Check the result for skips in the two repair cases above.
On interruption, use explicit `--apply --resume` only for the exact owned seed plan
and claimed destination. The same-host owner needs reliable private SQLite locking.

## Drive inventory and audit comparison

The recovery workflow uses a synthetic Drive client. Verify that an incomplete,
malformed or cyclic page stops that folder with partial evidence. Compare
observations only across compatible rule sets and contract versions. Earlier rule sets
produce `incompatible-history`. See the
[Drive model](../../drive-inventory/SKILL.md) and
[audit properties](../../audit-observations/SKILL.md).

## Evidence

Check preview versus publication and resumed readback. For pinned refresh, compare the
backed-up bytes and current copy. For repair authority refusal, require zero provider
mutations. The compiled fixtures use fake providers.
Use the [seed ownership](../../seed-ownership/SKILL.md),
[Research seed intake](../../research-seed-intake/SKILL.md), and
[Research import binding](../../research-import-binding/SKILL.md) skills for changes
to those contracts. A structurally admitted mirror proves only local folder structure.

## Gotchas

Repair preview requires an existing absolute snapshot root outside Drive, private
state, and the repository. Live byte recovery requires separate storage, exact IDs,
verified backups, and configured credentials. Follow the
[Drive safety procedure](../../../../docs/agents/safe-drive-testing.md) before live
academic mutation. Check native mount, provider recovery, and the approved cohort
separately before claiming rollout.
