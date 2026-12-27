# Verify teaching PDFs

Use the installed Node 24+ verifier for trusted, locally authored teaching TeX.
Resolve the physical Module, personal workspace or Research root and a separate
verified mounted external scratch directory. Use the required host launcher.
Use TeX Live and Poppler for preparation. Publication uses Python 3.9 or newer.
The verifier finds `python3` on `ACADEMIC_OS_TOOL_PATH` when set, or on `PATH`.
On macOS, put `/Library/Developer/CommandLineTools/usr/bin` first on that
tool path to use the Command Line Tools `python3`. Publication was verified
with Python 3.9.6.
Use the specialized verifier for cheatsheets and deliverables with separate rules.

```sh
verifier="<learn-skill-directory>/scripts/verify-artifacts.mjs"
node "$verifier" check "$workspace" "$scratch" "$source1" "$source2"
```

Pass changed TeX sources. For a new revision of an existing PDF, give the revised
TeX an unused name under the workspace's naming rules before editing. The same
stem names the newly published PDF. Each candidate is compiled in private scratch,
using relative workspace inputs. Review the issued sources and mathematics,
warnings, extracted text, rendered pages and the full-size PDF at the reported
digest. A `review-only` candidate is retained for private inspection. External
inputs outside the selected workspace and verified TeX Live locations, or auxiliary
tools such as BibTeX, require the workspace's separate review and publication
procedure. Keep TeX when a needed tool is unavailable.

```sh
node "$verifier" publish --reviewed "$receipt"
node "$verifier" readback --reviewed "$receipt" "$source1"
```

After reviewing all candidates, publish the batch. For partial recovery, append
only the absolute TeX paths of prepared candidates you have reviewed. A failed
sibling stays pending and keeps its own diagnostic log. Publication
checks the exact sources, recorded inputs, PDF, extracted text and previews. It
creates each PDF at an unused name or confirms identical bytes already there.
Keep any different PDF and use an unused revision name for new work. After a
partial publication or an accidentally missing output, the same receipt can
create or confirm the exact reviewed bytes if its evidence still matches.

For unchanged work, use `readback` with the retained receipt for the whole batch
or the named TeX paths. It verifies the exact existing PDF, source, recorded
inputs and review evidence. It also checks literal local `\IfFileExists`
and `\InputIfFileExists` lookups and local names that can shadow recorded
packages. TeX can build paths dynamically. Run a fresh `check` when files
were added, removed or renamed, the search path or toolchain changed, or the
input set is uncertain. For an earlier receipt version, prepare a fresh review.
If a save overlaps publication, preserve any created file and compare its
bytes before retrying. Use a new revision name for changed work.

Keep the receipt, candidate PDF, extracted text and previews privately for
readback. Clear disposable build output when the retained evidence is verified.
