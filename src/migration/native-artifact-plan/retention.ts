import { moduleControlPaths } from "../../conformance/control-paths.js";
import {
  moduleHeadPath,
  recordSelectorPath,
} from "../../controls/authority-paths.js";
import { isSafeRelativePath } from "../../naming/destinations.js";
import type { OccupiedPath } from "../../naming/types.js";
import {
  collisionKey,
  compareNames,
  supportsNamingUnicode,
} from "../../naming/unicode.js";
import type { RegularMember, RetainedMember, SourceMember } from "./input.js";

const reservedPaths = new Set(
  [
    ...Object.values(moduleControlPaths),
    moduleHeadPath,
    recordSelectorPath,
  ].map(collisionKey),
);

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

type RetainedOperation =
  | {
      kind: "archive-control";
      source: RegularMember;
      evidence: string[];
    }
  | {
      kind: "copy-retained-regular";
      source: RegularMember;
      destinationPath: string;
      evidence: string[];
    };

export function planRetainedMembers(
  members: readonly SourceMember[],
  retain: readonly RetainedMember[],
  occupiedPaths: readonly OccupiedPath[],
) {
  const pending = new Map(retain.map((member) => [member.pathHex, member]));
  if (
    pending.size !== retain.length ||
    occupiedPaths.some(({ path }) => retainedPathKey(path) === undefined)
  )
    return undefined;
  const occupied = new Map(occupiedPaths.map((item) => [item.path, item]));
  const operations = new Map<string, RetainedOperation>();
  for (const source of members) {
    if (source.pathHex === "") continue;
    const path = decodePath(source.pathHex);
    if (path === undefined) return undefined;
    const key = retainedPathKey(path);
    if (key === undefined) return undefined;
    if (source.kind === "directory") {
      if (reservedPaths.has(key)) return undefined;
      continue;
    }
    const reserved =
      reservedPaths.has(key) ||
      key === ".academic-os" ||
      key.startsWith(".academic-os/");
    const disposition = pending.get(source.pathHex);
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

function addPlannedFile(occupied: Map<string, OccupiedPath>, path: string) {
  if (occupied.has(path)) return false;
  for (
    let end = path.lastIndexOf("/");
    end >= 0;
    end = path.lastIndexOf("/", end - 1)
  ) {
    if (end === 0) return false;
    const parent = path.slice(0, end);
    const existing = occupied.get(parent);
    if (existing !== undefined && existing.kind !== "directory") return false;
    if (existing === undefined)
      occupied.set(parent, { kind: "directory", path: parent });
  }
  occupied.set(path, { kind: "file", path });
  return true;
}
