import { compileNativeArtifactPlan } from "../migration/native-artifact-plan/compile.js";
import {
  parseArtifactPlanPacket,
  type SourceMember,
} from "../migration/native-artifact-plan/input.js";
import { collisionKey, compareNames } from "../naming/unicode.js";
import { type Candidate, openCandidate } from "./candidate.js";
import {
  digest,
  encodePublication,
  equalBytes,
  freezeBytes,
  sha256,
} from "./codec.js";
import { refuse, recover } from "./failure.js";
import type {
  MemberPath,
  NamedPlacementBinding,
} from "./generated/native-named-placement-3.js";
import type {
  Identity,
  ManifestEntry,
} from "./generated/native-source-contract-1.js";
import { requireInputBytes } from "./limits.js";
import { type RuntimeContext, withPublicationOwner } from "./owner.js";
import {
  parseBytes,
  validateHistoricalArtifactPlanAcceptance,
  validateNamedPlacementBinding,
} from "./schema.js";
import {
  readInstalledNamedPlacementSigner,
  readInstalledSource,
} from "./native-source-policy.js";
import { nativeIntent, readVerifiedAdmission } from "./native-source-reader.js";
import {
  NativeSourceFailure,
  PlanningAllocation,
} from "./native-source-framing.js";
import { nativeValue, type PublicationStore, sameObject } from "./store.js";

const sha = /^[a-f0-9]{64}$/u;
const ordinary = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,126}[A-Za-z0-9_-])?$/u;
const maxBody = 1024 * 1024;
const provenance = Buffer.from("com.apple.provenance").toString("base64");
const emptySha = sha256(new Uint8Array());
const occupancy = [
  ".academic-os",
  ".academic-os/control-generations",
  ".academic-os/retained-inputs",
  "00 Module Admin",
].map((path) => ({ kind: "directory" as const, path }));

function depthThree(parts: string[]): MemberPath {
  const [first, second, third, excess] = parts;
  if (
    !first ||
    !second ||
    !third ||
    excess !== undefined ||
    !parts.every((name) => ordinary.test(name))
  )
    refuse(
      "unsupported-effect",
      "Named placement requires three ordinary path components.",
    );
  return [first, second, third];
}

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
  top?: Candidate["root"],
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
  nativeValue(
    check({
      parent: root,
      members: top ? [internal, admin, top] : [internal, admin],
    }),
  );
  nativeValue(check({ parent: internal, members: [generations, retained] }));
  for (const parent of [admin, generations, retained])
    nativeValue(check({ parent, members: [] }));
}

export type NamedPlacementPreparationInput = {
  requestId: string;
  sourceCandidateId: string;
  destinationCandidateId: string;
  template: Uint8Array;
  templateAcceptance: Uint8Array;
  templateAcceptanceSha256: string;
  operationOrdinal: number;
  operationSha256: string;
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
    Object.is(input.operationOrdinal, -0)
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
  const operation = plan.plan.operations[input.operationOrdinal];
  if (
    operation?.kind !== "copy-regular" ||
    digest(operation) !== input.operationSha256
  )
    refuse(
      "evidence-mismatch",
      "The selected named operation differs from the accepted template.",
    );
  return {
    packet,
    operation,
    acceptanceSha256: input.templateAcceptanceSha256,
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

export function deriveNamedPlacementPreparation(
  store: PublicationStore,
  release: string,
  input: NamedPlacementPreparationInput,
  checked: CheckedTemplate,
) {
  return store.withReadHandles(() => {
    const candidate = openCandidate(store, input.destinationCandidateId);
    requireNamedPlacementScaffold(store, candidate);
    const { packet, operation } = checked;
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
    const member = indexed.get(operation.source.pathHex)?.entry;
    if (
      !member ||
      member.object.kind !== "regular" ||
      member.mode !== 0o600 ||
      member.uid !== String(store.anchor.host.writerUid) ||
      member.gid !== String(candidate.admission.root.metadata.gid) ||
      member.linkCount !== "1" ||
      member.flags !== 0 ||
      member.acl.byteLength !== "0" ||
      member.acl.sha256 !== emptySha ||
      member.attributes.length > 1 ||
      member.attributes.some(
        ({ rawNameBase64 }) => rawNameBase64 !== provenance,
      ) ||
      operation.source.byteLength < 1 ||
      operation.source.byteLength > maxBody
    )
      refuse(
        "unsupported-effect",
        "Named placement source file falls outside the ordinary preserved profile.",
      );
    const rawSource = manifest.paths[member.ordinal];
    if (!rawSource)
      refuse("evidence-mismatch", "Named placement source path is absent.");
    depthThree(
      rawSource.map((name) => Buffer.from(name, "base64").toString("utf8")),
    );
    let parent = member.parentOrdinal;
    while (parent !== null) {
      const entry: ManifestEntry | undefined = manifest.entries[parent];
      if (
        !entry ||
        entry.object.kind !== "directory" ||
        entry.mode !== 0o700 ||
        entry.uid !== member.uid
      )
        refuse(
          "unsupported-effect",
          "Named placement source ancestry is outside the owner-private profile.",
        );
      parent = entry.parentOrdinal;
    }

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
      rebound?.kind !== "copy-regular" ||
      digest(rebound) !== input.operationSha256
    )
      refuse(
        "evidence-mismatch",
        "Named placement operation changes under the owned rebind.",
      );
    const destinationPath = depthThree(rebound.destinationPath.split("/"));
    const topKey = collisionKey(destinationPath[0]);
    if (
      plan.plan.operations.some(
        (planned, ordinal) =>
          ordinal !== input.operationOrdinal &&
          "destinationPath" in planned &&
          collisionKey(planned.destinationPath.split("/")[0] ?? "") === topKey,
      )
    )
      refuse(
        "unsupported-effect",
        "Named placement top requires an ordered subtree group.",
      );
    requireNamedPlacementScaffold(store, candidate);
    store.guard();
    const binding = {
      encoding: "academic-os-named-artifact-placement-approval/1",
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
      operationOrdinal: input.operationOrdinal,
      operationSha256: input.operationSha256,
      sourceAdmissionSha256: source.admissionSha256,
      sourceReceiptSha256: source.receiptSha256,
      sourceManifestSha256: manifest.planned.sha256,
      sourceMemberOrdinal: member.ordinal,
      sourceMemberSha256: digest(member),
      sourceMtimeNs: member.mtimeNs,
      destinationAdmissionSha256: digest(candidate.admission),
      destinationRootClaimSha256: digest(candidate.admission.root),
      destinationPath,
      destinationExpectation: "unselected-top-level-slot-absent",
      body: {
        byteLength: rebound.source.byteLength,
        byteSha256: rebound.source.byteSha256,
      },
    } satisfies NamedPlacementBinding;
    if (!validateNamedPlacementBinding(binding))
      refuse(
        "invalid-controls",
        "Named placement binding exceeds its closed profile.",
      );
    return { binding, packet: freezeBytes(bytes), member };
  });
}

export async function prepareNamedPlacement(
  input: NamedPlacementPreparationInput,
) {
  requireInputBytes(input.template);
  requireInputBytes(input.templateAcceptance);
  const request = {
    ...input,
    template: new Uint8Array(input.template),
    templateAcceptance: new Uint8Array(input.templateAcceptance),
    context: { exclusionPaths: [...input.context.exclusionPaths] },
  };
  return withPublicationOwner({
    mutate: false,
    context: request.context,
    run(store, release) {
      const checked = checkNamedPlacementTemplate(request);
      try {
        const { binding, packet, member } = deriveNamedPlacementPreparation(
          store,
          release,
          request,
          checked,
        );
        return {
          kind: "named-placement-preflighted" as const,
          authority: "unadmitted" as const,
          bindingSha256: digest(binding),
          binding,
          packet,
          retainedMtimeNs: member.mtimeNs,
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
