import { readFileSync } from "node:fs";
import type {
  SnapshotPacket,
  SyntheticFixtureManifest,
} from "../controls/generated/module-verification-1.js";
import {
  type Binding,
  binding,
  bytes,
  immutable,
  parseVerification,
  readJson,
  requireBinding,
  sameBinding,
  valueBinding,
  VerificationFailure,
} from "./packets.js";

export function fixtureContent(
  packet: SnapshotPacket,
): SyntheticFixtureManifest {
  if (packet.admission.kind !== "isolated-synthetic/1")
    throw new VerificationFailure({
      kind: "unsupported-admission",
      admission: "acquisition-handle/1",
    });
  return {
    ...orderedSnapshot(packet),
    admission: { kind: "isolated-synthetic/1" },
  };
}
export function orderedSnapshot(packet: SnapshotPacket): SnapshotPacket {
  const byPath = (a: { path: string }, b: { path: string }) =>
    Buffer.compare(Buffer.from(a.path), Buffer.from(b.path));
  const selected = [...packet.selectedFiles].sort(byPath);
  const procedure = [...packet.procedurePreferences].sort(byPath);
  const first = procedure[0];
  if (!first || selected.length < 20)
    throw new Error("Incomplete observation packet.");
  return parseVerification<SnapshotPacket>(
    {
      ...packet,
      selectedFiles: selected,
      observations: [...packet.observations].sort(
        (a, b) =>
          byPath(a.file, b.file) ||
          Buffer.compare(
            Buffer.from(a.reference.kind),
            Buffer.from(b.reference.kind),
          ) ||
          Buffer.compare(
            Buffer.from(a.reference.id),
            Buffer.from(b.reference.id),
          ),
      ),
      acceptedDecisions: [...packet.acceptedDecisions].sort((a, b) =>
        Buffer.compare(
          Buffer.from(a.reference.id),
          Buffer.from(b.reference.id),
        ),
      ),
      procedurePreferences: [first, ...procedure.slice(1)],
    },
    "SnapshotPacket",
  );
}

export class AcceptedSyntheticFixtureOwner {
  private constructor(
    private readonly manifests: readonly SyntheticFixtureManifest[],
  ) {
    immutable(manifests);
  }
  static loadFixed(): AcceptedSyntheticFixtureOwner {
    const root = new URL("./fixtures/", import.meta.url);
    const index = readJson(
      readFileSync(new URL("accepted-manifests.json", root)),
    );
    if (!Array.isArray(index))
      throw new Error("Missing accepted synthetic manifest collection.");
    const manifests = index.map((value) => {
      const accepted = parseVerification<Binding>(value, "ByteBinding");
      const raw = readFileSync(new URL(`${accepted.byteSha256}.json`, root));
      requireBinding("physical-synthetic-manifest", accepted, binding(raw));
      const manifest = parseVerification<SyntheticFixtureManifest>(
        readJson(raw),
        "SyntheticFixtureManifest",
      );
      requireBinding(
        "accepted-synthetic-manifest",
        accepted,
        valueBinding(manifest),
      );
      return manifest;
    });
    return new AcceptedSyntheticFixtureOwner(manifests);
  }
  authorize(packet: SnapshotPacket): void {
    const manifest = fixtureContent(packet);
    const observed = valueBinding(manifest);
    if (packet.admission.kind !== "isolated-synthetic/1")
      throw new Error("Synthetic admission disappeared.");
    requireBinding(
      "synthetic-fixture-content",
      packet.admission.fixtureManifest,
      observed,
    );
    const accepted = this.manifests.find((value) =>
      sameBinding(valueBinding(value), observed),
    );
    if (!accepted)
      throw new VerificationFailure({
        kind: "untrusted-fixture",
        expectedFixtures: this.manifests.map(valueBinding),
        observed,
      });
    for (const file of [
      ...packet.selectedFiles,
      ...packet.procedurePreferences,
      ...packet.observations.map((value) => value.file),
    ])
      bytes(file.content);
  }
}
