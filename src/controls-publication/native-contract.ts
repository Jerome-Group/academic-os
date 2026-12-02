import type { NamedPairedSourceMetadata } from "./generated/native-named-placement-3.js";
import type {
  Identity,
  SetterObservation,
} from "./generated/native-source-contract-1.js";
import type {
  HostIdentity,
  MetadataObservation,
  ObjectIdentity,
  PhysicalClaim,
} from "./generated/publication-contract-1.js";

declare const sourceRead: unique symbol;
declare const payload: unique symbol;
declare const scanCursor: unique symbol;
declare const admittedSource: unique symbol;
export interface SourceReadCapability {
  readonly [sourceRead]: true;
}
export interface PayloadCapability {
  readonly [payload]: true;
}
export interface ScanCursor {
  readonly [scanCursor]: true;
}
export interface AdmittedSourceReadCapability {
  readonly [admittedSource]: true;
}

declare const nativeSnapshot: unique symbol;
export interface NativeSnapshot {
  readonly [nativeSnapshot]: true;
}

declare const directoryHandle: unique symbol;
declare const regularHandle: unique symbol;
declare const rawName: unique symbol;
declare const validatedAnchor: unique symbol;
declare const mutationInterval: unique symbol;
declare const exclusionObservation: unique symbol;
declare const externalCatalogLock: unique symbol;

export interface DirectoryHandle {
  readonly [directoryHandle]: true;
}
export interface RegularHandle {
  readonly [regularHandle]: true;
}
export interface RawName {
  readonly [rawName]: true;
}
type NamedPlacementDonorEpoch = {
  readonly object: Identity;
  readonly mode: number;
  readonly gid: number;
  readonly modifiedNs: string;
  readonly changedNs: string;
};
export type NamedPlacementDonor = {
  readonly envelope: DirectoryHandle;
  readonly root: NamedPlacementDonorEpoch;
  readonly path: readonly (NamedPlacementDonorEpoch & {
    readonly name: RawName;
  })[];
  readonly ambientProvenance: boolean;
};
type NamedPlacementFileObservation = {
  modifiedNs: string;
  ambientProvenance: "absent" | "observed";
};
type NamedPlacementPair = Pick<
  NamedPairedSourceMetadata,
  "quarantine" | "lastUse"
>;
export interface MutationInterval {
  readonly [mutationInterval]: true;
}
export interface ExclusionObservation {
  readonly [exclusionObservation]: true;
}
export interface ExternalCatalogLock {
  readonly [externalCatalogLock]: true;
}
export interface EnrolledBootstrapClaims {
  readonly anchor: ValidatedAccountAnchor;
  readonly ledger: PhysicalClaim;
  readonly namespace: PhysicalClaim;
  readonly metadataSha256: string;
}
export interface ValidatedAccountAnchor {
  readonly [validatedAnchor]: true;
  readonly host: HostIdentity;
  readonly canonicalAnchorPath: string;
  readonly directory: DirectoryHandle;
  readonly ancestry: readonly PhysicalClaim[];
}

export type NativeObservation = {
  readonly object: ObjectIdentity;
  readonly metadata: MetadataObservation;
};
export type HostPathObservation = {
  readonly locatorBase64: string;
  readonly signature: string;
  readonly components: readonly (NativeObservation & {
    readonly rawNameBase64: string;
  })[];
};
export type ExclusionSet = {
  readonly roots: readonly {
    readonly locatorBase64: string;
    readonly resolvedLocatorBase64: string;
    readonly signature: string;
    readonly absent: boolean;
    readonly ancestry: readonly ObjectIdentity[];
  }[];
  readonly cloudChildren: string;
};
export type EntryObservation =
  | { readonly kind: "absent" }
  | { readonly kind: "present"; readonly observation: NativeObservation };
export type NativeFailure = {
  readonly kind: "native-failure";
  readonly code:
    | "unsupported-host"
    | "unsafe-ancestry"
    | "identity-changed"
    | "exists"
    | "missing"
    | "io"
    | "expired"
    | "source-changed"
    | "transition-endpoint-unverified"
    | "unsupported-representation"
    | "capacity-exhausted";
  readonly operation: string;
};
export type NativeResult<T> =
  | { readonly kind: "ok"; readonly value: T }
  | NativeFailure;

export type SealedMetadataReplay = {
  readonly attemptId: string;
  readonly object: Identity;
  readonly acl: { readonly byteLength: number; readonly sha256: string };
  readonly attributes: readonly {
    readonly rawName: Uint8Array;
    readonly byteLength: number;
    readonly sha256: string;
    readonly slices: readonly {
      readonly file: RegularHandle;
      readonly offset: number;
      readonly byteLength: number;
    }[];
  }[];
};

// Private same-process N-API contract. No method opens the SQLite sidecar.
export interface PublicationNative {
  readonly maximumFileOffset: number;
  acquisitionHeadroomSync(input: {
    owner: ValidatedAccountAnchor;
    destination: DirectoryHandle;
    ledger: RegularHandle;
    additionalDescriptors: number;
    destinationBytes: bigint;
    ledgerBytes: bigint;
  }): NativeResult<"available" | "descriptors" | "space">;
  expireReadOwnerSync(owner: ValidatedAccountAnchor): NativeResult<undefined>;
  openAdmittedSourceSync(input: {
    envelope: DirectoryHandle;
    root: Identity;
  }): NativeResult<AdmittedSourceReadCapability>;
  bindSourceSync(input: {
    owner: ValidatedAccountAnchor;
    policyIndex: number;
  }): NativeResult<SourceReadCapability>;
  createPayloadExclusiveSync(input: {
    interval: MutationInterval;
    envelope: DirectoryHandle;
    parent: PayloadCapability | null;
    name: RawName;
    kind: Identity["kind"];
    target: Uint8Array;
    scope: string;
  }): NativeResult<PayloadCapability>;
  openPayloadSync(input: {
    interval: MutationInterval;
    envelope: DirectoryHandle;
    parent: PayloadCapability | null;
    name: RawName;
    expected: Identity;
    scope: string;
    writable: boolean;
  }): NativeResult<PayloadCapability>;
  observePayloadSync(payload: PayloadCapability): NativeResult<Identity>;
  copyDataSync(input: {
    source: SourceReadCapability;
    ordinal: number;
    payload: PayloadCapability;
    length: number;
    sha256: string;
  }): NativeResult<undefined>;
  createAliasSync(input: {
    leader: PayloadCapability;
    parent: PayloadCapability;
    name: RawName;
  }): NativeResult<undefined>;
  restoreMetadataEpochSync(input: {
    source: SourceReadCapability;
    ordinal: number;
    payload: PayloadCapability;
    before: Identity;
    after: Identity;
    replay: SealedMetadataReplay;
  }): NativeResult<Omit<SetterObservation, "step" | "mechanismDigest">[]>;
  beginScanSync(input: {
    capability:
      | SourceReadCapability
      | PayloadCapability
      | AdmittedSourceReadCapability;
  }): NativeResult<ScanCursor>;
  readScanWindowSync(input: {
    cursor: ScanCursor;
    maximumBytes: 1048576;
  }): NativeResult<
    | { kind: "window"; bytes: Uint8Array }
    | { kind: "complete"; byteLength: string; sha256: string }
  >;
  closeScanSync(input: { cursor: ScanCursor }): NativeResult<undefined>;
  closeSourceSync(source: SourceReadCapability): NativeResult<undefined>;
  closePayloadSync(payload: PayloadCapability): NativeResult<undefined>;
  payloadBarrierSync(input: {
    payload: PayloadCapability;
    side: "object" | "parent";
  }): NativeResult<undefined>;
  acquireExternalCatalogLock?(): ExternalCatalogLock;
  releaseExternalCatalogLock?(lease: ExternalCatalogLock): void;
  observeExternalCatalogBootstrap?(
    lease: ExternalCatalogLock,
  ): EnrolledBootstrapClaims;
  advanceExternalCatalogBootstrap?(
    lease: ExternalCatalogLock,
    starter: Uint8Array,
    complete: boolean,
  ): void;
  beginExternalCatalogPolicyInterval?(
    lease: ExternalCatalogLock,
    anchor: ValidatedAccountAnchor,
  ): MutationInterval;
  beginExternalCatalogAcquisitionInterval?(
    lease: ExternalCatalogLock,
    anchor: ValidatedAccountAnchor,
  ): MutationInterval;
  beginExternalCatalogGenesisInterval?(
    lease: ExternalCatalogLock,
    anchor: ValidatedAccountAnchor,
    releaseDigest: string,
  ): MutationInterval;
  beginExternalCatalogNamedPlacementInterval?(
    lease: ExternalCatalogLock,
    anchor: ValidatedAccountAnchor,
    requestId: string,
  ): MutationInterval;
  beginExternalPublicationInterval?(
    lease: ExternalCatalogLock,
    anchor: ValidatedAccountAnchor,
  ): MutationInterval;
  bindEnrolledPublicationPlan?(
    interval: MutationInterval,
    plan: {
      generation: string;
      receipt: string;
      headSha256: string;
      receiptSha256: string;
      controls: readonly { path: readonly string[]; sha256: string }[];
    },
  ): void;
  resolveAccountAnchor(): NativeResult<ValidatedAccountAnchor>;
  component(bytes: Uint8Array): NativeResult<RawName>;
  componentBytes(name: RawName): Uint8Array;
  observeAt(
    parent: DirectoryHandle,
    name: RawName,
  ): NativeResult<EntryObservation>;
  observe(
    handle: DirectoryHandle | RegularHandle,
  ): NativeResult<NativeObservation>;
  requireNamedPlacementChildren?(input: {
    parent: DirectoryHandle;
    children: readonly { name: RawName; object: ObjectIdentity }[];
  }): NativeResult<undefined>;
  requireExactDirectoryMembers?(input: {
    parent: DirectoryHandle;
    members: readonly (DirectoryHandle | RegularHandle)[];
  }): NativeResult<undefined>;
  observeNamedPlacementFile?(
    file: RegularHandle,
  ): NativeResult<NamedPlacementFileObservation>;
  observePairedNamedPlacementFile?(input: {
    file: RegularHandle;
    expectedObject: ObjectIdentity;
    length: number;
    sha256: string;
    modifiedNs: string;
    attributes: NamedPlacementPair;
  }): NativeResult<NamedPlacementFileObservation>;
  setNamedPlacementTime?(input: {
    interval: MutationInterval;
    file: RegularHandle;
    expectedObject: ObjectIdentity;
    seconds: string;
    nanoseconds: number;
  }): NativeResult<undefined>;
  openDirectoryNoFollow(
    parent: DirectoryHandle,
    name: RawName,
  ): NativeResult<DirectoryHandle>;
  openRegularNoFollow(
    parent: DirectoryHandle,
    name: RawName,
    access: "read" | "read-write",
  ): NativeResult<RegularHandle>;
  requireLocation(input: {
    parent: DirectoryHandle;
    name: RawName;
    object: ObjectIdentity;
  }): NativeResult<NativeObservation>;
  observeExclusionRoots(input: {
    anchor: ValidatedAccountAnchor;
    requiredRepositoryAndSourcePaths: readonly Uint8Array[];
  }): NativeResult<ExclusionObservation>;
  requirePrivateLocalNonoverlap(input: {
    anchor: ValidatedAccountAnchor;
    namespace: DirectoryHandle;
    exclusions: ExclusionObservation;
  }): NativeResult<undefined>;
  beginIntervalUnderHeldGate(
    anchor: ValidatedAccountAnchor,
  ): NativeResult<MutationInterval>;
  createDirectoryExclusive(input: {
    interval: MutationInterval;
    parent: DirectoryHandle;
    name: RawName;
  }): NativeResult<DirectoryHandle>;
  createRegularExclusive(input: {
    interval: MutationInterval;
    parent: DirectoryHandle;
    name: RawName;
  }): NativeResult<RegularHandle>;
  requireNamedPlacementHash?(input: {
    file: RegularHandle;
    length: number;
    sha256: string;
  }): NativeResult<undefined>;
  copyNamedPlacementData?(input: {
    interval: MutationInterval;
    source: NamedPlacementDonor;
    file: RegularHandle;
    expectedObject: ObjectIdentity;
    length: number;
    sha256: string;
  }): NativeResult<undefined>;
  preserveFixtureNamedPlacementMetadata?(input: {
    interval: MutationInterval;
    source: NamedPlacementDonor;
    file: RegularHandle;
    expectedObject: ObjectIdentity;
    length: number;
    sha256: string;
    modifiedNs: string;
    targetGid: number;
    attributes: NamedPlacementPair;
  }): NativeResult<number>;
  stagePairedNamedPlacementFile?(input: {
    interval: MutationInterval;
    source: NamedPlacementDonor;
    file: RegularHandle;
    expectedObject: ObjectIdentity;
    length: number;
    sha256: string;
    seconds: string;
    nanoseconds: number;
    targetGid: number;
    attributes: NamedPlacementPair;
  }): NativeResult<number>;
  readBounded(input: {
    file: RegularHandle;
    maximumBytes: number;
    exactLength?: number;
  }): NativeResult<Uint8Array>;
  readLedger(
    input:
      | { kind: "first"; file: RegularHandle }
      | { kind: "slice"; file: RegularHandle; offset: number; length: number }
      | {
          kind: "next";
          file: RegularHandle;
          snapshot: NativeSnapshot;
          offset: number;
        },
  ): NativeResult<{
    snapshot: NativeSnapshot;
    totalLength: number;
    bytes: Uint8Array;
  }>;
  writeExact(input: {
    interval: MutationInterval;
    file: RegularHandle;
    bytes: Uint8Array;
    expectedObject: ObjectIdentity;
  }): NativeResult<undefined>;
  appendExact(input: {
    interval: MutationInterval;
    file: RegularHandle;
    bytes: Uint8Array;
    expectedObject: ObjectIdentity;
    expectedLength: number;
  }): NativeResult<undefined>;
  syncFile(input: {
    interval: MutationInterval;
    file: RegularHandle;
  }): NativeResult<undefined>;
  syncDirectory(input: {
    interval: MutationInterval;
    directory: DirectoryHandle;
  }): NativeResult<undefined>;
  promoteExclusive(input: {
    interval: MutationInterval;
    sourceParent: DirectoryHandle;
    sourceName: RawName;
    destinationParent: DirectoryHandle;
    destinationName: RawName;
    expectedObject: ObjectIdentity;
  }): NativeResult<undefined>;
  replaceHeadGuarded(input: {
    interval: MutationInterval;
    parent: DirectoryHandle;
    temporaryName: RawName;
    temporaryObject: ObjectIdentity;
    headName: RawName;
    expectedHead:
      | { kind: "absent" }
      | { kind: "present"; object: ObjectIdentity; bytes: Uint8Array };
  }): NativeResult<undefined>;
  expireAndDrain(interval: MutationInterval): NativeResult<undefined>;
  close(handle: DirectoryHandle | RegularHandle): NativeResult<undefined>;
  readDeploymentFile(input: {
    anchor: ValidatedAccountAnchor;
    locator: Uint8Array;
  }): NativeResult<{ bytes: Uint8Array; path: HostPathObservation }>;
  observePolicySlots(input: {
    anchor: ValidatedAccountAnchor;
    slots: readonly { enclosure: Uint8Array; snapshot: Uint8Array }[];
  }): NativeResult<
    readonly { enclosure: HostPathObservation; snapshot: HostPathObservation }[]
  >;
  describeExclusionRoots(
    anchor: ValidatedAccountAnchor,
  ): NativeResult<ExclusionSet>;
  replaceSelectorGuarded(
    input: Parameters<PublicationNative["replaceHeadGuarded"]>[0] & {
      historyName: RawName;
    },
  ): NativeResult<undefined>;
}
