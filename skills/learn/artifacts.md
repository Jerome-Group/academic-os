# Verify teaching PDFs

Use the installed Node 24+ verifier for changed, trusted, locally authored teaching
TeX. Resolve the physical Module, personal workspace or Research root and each
changed .tex path. Use TeX and Poppler on the current host. Use a verified mounted
external scratch directory outside that academic workspace and the required host
launcher. Follow the specialized procedure for cheatsheets and deliverables with
their own verification rules.

```sh
verifier="<learn-skill-directory>/scripts/verify-artifacts.mjs"
node "$verifier" check "$workspace" "$scratch" "$source1" "$source2"
```

Pass only changed sources. Each PDF is freshly compiled in private scratch,
with isolated build output and relative workspace inputs preserved. Read the JSON
for warnings, TeX logs, extracted text, page previews and exact PDF digests.
Fix failed builds, missing glyphs and visible defects before release. Verify the
mathematics against its sources and inspect rendered pages at the reported digest
and an appropriate scale. Check the candidate PDF at full scale when needed.
When tool prerequisites are missing, preserve the TeX and park the affected PDF.

After reviewing every prepared candidate in the batch, publish the exact inspected
bytes beside their TeX sources. The command checks the sources, recorded local
inputs, candidate PDFs and existing destinations. Read back the published digests.
An interrupted batch may have published some PDFs. Rerun the same receipt to
verify those bytes and finish the rest if the remaining inputs are current.

```sh
node "$verifier" publish --reviewed "$receipt"
```

Keep required review evidence privately. Clear disposable build output and previews
from that run after publication and readback.
