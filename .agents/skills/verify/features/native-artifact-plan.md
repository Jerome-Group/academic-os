# Native artifact migration plan

Use a private, independently observed packet with distinct source and destination
identities. Bind the receipt, complete native manifest, destination head and occupancy,
and naming inputs. Hash the canonical objects without a trailing newline after
sorting raw members and destination paths. Include directory ancestors and empty
source directories. Use the [packet definitions](../../../../src/migration/native-artifact-plan/input.ts)
for the exact fields.

Version 1 names all regular members. Version 2 also supports explicit retention.
Verify historical Finder metadata against the donor before classifying it as a mount
artifact. Use `reserved-control` for governed control paths and keep the
original evidence. A mount-artifact classification is insufficient to authorize
retention inside the private control namespace. The exact empty `Icon\r` marker
is a path exception. Link a plan to the
owned receipt and manifest before later admission.

## Drive

Follow the parent launch and doctor steps. Run the Discovery workflow for the
mapped tests and the [planner skill](../../native-artifact-plan/SKILL.md) for formal changes.

```sh
bin/academic-os migration plan-native-artifacts --input "$aos_packet" \
  --source-sha256 "$aos_source_sha" --destination-sha256 "$aos_destination_sha" --json
bin/academic-os capabilities verify --workflow discovery --json --log "$aos_proof/artifact-plan.json"
```

Compare repeated output and the independent observation digests. Check stale
observations refuse without changing either root. Retain the private packet and
classification evidence. The planner output is unadmitted.

## Historical controller projection

Use `migration project-historical-controllers` with the sealed archived v2 plan input,
native receipt, archived v3 acceptance record without its ledger envelope, Module
identity, and archived Definition, Profile, and Curation bytes. Supply the approved
source, destination, and compiled-plan digests in the packet. Use the exact
`--input-sha256`, `--release-sha256`, and `--acceptance-sha256` arguments.
Compare the bound output and require zero effects. Curation rows await source and
artifact custody.

## Historical shared Preferences

Use `migration project-historical-preferences` with the same sealed lineage, supplying
`pinBase64` in place of `controllers`. Independently verify the protected seed pin
for `--governing-pin-sha256`. Retain evidence of the pin and archive bytes on replay.

### Joined archive evidence

Add `pinBase64` to the controller packet and pass `--governing-pin-sha256`.
Confirm both projections bind the same lineage, Module identity, and runtime
release. Read back one Evidence control and its retained dependencies. Require an
unadmitted result and zero effects on repeated execution or changed custody.
Context qualification and Curation event custody are separate.
