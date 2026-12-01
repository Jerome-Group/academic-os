import { Buffer } from "node:buffer";
import { digest } from "../../controls/canonical-json.js";
import { resolveArtifactNames } from "../../naming/index.js";
import { collisionKey, compareNames } from "../../naming/unicode.js";
import { parseArtifactPlanPacket, type RegularMember } from "./input.js";
import { planRetainedMembers } from "./retention.js";

type Packet = NonNullable<ReturnType<typeof parseArtifactPlanPacket>>;

function refuse(code: string) {
  return { schemaVersion: 1, outcome: "refused" as const, code };
}

function sortedOccupancy(paths: Packet["destination"]["occupiedPaths"]) {
  return [...paths].sort((left, right) => compareNames(left.path, right.path));
}

function hasConsistentOccupancy(paths: Packet["destination"]["occupiedPaths"]) {
  const exactPaths = new Map(paths.map(({ path, kind }) => [path, kind]));
  const collisionPaths = new Set(paths.map(({ path }) => collisionKey(path)));
  return (
    collisionPaths.size === paths.length &&
    paths.every(({ path }) => {
      const separator = path.lastIndexOf("/");
      return (
        separator < 0 ||
        exactPaths.get(path.slice(0, separator)) === "directory"
      );
    })
  );
}

function regularMembers(members: Packet["source"]["members"]) {
  const tree = new Map(members.map((member) => [member.pathHex, member.kind]));
  if (tree.get("") !== "directory" || tree.size !== members.length)
    return undefined;
  const regular = new Map<
    string,
    { member: RegularMember; filename: string }
  >();
  for (const member of members) {
    if (member.pathHex === "") continue;
    const components = Buffer.from(member.pathHex, "hex")
      .toString("latin1")
      .split("/");
    const filename = components.pop();
    if (
      !filename ||
      [...components, filename].some(
        (part) => !part || part === "." || part === ".." || part.includes("\0"),
      )
    )
      return undefined;
    const parent = Buffer.from(components.join("/"), "latin1").toString("hex");
    if (tree.get(parent) !== "directory") return undefined;
    if (member.kind === "regular") {
      try {
        const name = new TextDecoder("utf-8", {
          fatal: true,
          ignoreBOM: true,
        }).decode(Buffer.from(filename, "latin1"));
        regular.set(`source:${digest(member)}`, { member, filename: name });
      } catch {
        return undefined;
      }
    }
  }
  return regular;
}

export function compileNativeArtifactPlan(
  bytes: Uint8Array,
  expected: { sourceSha256: string; destinationSha256: string },
) {
  const packet = parseArtifactPlanPacket(bytes);
  if (!packet) return refuse("invalid-input");

  const source = {
    ...packet.source,
    members: [...packet.source.members].sort((left, right) =>
      compareNames(left.pathHex, right.pathHex),
    ),
  };
  const destination = {
    ...packet.destination,
    occupiedPaths: sortedOccupancy(packet.destination.occupiedPaths),
  };
  const sourceSha256 = digest(source);
  const destinationSha256 = digest(destination);
  if (sourceSha256 !== expected.sourceSha256) return refuse("stale-source");
  if (digest(source.members) !== source.manifestSha256)
    return refuse("source-manifest-mismatch");
  if (destinationSha256 !== expected.destinationSha256)
    return refuse("stale-destination");
  if (source.rootId === destination.rootId) return refuse("same-root");

  const naming = {
    ...packet.naming,
    artifacts: [...packet.naming.artifacts].sort((left, right) =>
      compareNames(left.id, right.id),
    ),
    occupiedPaths: sortedOccupancy(packet.naming.occupiedPaths),
  };
  if (
    digest(naming.occupiedPaths) !== digest(destination.occupiedPaths) ||
    !hasConsistentOccupancy(destination.occupiedPaths)
  )
    return refuse("inconsistent-occupancy");
  const members = regularMembers(source.members);
  if (!members || members.size === 0)
    return refuse("invalid-source-membership");
  const retention =
    packet.schemaVersion === 2
      ? planRetainedMembers(
          Array.from(members.values(), ({ member }) => member),
          packet.retain,
          destination.occupiedPaths,
        )
      : undefined;
  if (packet.schemaVersion === 2 && retention === undefined)
    return refuse("invalid-retention");
  if (retention?.kind === "collision") return refuse("retention-collision");
  const occupiedPaths = retention
    ? sortedOccupancy(retention.occupiedPaths)
    : naming.occupiedPaths;
  if (retention && !hasConsistentOccupancy(occupiedPaths))
    return refuse("retention-collision");
  const namingCount = members.size - (retention?.operations.size ?? 0);
  const classified = new Set(naming.artifacts.map(({ source }) => source.id));
  if (
    classified.size !== namingCount ||
    naming.artifacts.length !== classified.size ||
    naming.artifacts.some(({ source, representation }) => {
      const original = members.get(source.id);
      return (
        original === undefined ||
        source.filename !== original.filename ||
        representation.kind !== "file" ||
        retention?.operations.has(original.member.pathHex)
      );
    })
  )
    return refuse("incomplete-classification");

  const effectiveNaming = { ...naming, occupiedPaths };
  const named = resolveArtifactNames(effectiveNaming);
  if (named.outcome !== "resolved") return refuse("unresolved-naming");
  const operations = named.entries.flatMap((entry) => {
    if (entry.kind !== "resolved") return [];
    const original = members.get(entry.artifact.source.id);
    if (!original) return [];
    return [
      {
        kind: "copy-regular" as const,
        source: original.member,
        classification: entry.artifact,
        destinationPath: entry.path,
      },
    ];
  });
  if (operations.length !== namingCount)
    return refuse("incomplete-classification");
  const base = {
    kind: "native-artifact-migration-plan" as const,
    authority: "unadmitted" as const,
    source: {
      observationSha256: sourceSha256,
      rootId: source.rootId,
      admissionSha256: source.admissionSha256,
      receiptSha256: source.receiptSha256,
      manifestSha256: source.manifestSha256,
      preservationPolicySha256: source.preservationPolicySha256,
    },
    destination: {
      observationSha256: destinationSha256,
      rootId: destination.rootId,
      expectedHeadSha256: destination.headSha256,
    },
    naming: {
      policy: naming.policy,
      module: naming.module,
      requestSha256: digest(naming),
      proposalSha256: digest(named),
    },
    operations,
  };
  const plan = retention
    ? {
        ...base,
        schemaVersion: 2,
        retentionPolicy: "archive-reserved-controls/1",
        sourceDirectories: source.members.filter(
          ({ kind }) => kind === "directory",
        ),
        naming: {
          ...base.naming,
          effectiveRequestSha256: digest(effectiveNaming),
        },
        operations: [...retention.operations.values(), ...operations],
      }
    : { ...base, schemaVersion: 1 };
  return {
    schemaVersion: plan.schemaVersion,
    outcome: "compiled" as const,
    planSha256: digest(plan),
    plan,
  };
}
