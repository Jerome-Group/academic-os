import { compileNativeArtifactPlan } from "../migration/native-artifact-plan/compile.js";
import {
  parseArtifactPlanPacket,
  type SourceMember,
} from "../migration/native-artifact-plan/input.js";
import { collisionKey, compareNames } from "../naming/unicode.js";
import { type Candidate, openCandidate } from "./candidate.js";
import type { RegularHandle } from "./native-contract.js";
import {
  digest,
  encodePublication,
  equalBytes,
  freezeBytes,
  sha256,
} from "./codec.js";
import { PublicationFailure, refuse, recover } from "./failure.js";
import type {
  NamedSubtreeMember,
  PlacementBinding,
} from "./generated/native-named-placement-3.js";
import type {
  Identity,
  ManifestEntry,
} from "./generated/native-source-contract-1.js";
import { requireInputBytes } from "./limits.js";
import {
  metadataSubtreeEncoding,
  type CopyOperation,
  depthThree,
  isPhysicalCopy,
  nativePlacementPath,
  placementSourceLocations,
  placementTopReserved,
  singletonEncoding,
  subtreeEncoding,
  subtreeOperations,
} from "./native-named-placement-members.js";
import {
  archiveEnrolledFinderMembers,
  type FinderArchiveOmission,
  readFinderArchiveOmissions,
} from "./native-named-placement-finder.js";
import { retainedNamedPlacementRoots } from "./native-named-placement-history.js";
import {
  namedPlacementSourceMetadata,
  signedMetadata,
} from "./native-named-placement-source-metadata.js";
import { type RuntimeContext, withPublicationOwner } from "./owner.js";
import {
  parseBytes,
  validateHistoricalArtifactPlanAcceptance,
  validatePlacementBinding,
} from "./schema.js";
import {
  readInstalledNamedPlacementSigner,
  readInstalledSource,
} from "./native-source-policy.js";
import {
  isNamedPlacementDonorDirectory,
  nativeIntent,
  readVerifiedAdmission,
} from "./native-source-reader.js";
import {
  NativeSourceFailure,
  PlanningAllocation,
} from "./native-source-framing.js";
import { nativeValue, type PublicationStore, sameObject } from "./store.js";

const sha = /^[a-f0-9]{64}$/u;
const emptySha = sha256(new Uint8Array());
const occupancy = [
  ".academic-os",
  ".academic-os/control-generations",
  ".academic-os/retained-inputs",
  "00 Module Admin",
].map((path) => ({ kind: "directory" as const, path }));

function physicalRootId({ volumeUuid, inode, birthtimeNs }: Identity) {
  return digest({
    encoding: "academic-os-native-physical-root/1",
    volumeUuid,
    inode,
    birthtimeNs,
  });
}

export function requireNamedPlacementScaffold(
  store: PublicationStore,
  candidate: Candidate,
  activeTop?: Candidate["root"] | RegularHandle,
) {
  const check = store.native.requireExactDirectoryMembers;
  if (!check)
    refuse(
      "unsupported-host",
      "Exact named placement membership is unavailable.",
    );
  if (
    store
      .records()
      .some(
        (row) =>
          row.kind === "publication-plan" &&
          row.binding.candidateId === candidate.admission.candidateId,
      )
  )
    recover(
      "uncertain-publication",
      "Named placement destination already has publication work.",
    );
  const { root, admin, internal, generations, retained } = candidate;
  const prior = retainedNamedPlacementRoots(store, digest(candidate.admission));
  if (prior.length + (activeTop ? 1 : 0) > 32)
    refuse(
      "unsupported-effect",
      "Named placement exceeds the candidate's bounded top-level inventory.",
    );
  store.withReadHandles(() => {
    const owned = prior.map(({ top, claim }) =>
      claim.object.kind === "regular"
        ? store.openFile(root, top, claim, "read")
        : store.openDirectory(root, top, claim),
    );

    nativeValue(
      check({
        parent: root,
        members: [internal, admin, ...owned, ...(activeTop ? [activeTop] : [])],
      }),
    );
    nativeValue(check({ parent: internal, members: [generations, retained] }));
    for (const parent of [admin, generations, retained])
      nativeValue(check({ parent, members: [] }));
  });
  return prior;
}

export type NamedPlacementPreparationInput = {
  requestId: string;
  sourceCandidateId: string;
  destinationCandidateId: string;
  template: Uint8Array;
  templateAcceptance: Uint8Array;
  templateAcceptanceSha256: string;
  subtree?: boolean;
  finderArchiveOmissions?: FinderArchiveOmission[] | undefined;
  preservePairedSourceMetadata?: true;
  operationOrdinal: number;
  operationSha256: string;
  expectedSourcePathsHex?: readonly string[];
  context: RuntimeContext;
};

export function checkNamedPlacementTemplate(
  input: NamedPlacementPreparationInput,
) {
  requireInputBytes(input.template);
  requireInputBytes(input.templateAcceptance);
  if (
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(input.requestId) ||
    !/^native-[a-f0-9]{64}$/u.test(input.sourceCandidateId) ||
    !/^candidate-[a-f0-9]{64}$/u.test(input.destinationCandidateId) ||
    !sha.test(input.templateAcceptanceSha256) ||
    !sha.test(input.operationSha256) ||
    !Number.isSafeInteger(input.operationOrdinal) ||
    input.operationOrdinal < 0 ||
    Object.is(input.operationOrdinal, -0) ||
    (input.preservePairedSourceMetadata !== undefined &&
      (input.preservePairedSourceMetadata !== true || input.subtree !== true))
  )
    refuse("invalid-controls", "Invalid named placement input.");
  const packet = parseArtifactPlanPacket(input.template);
  const acceptance = (() => {
    try {
      return parseBytes(
        input.templateAcceptance,
        validateHistoricalArtifactPlanAcceptance,
      );
    } catch {
      refuse("invalid-controls", "Historical template acceptance is invalid.");
    }
  })();
  const bound = acceptance.approvalBinding;
  if (
    packet?.schemaVersion !== 2 ||
    !equalBytes(input.templateAcceptance, encodePublication(acceptance)) ||
    sha256(input.templateAcceptance) !== input.templateAcceptanceSha256 ||
    acceptance.approvalBindingSha256 !== digest(bound) ||
    bound.packet.byteLength !== input.template.byteLength ||
    bound.packet.byteSha256 !== sha256(input.template) ||
    bound.source.admissionSha256 !== packet.source.admissionSha256 ||
    bound.source.receiptSha256 !== packet.source.receiptSha256 ||
    bound.module.id !== packet.naming.module.module ||
    bound.module.code !== packet.naming.module.moduleCode ||
    packet.destination.headSha256 !== null
  )
    refuse(
      "evidence-mismatch",
      "Historical packet and acceptance template do not agree.",
    );
  const plan = compileNativeArtifactPlan(input.template, {
    sourceSha256: bound.source.observationSha256,
    destinationSha256: bound.destination.projectionSha256,
  });
  if (plan.outcome !== "compiled" || plan.planSha256 !== bound.planSha256)
    refuse(
      "evidence-mismatch",
      "Historical packet does not reproduce the accepted plan.",
    );
  const omissions = readFinderArchiveOmissions(input.finderArchiveOmissions);
  if (omissions && input.subtree !== true)
    refuse(
      "unsupported-effect",
      "Finder disposition requires enrolled subtree placement.",
    );
  const finder =
    omissions && archiveEnrolledFinderMembers(packet, plan.plan, omissions);
  const effective = finder?.plan ?? plan.plan;
  const operation = effective.operations[input.operationOrdinal];
  if (
    !operation ||
    !isPhysicalCopy(operation) ||
    (!input.subtree && operation.kind !== "copy-regular") ||
    digest(operation) !== input.operationSha256
  )
    refuse(
      "evidence-mismatch",
      "The selected named operation differs from the accepted template.",
    );
  const [top] = (input.subtree ? nativePlacementPath : depthThree)(
    operation.destinationPath.split("/"),
  );
  const selected = subtreeOperations(effective.operations, top);
  if (
    input.expectedSourcePathsHex &&
    digest(selected.map(({ operation }) => operation.source.pathHex)) !==
      digest(input.expectedSourcePathsHex)
  )
    refuse(
      "evidence-mismatch",
      "The approved operation source paths differ from the installed enrollment.",
    );
  return {
    packet: finder?.packet ?? packet,
    selected,
    acceptanceSha256: input.templateAcceptanceSha256,
    finderArchiveMembers: finder?.members ?? [],
  };
}

type CheckedTemplate = ReturnType<typeof checkNamedPlacementTemplate>;

function projectMembers(entries: ManifestEntry[], paths: string[][]) {
  const indexed = new Map<
    string,
    { member: SourceMember; entry: ManifestEntry }
  >();
  for (const entry of entries) {
    const path = paths[entry.ordinal];
    if (
      !path ||
      entry.object.kind === "symlink" ||
      (entry.object.kind === "regular" && entry.linkCount !== "1")
    )
      refuse(
        "unsupported-effect",
        "The copied source has an unsupported member.",
      );
    const pathHex = path
      .map((name) => Buffer.from(name, "base64").toString("hex"))
      .join("2f");
    const member: SourceMember =
      entry.object.kind === "directory"
        ? { kind: "directory", pathHex }
        : {
            kind: "regular",
            pathHex,
            byteLength: Number(entry.data.byteLength),
            byteSha256: entry.data.sha256,
          };
    indexed.set(pathHex, { member, entry });
  }
  return indexed;
}

function requirePreparedMember(input: {
  member: ManifestEntry | undefined;
  operation: CopyOperation;
  subtree: boolean;
  manifest: { entries: ManifestEntry[]; paths: string[][] };
  writerUid: number;
  targetGid: number;
}) {
  const { member, operation, subtree, manifest, writerUid, targetGid } = input;
  const maximumBytes = subtree ? Number.MAX_SAFE_INTEGER : 1024 * 1024;
  if (
    !member ||
    member.object.kind !== "regular" ||
    (member.mode !== 0o600 && member.mode !== 0o644) ||
    member.uid !== String(writerUid) ||
    member.gid !== String(targetGid) ||
    member.linkCount !== "1" ||
    member.flags !== 0 ||
    member.acl.byteLength !== "0" ||
    member.acl.sha256 !== emptySha ||
    operation.source.byteLength < (subtree ? 0 : 1) ||
    operation.source.byteLength > maximumBytes
  )
    refuse(
      "unsupported-effect",
      "Named placement source file falls outside the ordinary preserved profile.",
    );
  const rawSource = manifest.paths[member.ordinal];
  if (!rawSource)
    refuse("evidence-mismatch", "Named placement source path is absent.");
  if (
    digest(placementSourceLocations(operation.source.pathHex, !subtree)) !==
    digest(rawSource)
  )
    refuse("evidence-mismatch", "Named placement raw source location differs.");
  let parent = member.parentOrdinal;
  while (parent !== null) {
    const entry: ManifestEntry | undefined = manifest.entries[parent];
    if (
      !entry ||
      !isNamedPlacementDonorDirectory(entry) ||
      (parent === 0 && entry.mode !== 0o700) ||
      entry.uid !== member.uid
    )
      refuse(
        "unsupported-effect",
        "Named placement source ancestry is outside the supported read-only profile.",
      );
    parent = entry.parentOrdinal;
  }

  const metadata = namedPlacementSourceMetadata(member);
  if (metadata.kind === "unsupported")
    refuse(
      "unsupported-effect",
      "Named placement source file falls outside the ordinary preserved profile.",
    );
  return { member, metadata };
}

export function deriveNamedPlacementPreparation(
  store: PublicationStore,
  release: string,
  input: NamedPlacementPreparationInput,
  checked: CheckedTemplate,
) {
  return store.withReadHandles(() => {
    const candidate = openCandidate(store, input.destinationCandidateId);
    const prior = requireNamedPlacementScaffold(store, candidate);
    if (prior.length >= 32 || (!input.subtree && prior.length !== 0))
      refuse(
        "unsupported-effect",
        "Further named placement requires the signed subtree profile.",
      );
    const { packet } = checked;
    const id = candidate.admission.aggregate;
    if (
      packet.naming.module.module !== id.module ||
      packet.naming.module.moduleCode !== id.moduleCode
    )
      refuse(
        "evidence-mismatch",
        "Named placement destination Module differs from the template.",
      );
    const intent = nativeIntent(store, {
      candidateId: input.sourceCandidateId,
    });
    if (!intent)
      refuse("unknown-candidate", "Named placement native source is absent.");
    const signer = readInstalledNamedPlacementSigner(
      store,
      input.context.exclusionPaths,
    );
    const installed = readInstalledSource(
      store,
      intent.source.sourceKey,
      input.context.exclusionPaths,
    );
    if (
      signer.registrationSha256 !== intent.source.deploymentDigest ||
      installed.generation.sha256 !== intent.source.policyGenerationDigest ||
      installed.exclusionsDigest !== intent.source.exclusionsDigest
    )
      refuse(
        "evidence-mismatch",
        "Named placement source policy or deployment has changed.",
      );
    const owned = readVerifiedAdmission(
      store,
      intent,
      new PlanningAllocation(),
    );
    if (!owned)
      refuse(
        "unknown-candidate",
        "Named placement source is not admitted by the owner.",
      );
    const { destination: manifest, admission, receipt } = owned;
    const root = manifest.entries[0];
    if (
      !root ||
      root.object.kind !== "directory" ||
      sameObject(root.object, candidate.admission.root.object)
    )
      refuse(
        "unsafe-namespace",
        "Named placement source and target roots are unsuitable.",
      );
    if (manifest.entries.length !== packet.source.members.length)
      refuse(
        "evidence-mismatch",
        "Named placement source membership has changed.",
      );
    const indexed = projectMembers(manifest.entries, manifest.paths);
    if (
      checked.finderArchiveMembers.some(
        (member) =>
          digest(indexed.get(member.pathHex)?.member ?? null) !==
          digest(member),
      )
    )
      refuse(
        "evidence-mismatch",
        "Finder disposition differs from the held source.",
      );

    const members = [...indexed.values()]
      .map(({ member }) => member)
      .sort((a, b) => compareNames(a.pathHex, b.pathHex));
    const preservationPolicySha256 = digest({
      schema: "native-artifact-plan-preservation-policy/1",
      policy: receipt.policy,
    });
    if (
      preservationPolicySha256 !== packet.source.preservationPolicySha256 ||
      digest(members) !== packet.source.manifestSha256 ||
      digest(members) !==
        digest(
          [...packet.source.members].sort((a, b) =>
            compareNames(a.pathHex, b.pathHex),
          ),
        )
    )
      refuse(
        "evidence-mismatch",
        "Named placement source does not match the historical template.",
      );

    const source = {
      rootId: digest({
        schema: "native-artifact-plan-source-root/1",
        identity: root.object,
      }),
      admissionSha256: digest(admission),
      receiptSha256: admission.receipt.sha256,
      preservationPolicySha256,
      manifestSha256: digest(members),
      members,
    };
    const destination = {
      rootId: physicalRootId(candidate.admission.root.object),
      headSha256: null,
      occupiedPaths: occupancy,
    };
    const bytes = encodePublication({
      ...packet,
      source,
      destination,
      naming: { ...packet.naming, occupiedPaths: occupancy },
    });
    const plan = compileNativeArtifactPlan(bytes, {
      sourceSha256: digest(source),
      destinationSha256: digest(destination),
    });
    const rebound =
      plan.outcome === "compiled"
        ? plan.plan.operations[input.operationOrdinal]
        : undefined;
    if (
      plan.outcome !== "compiled" ||
      !rebound ||
      !isPhysicalCopy(rebound) ||
      (!input.subtree && rebound.kind !== "copy-regular") ||
      digest(rebound) !== input.operationSha256
    )
      refuse(
        "evidence-mismatch",
        "Named placement operation changes under the owned rebind.",
      );
    const [destinationTop] = (input.subtree ? nativePlacementPath : depthThree)(
      rebound.destinationPath.split("/"),
    );
    if (
      placementTopReserved(destinationTop) ||
      prior.some(
        ({ top }) => collisionKey(top) === collisionKey(destinationTop),
      ) ||
      nativeValue(
        store.native.observeAt(candidate.root, store.name(destinationTop)),
      ).kind !== "absent"
    )
      refuse("unowned-output", "Named placement destination top is occupied.");
    const planned = subtreeOperations(plan.plan.operations, destinationTop);
    if (digest(planned) !== digest(checked.selected))
      refuse(
        "evidence-mismatch",
        "A named subtree operation changes under the owned rebind.",
      );
    if (!input.subtree && planned.length !== 1)
      refuse(
        "unsupported-effect",
        "Named placement top requires an ordered subtree group.",
      );
    const createMember = ({
      ordinal,
      operation,
      path,
    }: (typeof planned)[number]) => {
      const { member, metadata } = requirePreparedMember({
        member: indexed.get(operation.source.pathHex)?.entry,
        operation,
        subtree: input.subtree === true,
        manifest,
        writerUid: store.anchor.host.writerUid,
        targetGid: candidate.admission.root.metadata.gid,
      });
      const memberBinding = {
        operationOrdinal: ordinal,
        operationSha256: digest(operation),
        sourceMemberOrdinal: member.ordinal,
        sourceMemberSha256: digest(member),
        sourceMtimeNs: member.mtimeNs,
        destinationPath: path,
        body: {
          byteLength: operation.source.byteLength,
          byteSha256: operation.source.byteSha256,
        },
      } satisfies NamedSubtreeMember;
      if (
        metadata.kind === "quarantine-and-last-use" &&
        !input.preservePairedSourceMetadata
      ) {
        store.guard();
        throw new PublicationFailure({
          kind: "refused",
          code: "unsupported-effect",
          evidence: [
            "Named placement requires a writer that preserves the sealed quarantine and last-use attributes.",
            JSON.stringify({
              sourceReceiptSha256: source.receiptSha256,
              sourceManifestSha256: manifest.planned.sha256,
              operationOrdinal: memberBinding.operationOrdinal,
              operationSha256: memberBinding.operationSha256,
              sourceMemberOrdinal: memberBinding.sourceMemberOrdinal,
              sourceMemberSha256: memberBinding.sourceMemberSha256,
              sourceMtimeNs: memberBinding.sourceMtimeNs,
              destinationPath: memberBinding.destinationPath,
              metadata,
            }),
          ],
        });
      }
      return { memberBinding, sourceMetadata: signedMetadata(metadata) };
    };
    const [first, ...rest] = planned.map(createMember);
    if (!first)
      refuse("unsupported-effect", "Named placement has no ordinary members.");
    if (
      input.preservePairedSourceMetadata &&
      [first, ...rest].filter(
        ({ sourceMetadata }) =>
          sourceMetadata.kind === "quarantine-and-last-use",
      ).length !== 1
    )
      refuse(
        "unsupported-effect",
        "Paired named placement requires exactly one sealed quarantine and last-use member.",
      );
    requireNamedPlacementScaffold(store, candidate);
    store.guard();
    const common = {
      requestId: input.requestId,
      authority: {
        hostSha256: digest(store.anchor.host),
        ledgerClaimSha256: digest(store.ledgerClaim),
        namespaceClaimSha256: digest(store.namespaceClaim.namespace),
        registrationSha256: signer.registrationSha256,
        approvalKeySha256: signer.approvalKeySha256,
        writerReleaseSha256: release,
        preservationPolicySha256,
      },
      templateAcceptanceSha256: checked.acceptanceSha256,
      packet: { byteLength: bytes.byteLength, byteSha256: sha256(bytes) },
      planSha256: plan.planSha256,
      sourceAdmissionSha256: source.admissionSha256,
      sourceReceiptSha256: source.receiptSha256,
      sourceManifestSha256: manifest.planned.sha256,
      destinationAdmissionSha256: digest(candidate.admission),
      destinationRootClaimSha256: digest(candidate.admission.root),
      destinationExpectation: "unselected-top-level-slot-absent" as const,
    };
    let binding: PlacementBinding;
    if (input.subtree) {
      const subtree = {
        ...common,
        destinationTop,
        priorSettlementsSha256: digest(prior.map(({ selection }) => selection)),
      };
      const pairedMember = ({
        memberBinding,
        sourceMetadata,
      }: typeof first) => ({
        ...memberBinding,
        sourceMetadata,
      });
      binding = input.preservePairedSourceMetadata
        ? {
            ...subtree,
            encoding: metadataSubtreeEncoding,
            members: [pairedMember(first), ...rest.map(pairedMember)],
          }
        : {
            ...subtree,
            encoding: subtreeEncoding,
            members: [
              first.memberBinding,
              ...rest.map(({ memberBinding }) => memberBinding),
            ],
          };
    } else {
      binding = {
        ...common,
        ...first.memberBinding,
        encoding: singletonEncoding,
        destinationPath: depthThree(first.memberBinding.destinationPath),
      };
    }
    if (!validatePlacementBinding(binding))
      refuse(
        "invalid-controls",
        "Named placement binding exceeds its closed profile.",
      );
    return { binding, packet: freezeBytes(bytes) };
  });
}

export async function prepareNamedPlacement(
  input: NamedPlacementPreparationInput,
  owner: typeof withPublicationOwner = withPublicationOwner,
) {
  requireInputBytes(input.template);
  requireInputBytes(input.templateAcceptance);
  const request = {
    ...input,
    template: new Uint8Array(input.template),
    templateAcceptance: new Uint8Array(input.templateAcceptance),
    finderArchiveOmissions: readFinderArchiveOmissions(
      input.finderArchiveOmissions,
    ),
    ...(input.expectedSourcePathsHex && {
      expectedSourcePathsHex: [...input.expectedSourcePathsHex],
    }),
    context: { exclusionPaths: [...input.context.exclusionPaths] },
  };
  return owner({
    mutate: false,
    context: request.context,
    run(store, release) {
      const checked = checkNamedPlacementTemplate(request);
      try {
        const { binding, packet } = deriveNamedPlacementPreparation(
          store,
          release,
          request,
          checked,
        );
        return {
          ...(binding.encoding === singletonEncoding
            ? {
                kind: "named-placement-preflighted" as const,
                retainedMtimeNs: binding.sourceMtimeNs,
              }
            : { kind: "named-subtree-preflighted" as const }),
          authority: "unadmitted" as const,
          bindingSha256: digest(binding),
          binding,
          packet,
          effects: [],
        };
      } catch (error) {
        if (!(error instanceof NativeSourceFailure)) throw error;
        refuse(
          "evidence-mismatch",
          `Named placement source qualification failed. ${error.message}`,
        );
      }
    },
  });
}
