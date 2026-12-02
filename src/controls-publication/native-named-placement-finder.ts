import { isRecord } from "../conformance/value-shape.js";
import { compileNativeArtifactPlan } from "../migration/native-artifact-plan/compile.js";
import type {
  parseArtifactPlanPacket,
  RegularMember,
} from "../migration/native-artifact-plan/input.js";
import { digest, encodePublication } from "./codec.js";
import { refuse } from "./failure.js";

type HistoricalPacket = Extract<
  NonNullable<ReturnType<typeof parseArtifactPlanPacket>>,
  { schemaVersion: 2 }
>;
type CompiledPlan = Extract<
  ReturnType<typeof compileNativeArtifactPlan>,
  { outcome: "compiled" }
>["plan"];

export type FinderArchiveOmission = {
  operationOrdinal: number;
  operationSha256: string;
  body: { byteLength: number; byteSha256: string };
};

const sha256Pattern = /^[a-f0-9]{64}$/u;
const maximumOmissions = 8;
const maximumFinderBytes = 1_048_576;

export function readFinderArchiveOmissions(
  value: unknown,
): FinderArchiveOmission[] | undefined {
  if (value === undefined) return undefined;
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > maximumOmissions
  )
    refuse("invalid-controls", "Invalid enrolled Finder disposition.");

  let previous = -1;
  return value.map((entry: unknown) => {
    if (
      !isRecord(entry) ||
      Object.keys(entry).length !== 3 ||
      typeof entry.operationOrdinal !== "number" ||
      !Number.isSafeInteger(entry.operationOrdinal) ||
      Object.is(entry.operationOrdinal, -0) ||
      entry.operationOrdinal <= previous ||
      typeof entry.operationSha256 !== "string" ||
      !sha256Pattern.test(entry.operationSha256) ||
      !isRecord(entry.body) ||
      Object.keys(entry.body).length !== 2 ||
      typeof entry.body.byteLength !== "number" ||
      !Number.isSafeInteger(entry.body.byteLength) ||
      entry.body.byteLength < 8 ||
      entry.body.byteLength > maximumFinderBytes ||
      typeof entry.body.byteSha256 !== "string" ||
      !sha256Pattern.test(entry.body.byteSha256)
    )
      refuse("invalid-controls", "Invalid enrolled Finder disposition.");

    previous = entry.operationOrdinal;
    return {
      operationOrdinal: entry.operationOrdinal,
      operationSha256: entry.operationSha256,
      body: {
        byteLength: entry.body.byteLength,
        byteSha256: entry.body.byteSha256,
      },
    };
  });
}

function requireFinderMember(
  packet: HistoricalPacket,
  plan: CompiledPlan,
  omission: FinderArchiveOmission,
): RegularMember {
  const operation = plan.operations[omission.operationOrdinal];
  if (
    operation?.kind !== "copy-retained-regular" ||
    digest(operation) !== omission.operationSha256 ||
    operation.source.byteLength !== omission.body.byteLength ||
    operation.source.byteSha256 !== omission.body.byteSha256
  )
    refuse(
      "evidence-mismatch",
      "Finder disposition differs from the accepted operation.",
    );

  const raw = Buffer.from(operation.source.pathHex, "hex");
  const path = raw.toString("utf8");
  const retain = packet.retain.find(
    ({ pathHex }) => pathHex === operation.source.pathHex,
  );
  if (
    !Buffer.from(path, "utf8").equals(raw) ||
    path !== operation.destinationPath ||
    path.slice(path.lastIndexOf("/") + 1) !== ".DS_Store" ||
    retain?.reason !== "unchanged-material"
  )
    refuse(
      "unsupported-effect",
      "Finder disposition requires a retained Finder store at its original path.",
    );

  return operation.source;
}

export function archiveEnrolledFinderMembers(
  packet: HistoricalPacket,
  plan: CompiledPlan,
  omissions: FinderArchiveOmission[],
) {
  const members = omissions.map((omission) =>
    requireFinderMember(packet, plan, omission),
  );
  const paths = new Set(members.map(({ pathHex }) => pathHex));
  const ordinals = new Set(
    omissions.map(({ operationOrdinal }) => operationOrdinal),
  );
  const revised = {
    ...packet,
    retain: packet.retain.map((entry) =>
      paths.has(entry.pathHex)
        ? { ...entry, reason: "mount-artifact" as const }
        : entry,
    ),
  };
  const compiled = compileNativeArtifactPlan(encodePublication(revised), {
    sourceSha256: plan.source.observationSha256,
    destinationSha256: plan.destination.observationSha256,
  });
  if (
    compiled.outcome !== "compiled" ||
    compiled.plan.operations.length !== plan.operations.length
  )
    refuse(
      "evidence-mismatch",
      "Finder disposition did not preserve the accepted plan ordinals.",
    );

  for (const [ordinal, operation] of compiled.plan.operations.entries()) {
    const original = plan.operations[ordinal];
    const unchanged = ordinals.has(ordinal)
      ? original?.kind === "copy-retained-regular" &&
        operation.kind === "archive-mount-artifact" &&
        digest(original.source) === digest(operation.source) &&
        digest(original.evidence) === digest(operation.evidence)
      : digest(original) === digest(operation);
    if (!unchanged)
      refuse(
        "evidence-mismatch",
        "Finder disposition changed an unrelated accepted operation.",
      );
  }
  return { packet: revised, plan: compiled.plan, members };
}
