# Module and Research-project lifecycle

Use the index entries for `seed`, `audit`, and `pinned refresh`.
With an academic configuration and no explicit audit target, inspect the active cohort.
Select `--research-project` for Research work. For one Module cohort's pinned control,
preview `pinned refresh` with `--semester <id> --document AGENTS.md` and check its scope
before applying. Use the [pinned refresh skill](../../pinned-refresh/SKILL.md).

Check both seed paths. Each creates `AGENTS.md` as its only root instruction file.
For Modules, compare `module inspect --root "$module_root" --json` with
the four on-disk JSON digests after seed. Audit appends private observation
history and preserves the academic files. Before refresh, confirm local
instructions in the Profile and verify the original bytes in private recovery.

## Drive

Inspect the four JSON Module controls and 13 physical week directories under
`Media Gallery`. A Research project has five JSON controls, a version 4
Definition and no Module gallery.

Follow the parent launch and doctor steps. Use disposable mounted fixtures.

```sh
bin/academic-os capabilities verify --workflow recovery --json --log "$aos_proof/recovery.json"
```

On interruption, use explicit `--apply --resume` only for the exact owned seed plan
and claimed destination. Check that a failure saved before its outcome remains in
the journal through resume and repeated application. The same-host owner needs
reliable private SQLite locking.

## Drive inventory and audit comparison

The recovery workflow uses a synthetic Drive client. Verify that an incomplete,
malformed or cyclic page stops that folder with partial evidence. Run
`node --test dist/test/drive/*.test.js` after building to check folder
ancestor refusal, shortcut loops and independent mounted/API parity. Check that
shared paths reuse complete pagination, that a failed listing can be retried
through a later path, and that a new inventory reads the folder again. Compare
observations only for complete inventories with matching source and target and compatible rule sets.
A contract version change has a separate result. Repeat a mounted audit after a Drive API audit and verify
that the older mounted observation supplies the comparison. See the
[Drive model](../../drive-inventory/SKILL.md) and
[audit properties](../../audit-observations/SKILL.md).

## Evidence

Check preview versus publication and resumed readback. For pinned refresh, compare the
backed-up bytes, privately retained file and current copy. Confirm that edits through an
open descriptor reach the retained file after publication. A lost receipt leaves a hold.
A final cleanup warning counts the verified rewrite and names the retained file. Recheck
marker visibility before a fresh apply. An ordinary replay creates no new journal. The compiled
fixtures use disposable folders and fake providers.
Use the [seed ownership](../../seed-ownership/SKILL.md),
[Research seed intake](../../research-seed-intake/SKILL.md), and
[Research import binding](../../research-import-binding/SKILL.md) skills for changes
to those contracts. A structurally admitted mirror proves only local folder structure.

## Gotchas

Follow the
[Drive safety procedure](../../../../docs/agents/safe-drive-testing.md) before live
academic mutation. Check native mount, provider recovery, and the approved cohort
separately before claiming rollout.
