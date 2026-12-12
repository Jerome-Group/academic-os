# Teaching and cheatsheet releases

Use `learning materials` or `learning exercise --root <module-root> --target <block> --json`
for read-only source selection. Look up the cheatsheet CLI in the capability index.
The Owner invokes the `learn`, `cheatsheet`, and `research-project` routers.

## Drive

Check [folder conformance](../../folder-conformance/SKILL.md) for structural or rule changes.

Follow the parent skill's launch and doctor steps. Check `pdftocairo` separately
from capability health. Use the runtime tool search path or `ACADEMIC_OS_TOOL_PATH`.

```sh
npm run cheatsheet-runtime:check > "$aos_proof/teaching-runtime-check.txt" 2>&1
bin/academic-os capabilities verify --workflow teaching --json --log "$aos_proof/teaching.json"
```

Require the compiled suite and shipped cheatsheet journey to pass. For selected-record
exercise coverage, run `node --test dist/test/migration/selected-consumers.test.js`.
For copied `learn` runtime changes, run `npm run learn-runtime:check` and check that
the copied-reader tests ran on macOS. The selector-swap case exercises selected records.
[Copied Source Map proof](../../module-record-migration/SKILL.md#copied-source-map-readback)

## Evidence

Read selected material and notice digests, then compare the manifest bytes with the
review package. Preserve the TeX and PDF hashes, recorder, logs, XML, and renders.
Check the failed mutation and restored pass when changing review procedure.
[Cheatsheet review](../../cheatsheet-review/SKILL.md)

Distinguish missing sources from incomplete inventory. For canonical preparation,
require refusal after a bound source or selected control changes during collection.
[Learning-material availability](../../learning-material-availability/SKILL.md) ·
[Canonical preparation](../../module-record-migration/SKILL.md#canonical-cheatsheet-preparation)

## Gotchas

The synthetic release leaves semantic review `unreviewed`. For real review, read the
exact sources, inspect the mathematics against the issued question or proof claim,
and inspect every page and enlarged column at the frozen PDF hash.
Test installed rollout with per-host file hashes, finder and client catalog, and a
synthetic drive through the installed runtime. Preserve Module-editable TeX when
refreshing pinned procedures. Report platform or executable skips explicitly.
A router fixture does not exercise an interactive teaching session or real adoption.
