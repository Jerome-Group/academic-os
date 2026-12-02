import { type BigIntStats, constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isRecord } from "../conformance/value-shape.js";
import { isSafeNativePathComponent } from "../naming/destinations.js";
import { digest, sha256 } from "./codec.js";
import { PublicationFailure, refuse } from "./failure.js";
import type {
  NamedPairedSourceMetadata,
  PlacementBinding,
} from "./generated/native-named-placement-3.js";
import { maximumEventBytes } from "./limits.js";
import type {
  ExternalCatalogLock,
  PublicationNative,
} from "./native-contract.js";
import {
  applyNamedPlacement,
  inspectNamedPlacement,
  retryNamedPlacement,
} from "./native-named-placement.js";
import { readNamedPlacementRecord } from "./native-named-placement-contract.js";
import { readFinderArchiveOmissions } from "./native-named-placement-finder.js";
import {
  metadataSubtreeEncoding,
  placementMembers,
  singletonEncoding,
} from "./native-named-placement-members.js";
import { prepareNamedPlacement } from "./native-named-placement-preparation.js";
import { enrolledNamedPlacementOwner } from "./owner.js";
import type { PublicationStore } from "./store.js";

const sha = /^[a-f0-9]{64}$/u;
const absolute = /^\/[a-zA-Z0-9_. /-]+$/u;
type Action = "prepare" | "apply" | "retry" | "inspect";
type InputPin = { inode: string; birthtimeNs: string };

function inputPin(value: unknown): InputPin {
  if (
    !isRecord(value) ||
    typeof value.inode !== "string" ||
    !/^\d+$/u.test(value.inode) ||
    typeof value.birthtimeNs !== "string" ||
    !/^\d+$/u.test(value.birthtimeNs)
  )
    throw new Error("invalid-enrollment");
  return { inode: value.inode, birthtimeNs: value.birthtimeNs };
}

function requireInputPin(
  value: BigIntStats,
  pin: InputPin,
  directory: boolean,
) {
  if (
    (directory
      ? !value.isDirectory()
      : !value.isFile() || value.nlink !== 1n) ||
    value.ino.toString() !== pin.inode ||
    value.birthtimeNs.toString() !== pin.birthtimeNs ||
    value.uid !== BigInt(process.getuid?.() ?? -1) ||
    (value.mode & 0o7777n) !== (directory ? 0o700n : 0o600n)
  )
    throw new Error("identity-changed");
}

async function requireInputDirectory(path: string, pin: InputPin) {
  if ((await realpath(path)) !== path) throw new Error("identity-changed");
  requireInputPin(await lstat(path, { bigint: true }), pin, true);
}

export async function readRoleInput(
  path: string,
  pin?: InputPin,
  maximumBytes = 1048576,
) {
  if ((await realpath(path)) !== path) throw new Error("identity-changed");
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const before = await file.stat({ bigint: true });
    const exact = pin ?? {
      inode: before.ino.toString(),
      birthtimeNs: before.birthtimeNs.toString(),
    };
    requireInputPin(before, exact, false);
    if (before.size > BigInt(maximumBytes)) throw new Error("identity-changed");
    const bytes = Buffer.alloc(Number(before.size) + 1);
    let length = 0;
    while (length < bytes.byteLength) {
      const result = await file.read(
        bytes,
        length,
        bytes.byteLength - length,
        length,
      );
      if (!result.bytesRead) break;
      length += result.bytesRead;
    }
    const after = await file.stat({ bigint: true });
    const named = await lstat(path, { bigint: true });
    for (const value of [after, named]) {
      requireInputPin(value, exact, false);
      if (
        value.dev !== before.dev ||
        value.size !== before.size ||
        value.ctimeNs !== before.ctimeNs ||
        value.mtimeNs !== before.mtimeNs
      )
        throw new Error("identity-changed");
    }
    if (length !== Number(before.size)) throw new Error("identity-changed");
    return bytes.subarray(0, length);
  } finally {
    await file.close();
  }
}

function installedPairedValue(
  value: unknown,
): NamedPairedSourceMetadata | undefined {
  if (value === undefined) return;
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 3 ||
    value.kind !== "quarantine-and-last-use" ||
    !isRecord(value.quarantine) ||
    Object.keys(value.quarantine).length !== 2 ||
    typeof value.quarantine.byteLength !== "number" ||
    !Number.isSafeInteger(value.quarantine.byteLength) ||
    value.quarantine.byteLength < 1 ||
    value.quarantine.byteLength > 4096 ||
    typeof value.quarantine.sha256 !== "string" ||
    !sha.test(value.quarantine.sha256) ||
    !isRecord(value.lastUse) ||
    Object.keys(value.lastUse).length !== 2 ||
    value.lastUse.byteLength !== 16 ||
    typeof value.lastUse.sha256 !== "string" ||
    !sha.test(value.lastUse.sha256)
  )
    throw new Error("invalid-enrollment");
  return {
    kind: "quarantine-and-last-use",
    quarantine: {
      byteLength: value.quarantine.byteLength,
      sha256: value.quarantine.sha256,
    },
    lastUse: { byteLength: 16, sha256: value.lastUse.sha256 },
  };
}

function requireEnrollment(enrollment: Record<string, unknown>) {
  const recipe = enrollment.namedPlacement;
  if (
    !isRecord(recipe) ||
    typeof recipe.destinationCandidateId !== "string" ||
    !/^candidate-[a-f0-9]{64}$/u.test(recipe.destinationCandidateId) ||
    typeof recipe.sourceCandidateId !== "string" ||
    !/^native-[a-f0-9]{64}$/u.test(recipe.sourceCandidateId) ||
    typeof recipe.sourceAdmissionSha256 !== "string" ||
    !sha.test(recipe.sourceAdmissionSha256) ||
    typeof recipe.sourceReceiptSha256 !== "string" ||
    !sha.test(recipe.sourceReceiptSha256) ||
    typeof recipe.destinationAdmissionSha256 !== "string" ||
    !sha.test(recipe.destinationAdmissionSha256) ||
    typeof recipe.destinationRootClaimSha256 !== "string" ||
    !sha.test(recipe.destinationRootClaimSha256) ||
    typeof recipe.templatePath !== "string" ||
    !absolute.test(recipe.templatePath) ||
    typeof recipe.templateSha256 !== "string" ||
    !sha.test(recipe.templateSha256) ||
    typeof recipe.templateAcceptancePath !== "string" ||
    !absolute.test(recipe.templateAcceptancePath) ||
    typeof recipe.templateAcceptanceSha256 !== "string" ||
    !sha.test(recipe.templateAcceptanceSha256) ||
    typeof recipe.approvalDirectory !== "string" ||
    !absolute.test(recipe.approvalDirectory) ||
    !Array.isArray(recipe.groups) ||
    recipe.groups.length < 1 ||
    recipe.groups.length > 6 ||
    typeof enrollment.nativeLedgerEvents !== "number" ||
    !Number.isSafeInteger(enrollment.nativeLedgerEvents) ||
    enrollment.nativeLedgerEvents < 1 ||
    typeof enrollment.registrationDigest !== "string" ||
    !sha.test(enrollment.registrationDigest)
  )
    throw new Error("invalid-enrollment");
  const groups = recipe.groups.map((group: unknown) => {
    if (
      !isRecord(group) ||
      typeof group.requestId !== "string" ||
      typeof group.selectedOperationOrdinal !== "number" ||
      !Number.isSafeInteger(group.selectedOperationOrdinal) ||
      group.selectedOperationOrdinal < 0 ||
      typeof group.selectedOperationSha256 !== "string" ||
      !sha.test(group.selectedOperationSha256) ||
      typeof group.subtree !== "boolean" ||
      !Array.isArray(group.members) ||
      group.members.length < 1 ||
      group.members.length > 1024
    )
      throw new Error("invalid-enrollment");
    const members = group.members.map((member: unknown) => {
      if (
        !isRecord(member) ||
        !Array.isArray(member.destinationPath) ||
        member.destinationPath.length < 1 ||
        member.destinationPath.length > 5 ||
        member.destinationPath.some(
          (part: unknown) =>
            typeof part !== "string" || !isSafeNativePathComponent(part),
        ) ||
        !Array.isArray(member.sourcePath) ||
        member.sourcePath.length < 1 ||
        member.sourcePath.length > 5 ||
        member.sourcePath.some(
          (part: unknown) =>
            typeof part !== "string" || !isSafeNativePathComponent(part),
        ) ||
        typeof member.byteLength !== "number" ||
        !Number.isSafeInteger(member.byteLength) ||
        member.byteLength < 0 ||
        typeof member.byteSha256 !== "string" ||
        !sha.test(member.byteSha256) ||
        typeof member.operationSha256 !== "string" ||
        !sha.test(member.operationSha256) ||
        typeof member.ordinal !== "number" ||
        !Number.isSafeInteger(member.ordinal) ||
        member.ordinal < 0
      )
        throw new Error("invalid-enrollment");
      return {
        sourcePathHex: Buffer.from(
          member.sourcePath.join("/"),
          "utf8",
        ).toString("hex"),
        binding: {
          destinationPath: member.destinationPath as string[],
          body: {
            byteLength: member.byteLength,
            byteSha256: member.byteSha256,
          },
          operationOrdinal: member.ordinal,
          operationSha256: member.operationSha256,
          pairedMetadata: installedPairedValue(member.pairedMetadata) ?? null,
        },
      };
    });
    const pairedCount = members.filter(
      ({ binding }) => binding.pairedMetadata !== null,
    ).length;
    if (pairedCount > 1 || (pairedCount !== 0 && !group.subtree))
      throw new Error("invalid-enrollment");
    return {
      paired: pairedCount === 1,
      requestId: group.requestId,
      operationOrdinal: group.selectedOperationOrdinal,
      operationSha256: group.selectedOperationSha256,
      subtree: group.subtree,
      members: members.map(({ binding }) => binding),
      sourcePathsHex: members.map(({ sourcePathHex }) => sourcePathHex),
    };
  });
  return {
    groups,
    destinationCandidateId: recipe.destinationCandidateId,
    sourceCandidateId: recipe.sourceCandidateId,
    sourceAdmissionSha256: recipe.sourceAdmissionSha256,
    sourceReceiptSha256: recipe.sourceReceiptSha256,
    destinationAdmissionSha256: recipe.destinationAdmissionSha256,
    destinationRootClaimSha256: recipe.destinationRootClaimSha256,
    templatePath: recipe.templatePath,
    templateSha256: recipe.templateSha256,
    templateAcceptancePath: recipe.templateAcceptancePath,
    templateAcceptanceSha256: recipe.templateAcceptanceSha256,
    approvalDirectory: recipe.approvalDirectory,
    templatePhysical: inputPin(recipe.templatePhysical),
    templateAcceptancePhysical: inputPin(recipe.templateAcceptancePhysical),
    finderArchiveOmissions: readFinderArchiveOmissions(
      recipe.finderArchiveOmissions,
    ),
    approvalDirectoryPhysical: inputPin(recipe.approvalDirectoryPhysical),
    prefixEvents: enrollment.nativeLedgerEvents,
    registrationDigest: enrollment.registrationDigest,
  };
}

function checkBinding(
  binding: PlacementBinding,
  group: ReturnType<typeof requireEnrollment>["groups"][number],
  fixed: ReturnType<typeof requireEnrollment>,
  releaseDigest: string,
) {
  if (
    binding.requestId !== group.requestId ||
    (binding.encoding !== singletonEncoding) !== group.subtree ||
    (binding.encoding === metadataSubtreeEncoding) !== group.paired ||
    binding.sourceAdmissionSha256 !== fixed.sourceAdmissionSha256 ||
    binding.sourceReceiptSha256 !== fixed.sourceReceiptSha256 ||
    binding.destinationAdmissionSha256 !== fixed.destinationAdmissionSha256 ||
    binding.destinationRootClaimSha256 !== fixed.destinationRootClaimSha256 ||
    binding.templateAcceptanceSha256 !== fixed.templateAcceptanceSha256 ||
    binding.authority.registrationSha256 !== fixed.registrationDigest ||
    binding.authority.writerReleaseSha256 !== releaseDigest ||
    digest(
      placementMembers(binding).map((item) => ({
        destinationPath: item.destinationPath,
        body: item.body,
        operationOrdinal: item.operationOrdinal,
        operationSha256: item.operationSha256,
        pairedMetadata:
          "sourceMetadata" in item &&
          item.sourceMetadata.kind === "quarantine-and-last-use"
            ? item.sourceMetadata
            : null,
      })),
    ) !== digest(group.members)
  )
    refuse(
      "evidence-mismatch",
      "Named placement differs from its installed body and authority scope.",
    );
}

export async function runEnrolledNamedPlacement(input: {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  releaseDigest: string;
  enrollment: Record<string, unknown>;
  action: Action;
  groupIndex: number;
}) {
  const { enrollment, releaseDigest, action, groupIndex } = input;
  const fixed = requireEnrollment(enrollment);
  const group = fixed.groups[groupIndex];
  if (!group) throw new Error("invalid-enrollment");
  await requireInputDirectory(
    fixed.approvalDirectory,
    fixed.approvalDirectoryPhysical,
  );
  const exclusionPaths = [
    ...new Set([
      dirname(fixed.templatePath),
      dirname(fixed.templateAcceptancePath),
      fixed.approvalDirectory,
    ]),
  ];
  const context = { exclusionPaths };
  let selectedSettlement: string | undefined;

  function validateScope(store: PublicationStore) {
    const source = store
      .mixedRecords()
      .findKind(
        "native-source-admitted",
        (row) => row.scope.candidateId === fixed.sourceCandidateId,
      );
    const destination = store
      .mixedRecords()
      .findKind(
        "generated-candidate-admitted",
        (row) => row.candidateId === fixed.destinationCandidateId,
      );
    if (
      !source ||
      !destination ||
      store.recordDigest(source) !== fixed.sourceAdmissionSha256 ||
      source.receipt.sha256 !== fixed.sourceReceiptSha256 ||
      store.recordDigest(destination) !== fixed.destinationAdmissionSha256 ||
      digest(destination.root) !== fixed.destinationRootClaimSha256
    )
      refuse(
        "root-replaced",
        "The installed source or destination admission differs.",
      );
    let position = 0;
    let nextGroup = 0;
    let intent: string | undefined;
    let ready: string | undefined;
    selectedSettlement = undefined;
    for (const row of store.mixedRecords()) {
      if (++position <= fixed.prefixEvents) continue;
      const pending = fixed.groups[nextGroup];
      if (!pending)
        refuse(
          "unsafe-namespace",
          "An unrelated effect follows the approved placement groups.",
        );
      if (row.kind === "native-named-placement-intent" && !intent) {
        checkBinding(row.binding, pending, fixed, releaseDigest);
        intent = store.recordDigest(row);
      } else if (
        row.kind === "native-named-placement-ready" &&
        !ready &&
        row.intentSha256 === intent
      ) {
        ready = store.recordDigest(row);
      } else if (
        row.kind === "native-named-placement-settled" &&
        row.readySha256 === ready
      ) {
        if (nextGroup === groupIndex)
          selectedSettlement = store.recordDigest(row);
        nextGroup++;
        intent = undefined;
        ready = undefined;
      } else if (
        intent &&
        row.schemaVersion === 1 &&
        "requestId" in row &&
        row.requestId === pending.requestId &&
        (row.kind === "directory-claimed" ||
          row.kind === "file-claimed" ||
          row.kind === "orphan-attempt" ||
          ((row.kind === "stage-reserved" || row.kind === "stage-claimed") &&
            row.purpose === "named-placement") ||
          row.kind === "promotion-intent" ||
          row.kind === "promotion-observed")
      )
        continue;
      else
        refuse(
          "unsafe-namespace",
          "The approved placement ledger order differs.",
        );
    }
    if (position < fixed.prefixEvents || groupIndex > nextGroup)
      refuse(
        "unsafe-namespace",
        "An earlier approved named placement still owns the next effect.",
      );
  }

  const owner = enrolledNamedPlacementOwner({
    ...input,
    requestId: group.requestId,
    exclusionPaths,
    validateScope,
  });
  if (action === "inspect") {
    const selection = await owner({
      mutate: false,
      context,
      run: () => ({
        kind: "selection" as const,
        settlementSha256: selectedSettlement,
      }),
    });
    if (selection.kind !== "selection") return selection;
    if (!selection.settlementSha256)
      return {
        kind: "absent" as const,
        requestId: group.requestId,
        effects: [],
      };
    return inspectNamedPlacement(
      {
        requestId: group.requestId,
        expectedSettlementSha256: selection.settlementSha256,
      },
      context,
      owner,
    );
  }
  if (action === "retry")
    return retryNamedPlacement(
      group.requestId,
      context,
      group.paired ? true : undefined,
      owner,
    );
  const [template, templateAcceptance] = await Promise.all([
    readRoleInput(fixed.templatePath, fixed.templatePhysical),
    readRoleInput(
      fixed.templateAcceptancePath,
      fixed.templateAcceptancePhysical,
    ),
  ]);
  if (
    !template ||
    !templateAcceptance ||
    sha256(template) !== fixed.templateSha256 ||
    sha256(templateAcceptance) !== fixed.templateAcceptanceSha256
  )
    throw new Error("identity-changed");
  const request = {
    requestId: group.requestId,
    sourceCandidateId: fixed.sourceCandidateId,
    destinationCandidateId: fixed.destinationCandidateId,
    template,
    templateAcceptance,
    templateAcceptanceSha256: fixed.templateAcceptanceSha256,
    finderArchiveOmissions: fixed.finderArchiveOmissions,
    operationOrdinal: group.operationOrdinal,
    operationSha256: group.operationSha256,
    expectedSourcePathsHex: group.sourcePathsHex,
    ...(group.paired ? { preservePairedSourceMetadata: true as const } : {}),
    subtree: group.subtree,
    context,
  };
  if (action === "prepare") {
    const result = await prepareNamedPlacement(request, owner);
    if ("binding" in result)
      checkBinding(result.binding, group, fixed, releaseDigest);
    return result;
  }
  const approvalBytes = await readRoleInput(
    join(fixed.approvalDirectory, `group-${groupIndex + 1}.json`),
    undefined,
    maximumEventBytes,
  );
  await requireInputDirectory(
    fixed.approvalDirectory,
    fixed.approvalDirectoryPhysical,
  );
  const approval = readNamedPlacementRecord(approvalBytes);
  if (approval.kind !== "native-named-placement-intent")
    throw new Error("invalid-enrollment");
  try {
    checkBinding(approval.binding, group, fixed, releaseDigest);
  } catch (error) {
    if (!(error instanceof PublicationFailure)) throw error;
    return error.result;
  }
  return applyNamedPlacement({ ...request, approvalBytes }, owner);
}
