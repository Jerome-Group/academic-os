import { digest } from "./codec.js";
import { refuse } from "./failure.js";
import type {
  NamedPlacementIntent,
  NamedPlacementSourceMetadata,
} from "./generated/native-named-placement-3.js";
import type { ManifestEntry } from "./generated/native-source-contract-1.js";
import {
  readNamedPlacementOperations,
  verifyNamedPlacementApproval,
} from "./native-named-placement-contract.js";
import {
  metadataSubtreeEncoding,
  placementSourceLocations,
  requirePairedPlacementProfile,
  singletonEncoding,
} from "./native-named-placement-members.js";
import {
  nativeIntent,
  readRetainedAdmissionManifest,
} from "./native-source-reader.js";
import { readInstalledNamedPlacementSigner } from "./native-source-policy.js";
import type { PublicationStore } from "./store.js";

const provenance = Buffer.from("com.apple.provenance").toString("base64");
const quarantine = Buffer.from("com.apple.quarantine").toString("base64");
const lastUse = Buffer.from("com.apple.lastuseddate#PS").toString("base64");
const maximumQuarantineBytes = 4_096n;
const appendToken = Symbol("paired named placement append");
export type PairedPlacementAppend = { readonly [appendToken]: true };
const verifiedAppends = new WeakMap<
  PairedPlacementAppend,
  { store: PublicationStore; intentSha256: string }
>();

export function allowPairedNamedPlacementAppend(
  store: PublicationStore,
  release: string,
  intent: NamedPlacementIntent,
  exclusionPaths: readonly string[],
): PairedPlacementAppend {
  const { binding } = intent;
  requirePairedPlacementProfile(binding);
  if (store.interval === null)
    refuse(
      "unsupported-effect",
      "Paired placement requires a held single-pair write scope.",
    );
  const signer = readInstalledNamedPlacementSigner(store, exclusionPaths);
  const { authority } = binding;
  const candidate = store.recordByDigest(binding.destinationAdmissionSha256);
  if (
    authority.writerReleaseSha256 !== release ||
    authority.registrationSha256 !== signer.registrationSha256 ||
    authority.hostSha256 !== digest(store.anchor.host) ||
    authority.ledgerClaimSha256 !== digest(store.ledgerClaim) ||
    authority.namespaceClaimSha256 !== digest(store.namespaceClaim.namespace) ||
    candidate?.kind !== "generated-candidate-admitted" ||
    digest(candidate.root) !== binding.destinationRootClaimSha256 ||
    !verifyNamedPlacementApproval({
      intent,
      expected: binding,
      installedApprovalKey: signer.key,
    })
  )
    refuse(
      "evidence-mismatch",
      "Paired placement lacks its exact installed approval.",
    );
  readNamedPlacementSourceMetadata(store, intent);
  const permit = Object.freeze({ [appendToken]: true } as const);
  verifiedAppends.set(permit, { store, intentSha256: digest(intent) });
  return permit;
}

export function requirePairedNamedPlacementAppend(
  store: PublicationStore,
  intent: NamedPlacementIntent,
  permit: PairedPlacementAppend,
) {
  const held = verifiedAppends.get(permit);
  if (held?.store !== store || held.intentSha256 !== digest(intent))
    refuse(
      "evidence-mismatch",
      "Paired placement append differs from its held approval.",
    );
}

export function namedPlacementSourceMetadata(entry: ManifestEntry) {
  const required = entry.attributes.filter(
    ({ rawNameBase64 }) => rawNameBase64 !== provenance,
  );
  if (required.length === 0 && entry.attributes.length <= 1)
    return { kind: "ordinary" } as const;

  const heldQuarantine = required.find(
    ({ rawNameBase64 }) => rawNameBase64 === quarantine,
  );
  const heldLastUse = required.find(
    ({ rawNameBase64 }) => rawNameBase64 === lastUse,
  );
  if (
    required.length !== 2 ||
    entry.attributes.length > 3 ||
    !heldQuarantine ||
    !heldLastUse ||
    heldQuarantine.value.byteLength === "0" ||
    BigInt(heldQuarantine.value.byteLength) > maximumQuarantineBytes ||
    heldLastUse.value.byteLength !== "16"
  )
    return { kind: "unsupported" } as const;
  return {
    kind: "quarantine-and-last-use",
    quarantine: heldQuarantine.value,
    lastUse: heldLastUse.value,
  } as const;
}

export function signedMetadata(
  metadata: Exclude<
    ReturnType<typeof namedPlacementSourceMetadata>,
    { kind: "unsupported" }
  >,
): NamedPlacementSourceMetadata {
  if (metadata.kind === "ordinary") return metadata;
  return {
    kind: metadata.kind,
    quarantine: {
      byteLength: Number(metadata.quarantine.byteLength),
      sha256: metadata.quarantine.sha256,
    },
    lastUse: { byteLength: 16, sha256: metadata.lastUse.sha256 },
  };
}

export function readNamedPlacementSourceMetadata(
  store: PublicationStore,
  intent: NamedPlacementIntent,
) {
  const { binding } = intent;
  const source = store.recordByDigest(binding.sourceAdmissionSha256);
  if (
    source?.kind !== "native-source-admitted" ||
    source.receipt.sha256 !== binding.sourceReceiptSha256
  )
    refuse(
      "evidence-mismatch",
      "Named placement lacks its exact retained source receipt.",
    );
  const sourceIntent = nativeIntent(store, {
    candidateId: source.scope.candidateId,
  });
  if (
    !sourceIntent ||
    sourceIntent.scope.intentDigest !== source.scope.intentDigest
  )
    refuse(
      "evidence-mismatch",
      "Named placement lacks its exact retained native intent.",
    );
  const manifest = readRetainedAdmissionManifest(store, sourceIntent, {
    receiptSha256: binding.sourceReceiptSha256,
    manifestSha256: binding.sourceManifestSha256,
    preservationPolicySha256: binding.authority.preservationPolicySha256,
  });
  const members = readNamedPlacementOperations(intent).map(
    ({ member, operation }, index) => {
      const entry = manifest.entries[member.sourceMemberOrdinal];
      const rawPath = manifest.paths[member.sourceMemberOrdinal];
      if (
        entry?.object.kind !== "regular" ||
        !rawPath ||
        digest(entry) !== member.sourceMemberSha256 ||
        entry.mtimeNs !== member.sourceMtimeNs ||
        entry.data.byteLength !== String(member.body.byteLength) ||
        entry.data.sha256 !== member.body.byteSha256 ||
        digest(rawPath) !==
          digest(
            placementSourceLocations(
              operation.source.pathHex,
              binding.encoding === singletonEncoding,
            ),
          )
      )
        refuse(
          "evidence-mismatch",
          "Named placement source metadata differs from the signed member.",
        );
      const metadata = namedPlacementSourceMetadata(entry);
      if (metadata.kind === "unsupported")
        refuse(
          "unsupported-effect",
          "Named placement source metadata has an unsupported attribute profile.",
        );
      if (
        binding.encoding === metadataSubtreeEncoding &&
        digest(binding.members[index]?.sourceMetadata ?? null) !==
          digest(signedMetadata(metadata))
      )
        refuse(
          "evidence-mismatch",
          "Named placement signed attribute profile differs from the sealed member.",
        );
      return {
        operationOrdinal: member.operationOrdinal,
        operationSha256: member.operationSha256,
        sourceMemberOrdinal: member.sourceMemberOrdinal,
        sourceMemberSha256: member.sourceMemberSha256,
        metadata,
      };
    },
  );
  store.guard();
  return {
    kind: "named-placement-source-metadata" as const,
    requestId: binding.requestId,
    sourceReceiptSha256: binding.sourceReceiptSha256,
    sourceManifestSha256: binding.sourceManifestSha256,
    currentData: "not-read" as const,
    members,
    effects: [],
  };
}
