import { digest, encodePublication, sha256 } from "./codec.js";
import type {
  JournalEvent,
  NamespaceClaim,
  NamespaceReservation,
} from "./generated/publication-contract-1.js";
import type {
  EnrolledBootstrapClaims,
  ExternalCatalogLock,
  PublicationNative,
} from "./native-contract.js";
import { validateMixedHistory } from "./native-policy-history.js";
import { validateEvent } from "./schema.js";
import { nativeValue, openStore, PublicationStore } from "./store.js";

function encodeStarter(claims: EnrolledBootstrapClaims) {
  const { anchor, ledger, namespace } = claims;
  const reservation: NamespaceReservation = {
    schemaVersion: 1,
    kind: "namespace-reserved",
    host: anchor.host,
    ledger,
    target: namespace.location,
    policy: "generated-publication/1",
  };
  const claim: NamespaceClaim = {
    schemaVersion: 1,
    kind: "namespace-claimed",
    host: anchor.host,
    ledger,
    namespace,
    reservationDigest: digest(reservation),
  };
  const first: JournalEvent = {
    schemaVersion: 1,
    sequence: 0,
    previousEventByteSha256: null,
    record: reservation,
  };
  const firstBytes = encodePublication(first);
  const second: JournalEvent = {
    schemaVersion: 1,
    sequence: 1,
    previousEventByteSha256: sha256(firstBytes),
    record: claim,
  };
  if (!validateEvent(first) || !validateEvent(second))
    throw new Error("invalid-bootstrap-events");
  return Buffer.concat([
    firstBytes,
    Buffer.from("\n"),
    encodePublication(second),
    Buffer.from("\n"),
  ]);
}

export async function observeOrBootstrapCatalog(input: {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  role: "bootstrap-plan" | "bootstrap";
  starterSha256: unknown;
  runtimeDirectory: string;
  recheckBacking(): Promise<void>;
}) {
  const { binding, lease } = input;
  if (!binding.observeExternalCatalogBootstrap)
    throw new Error("invalid-enrollment");
  const claims = binding.observeExternalCatalogBootstrap(lease);
  let replay: PublicationStore | undefined;
  try {
    const bytes = encodeStarter(claims);
    const starterSha256 = sha256(bytes);
    if (input.role === "bootstrap-plan") {
      await input.recheckBacking();
      return {
        catalog: input.role,
        starterSha256,
        metadataSha256: claims.metadataSha256,
        byteLength: bytes.length,
      } as const;
    }
    if (
      starterSha256 !== input.starterSha256 ||
      !binding.advanceExternalCatalogBootstrap
    )
      throw new Error("identity-changed");
    binding.advanceExternalCatalogBootstrap(lease, bytes, false);
    await input.recheckBacking();
    binding.advanceExternalCatalogBootstrap(lease, bytes, true);
    const exclusions = nativeValue(
      binding.observeExclusionRoots({
        anchor: claims.anchor,
        requiredRepositoryAndSourcePaths: [Buffer.from(input.runtimeDirectory)],
      }),
    );
    replay = new PublicationStore(binding, claims.anchor, exclusions, null);
    openStore(replay, false, validateMixedHistory);
    const records = replay.records();
    if (
      records.length !== 2 ||
      records[0]?.kind !== "namespace-reserved" ||
      records[1]?.kind !== "namespace-claimed" ||
      !Buffer.from(replay.read(replay.ledger, bytes.length)).equals(bytes)
    )
      throw new Error("journal-recovery-required");
    return {
      catalog: "initialized",
      starterSha256,
      byteLength: bytes.length,
    } as const;
  } finally {
    if (replay) replay.close();
    else nativeValue(binding.close(claims.anchor.directory));
  }
}
