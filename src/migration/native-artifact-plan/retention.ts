import { createHash } from "node:crypto";
import { moduleControlPaths } from "../../conformance/control-paths.js";
import { artifactHomes } from "../../contract/artifact-homes.js";
import {
  retiredInstructionDirectory,
  retiredInstructionFiles,
} from "../../contract/instruction-paths.js";
import { learningWorkspacePaths } from "../../contract/learning-workspace.js";
import { isFinderIconMountArtifact } from "../../contract/mount-artifacts.js";
import {
  moduleAgentMetadataDirectory,
  universalStructurePaths,
} from "../../contract/universal-structure.js";
import {
  moduleGenerationDirectory,
  moduleHeadPath,
  moduleRecordDirectory,
  recordSelectorPath,
  retiredModuleYamlDirectory,
} from "../../controls/authority-paths.js";
import { isSafeRelativePath } from "../../naming/destinations.js";
import type { OccupiedPath } from "../../naming/types.js";
import {
  collisionKey,
  compareNames,
  supportsNamingUnicode,
} from "../../naming/unicode.js";
import type { RegularMember, RetainedMember, SourceMember } from "./input.js";

const emptyByteSha256 = createHash("sha256").digest("hex");
const structure = [...universalStructurePaths, ...learningWorkspacePaths];
const reservedPaths = new Set(
  [
    ...Object.values(moduleControlPaths),
    ...retiredInstructionFiles,
    ...structure.filter(([, kind]) => kind === "file").map(([path]) => path),
    moduleHeadPath,
    recordSelectorPath,
  ].map(collisionKey),
);
const reservedDirectories = new Set([
  ...Array.from(reservedPaths).flatMap(parentPaths),
  ...[
    ...Object.values(artifactHomes),
    retiredInstructionDirectory,
    ...structure
      .filter(([, kind]) => kind === "directory")
      .map(([path]) => path),
    moduleRecordDirectory,
    moduleGenerationDirectory,
    retiredModuleYamlDirectory,
    moduleAgentMetadataDirectory,
  ]
    .map(collisionKey)
    .flatMap((path) => [path, ...parentPaths(path)]),
]);

function parentPaths(path: string): string[] {
  const parents: string[] = [];
  for (
    let end = path.lastIndexOf("/");
    end > 0;
    end = path.lastIndexOf("/", end - 1)
  )
    parents.push(path.slice(0, end));
  return parents;
}

function decodePath(pathHex: string): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      Buffer.from(pathHex, "hex"),
    );
  } catch {
    return undefined;
  }
}

function retainedPathKey(path: string): string | undefined {
  if (!isSafeRelativePath(path) || !supportsNamingUnicode(path))
    return undefined;
  const key = collisionKey(path);
  return isSafeRelativePath(key) &&
    key.split("/").length === path.split("/").length
    ? key
    : undefined;
}

type RetainedOperation = { source: RegularMember; evidence: string[] } & (
  | { kind: "archive-control" }
  | { kind: "archive-mount-artifact" }
  | {
      kind: "copy-retained-regular";
      destinationPath: string;
    }
);

export function planRetainedMembers(
  members: readonly SourceMember[],
  retain: readonly RetainedMember[],
  occupiedPaths: readonly OccupiedPath[],
) {
  const pending = new Map(retain.map((member) => [member.pathHex, member]));
  if (
    pending.size !== retain.length ||
    occupiedPaths.some(({ path, kind }) => {
      const key = retainedPathKey(path);
      return key === undefined || !matchesReservedKind(key, kind);
    })
  )
    return undefined;
  const occupied = new Map(occupiedPaths.map((item) => [item.path, item]));
  const operations = new Map<string, RetainedOperation>();
  for (const source of members) {
    if (source.pathHex === "") continue;
    const path = decodePath(source.pathHex);
    if (path === undefined) return undefined;
    const disposition = pending.get(source.pathHex);
    const name = path.slice(path.lastIndexOf("/") + 1);
    const icon =
      source.kind === "regular" &&
      isFinderIconMountArtifact({
        name,
        isFile: true,
        size: source.byteLength,
      }) &&
      source.byteSha256 === emptyByteSha256;
    const key = retainedPathKey(icon ? path.slice(0, -1) : path);
    if (key === undefined) return undefined;
    const reserved = reservedPaths.has(key) || key.startsWith(".academic-os/");
    if (disposition?.reason === "mount-artifact") {
      if (reserved || source.kind !== "regular") return undefined;
      if (!icon && (name !== ".DS_Store" || source.byteLength < 8))
        return undefined;
      operations.set(source.pathHex, {
        kind: "archive-mount-artifact",
        source,
        evidence: [...disposition.evidence].sort(compareNames),
      });
      pending.delete(source.pathHex);
      continue;
    }
    if (
      (icon && !reserved) ||
      !matchesReservedKind(
        key,
        source.kind === "directory" ? "directory" : "file",
      )
    )
      return undefined;
    if (source.kind === "directory") continue;
    if (disposition === undefined) {
      if (reserved) return undefined;
      continue;
    }
    if (reserved !== (disposition.reason === "reserved-control"))
      return undefined;
    pending.delete(source.pathHex);
    const evidence = [...disposition.evidence].sort(compareNames);
    if (reserved) {
      operations.set(source.pathHex, {
        kind: "archive-control",
        source,
        evidence,
      });
      continue;
    }
    if (!addPlannedFile(occupied, path)) return { kind: "collision" as const };
    operations.set(source.pathHex, {
      kind: "copy-retained-regular",
      source,
      destinationPath: path,
      evidence,
    });
  }
  return pending.size > 0
    ? undefined
    : {
        kind: "planned" as const,
        operations,
        occupiedPaths: [...occupied.values()],
      };
}

function matchesReservedKind(key: string, kind: OccupiedPath["kind"]): boolean {
  if (reservedDirectories.has(key)) return kind === "directory";
  if (reservedPaths.has(key)) return kind === "file";
  return true;
}

function addPlannedFile(occupied: Map<string, OccupiedPath>, path: string) {
  if (occupied.has(path)) return false;
  for (const parent of parentPaths(path)) {
    const existing = occupied.get(parent);
    if (existing !== undefined && existing.kind !== "directory") return false;
    if (existing === undefined)
      occupied.set(parent, { kind: "directory", path: parent });
  }
  occupied.set(path, { kind: "file", path });
  return true;
}
