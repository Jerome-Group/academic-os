# Native artifact migration plan

Use `migration plan-native-artifacts --input <private-json> --source-sha256 <digest> --destination-sha256 <digest> --json`.
It reads one bounded UTF-8 JSON packet and produces canonical JSON on stdout. Exit two returns a
refusal. The command takes no Module or destination path.

Use a version 1 or 2 packet with `source`, `destination` and `naming`.

- `source` contains `rootId`, the SHA-256 fields `admissionSha256`, `receiptSha256`,
  `manifestSha256` and `preservationPolicySha256`, and a complete `members` array.
  A member carries `kind` and raw relative `pathHex`. Use the empty path for the root directory.
  A `regular` member also carries `byteLength` and `byteSha256`. Set `manifestSha256` to the
  canonical SHA-256 of the complete `members` array sorted by raw path. The compiler checks it
  independently of the enclosing source observation digest.
- `destination` contains a different `rootId`, `headSha256` (null before publication), and
  `occupiedPaths` using the naming request's path and kind shape. Include the directory ancestors of nested paths.
- `naming` is an existing naming request. Include the same observed occupancy and one accepted
  artifact per regular member assigned to naming. Use `source:<sha256>` where the digest names the canonical member record
  and supply its exact UTF-8 basename in `source.filename`.

Version 1 assigns every regular member to naming. Version 2 also requires a `retain` array.
Each entry names a regular member by its exact `pathHex` and supplies nonempty `evidence` strings.
Use `reserved-control` for Module controls and the private control namespace. The plan records
their archive disposition without a target Module path. Use `mount-artifact` for the exact
Finder basename `Icon\r` with the empty data-fork digest. Use the same explicit disposition for
a verified `.DS_Store` desktop metadata file with a nonempty data fork of at least eight bytes.
Verify the historical desktop format against the donor independently. The compiler can check
the exact basename, length and bound digest. It emits `archive-mount-artifact`, which retains
the member and evidence without a target Module path. The native receipt and manifest retain
the complete original data and metadata. Private control paths still use their reserved-control
disposition.
Use `unchanged-material` for a
non-artifact file that should keep its exact relative path. Planned retained files and their
parent directories participate in naming collisions. Keep source directories, including empty
ones, in the source observation. The plan preserves their directory evidence. Version 2 requires
safe UTF-8 paths with consistent separators after normalization for all directories and ordinary
files. The exact empty Finder Icon marker is the path exception. Fixed control files and governed
directories must have their expected kind in both observations.

Pass SHA-256 digests of independently retained canonical source and destination objects. Sort
source members by raw path and occupancy by UTF-8 path before hashing. Canonical JSON sorts
object keys by UTF-8 bytes and has no trailing LF for hashing. The plan's own digest uses the same
encoding. Keep the observations, classification evidence and packet private.

The planner projects directories and regular files. Version 1 requires UTF-8 regular basenames.
Both versions require at least one regular file and take at most 2,048 source members and 2,048
observed destination paths. A digest binds an observation supplied to the compiler.
The result carries unadmitted authority. The owner must later link the projection to the native receipt and raw manifest. Use the [native artifact plan skill](../../native-artifact-plan/SKILL.md)
to drive the compiled CLI fixture and bounded gate model.

## Historical controller projection

Use the separate `migration project-historical-controllers` action with an independently
sealed private packet. Set `schemaVersion` to 1. Set `planInputBase64`, `receiptBase64` and
`identityBase64` to the exact bytes of the archived version 2 planner input, native receipt
and JSON Module identity. Set `acceptanceRecordBase64` to the complete archived version 3
acceptance record without its ledger envelope. Set `sourceSha256`, `destinationSha256` and `planSha256` to the
approved observation and compiled plan digests. Set `controllers` to an object with
`definition`, `profile` and `curation` keys and base64 file bytes. Keep input and output private.

Supply the independently retained acceptance record SHA-256, the sealed packet SHA-256 and
the built publication release SHA-256. Verify the
`unadmitted` outcome, exact source and release bindings, repeated output, unchanged
inputs, and zero effects. Curation rows await source and artifact custody. Shared
preferences use an independent binding. Run the compiled historical controller CLI
fixture for stale packet, stale release, symlink and missing custody refusals.
The projection checks archived paths for equivalent selector or Definition names.
Profile expansion and the complete response use the existing 8 MiB publication limit.

## Historical shared Preferences

Call `migration project-historical-preferences` with the same sealed archive packet fields.
Use `pinBase64` for the exact archived shared Preferences bytes and omit `controllers`.
Supply `--governing-pin-sha256` from the independently checked protected seed template.
The command checks the governing pin and the absence of an equivalent local overlay path
in the accepted archive.

Check the SHA-256 bundle version, unknown historical observation date, and two logical
dependencies at one content-addressed path. Compare repeated output byte for byte, then
verify the archived inputs and governing pin again. Keep the private projection unadmitted.

### Joined archive evidence

Add `--governing-pin-sha256 <digest>` to `migration project-historical-controllers`
and add `pinBase64` to the same sealed archive packet. The command reads the governing
seed template before and after the projection. Both projections must agree on the
exact accepted lineage, Module identity and runtime release.

Read back one Evidence control, the exact retained-original dependencies for Definition,
Profile, Curation and the shared pin, and the separate shared Preferences dependency.
Require an unadmitted result, zero effects and byte-identical repetition. Exercise
refusals for a borrowed acceptance, changed pin bytes and a local overlay. Curation
event custody and Context qualification remain separate.
