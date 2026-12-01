# Native artifact migration plan

Use `migration plan-native-artifacts --input <private-json> --source-sha256 <digest> --destination-sha256 <digest> --json`.
It reads one bounded UTF-8 JSON packet and produces canonical JSON on stdout. Exit two returns a
refusal. The command takes no Module or destination path.

Use a version 1 packet with `source`, `destination` and `naming`.

- `source` contains `rootId`, the SHA-256 fields `admissionSha256`, `receiptSha256`,
  `manifestSha256` and `preservationPolicySha256`, and a complete `members` array.
  A member carries `kind` and raw relative `pathHex`. Use the empty path for the root directory.
  A `regular` member also carries `byteLength` and `byteSha256`. Set `manifestSha256` to the
  canonical SHA-256 of the complete `members` array sorted by raw path. The compiler checks it
  independently of the enclosing source observation digest.
- `destination` contains a different `rootId`, `headSha256` (null before publication), and
  `occupiedPaths` using the naming request's path and kind shape. Include the directory ancestors of nested paths.
- `naming` is an existing naming request. Include the same occupancy and one accepted artifact
  per regular member. Use `source:<sha256>` where the digest names the canonical member record
  and supply its exact UTF-8 basename in `source.filename`.

Pass SHA-256 digests of independently retained canonical source and destination objects. Sort
source members by raw path and occupancy by UTF-8 path before hashing. Canonical JSON sorts
object keys by UTF-8 bytes and has no trailing LF for hashing. The plan's own digest uses the same
encoding. Keep the observations, classification evidence and packet private.

Version 1 projects directories and regular files with UTF-8 basenames. It takes at most 2,048 source
members and 2,048 occupied destination paths. A digest binds an observation supplied to the compiler.
The result carries unadmitted authority. The owner must later link the projection to the native receipt and raw manifest. Use the [native artifact plan skill](../../native-artifact-plan/SKILL.md)
to drive the compiled CLI fixture and bounded gate model.
