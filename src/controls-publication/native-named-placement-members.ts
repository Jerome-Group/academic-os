import type { compileNativeArtifactPlan } from "../migration/native-artifact-plan/compile.js";
import { isSafeRelativePath } from "../naming/destinations.js";
import { collisionKey } from "../naming/unicode.js";
import { refuse } from "./failure.js";
import type {
  MemberPath,
  NamedMetadataSubtreeBinding,
  NamedMetadataSubtreeMember,
  NamedSubtreeMember,
  PlacementBinding,
  SubtreeMemberPath,
} from "./generated/native-named-placement-3.js";
export type NamedPlacementMember =
  | NamedSubtreeMember
  | NamedMetadataSubtreeMember;

const ordinary = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,126}[A-Za-z0-9_-])?$/u;
const maximumMembers = 1024;

export const singletonEncoding =
  "academic-os-named-artifact-placement-approval/1";
export const subtreeEncoding =
  "academic-os-named-artifact-placement-approval/2";
export const metadataSubtreeEncoding =
  "academic-os-named-artifact-placement-approval/3";

export function requireOrdinaryPlacementRuntime(binding: PlacementBinding) {
  if (binding.encoding === metadataSubtreeEncoding)
    refuse(
      "unsupported-effect",
      "Paired named placement requires explicit metadata-preserving selection.",
    );
}
export function requirePairedPlacementProfile(
  binding: PlacementBinding,
): asserts binding is NamedMetadataSubtreeBinding {
  if (
    binding.encoding !== metadataSubtreeEncoding ||
    binding.members.filter(
      ({ sourceMetadata }) => sourceMetadata.kind === "quarantine-and-last-use",
    ).length !== 1
  )
    refuse(
      "unsupported-effect",
      "Paired placement requires an exact signed single-pair binding.",
    );
}

type Compiled = Extract<
  ReturnType<typeof compileNativeArtifactPlan>,
  { outcome: "compiled" }
>;
export type CopyOperation = Extract<
  Compiled["plan"]["operations"][number],
  { kind: "copy-regular" | "copy-retained-regular" }
>;

export function safePlacementComponent(value: string): boolean {
  const bytes = Buffer.from(value);
  return (
    bytes.length > 0 &&
    bytes.length <= 255 &&
    bytes.toString("utf8") === value &&
    !value.includes("/") &&
    isSafeRelativePath(value)
  );
}

export function nativePlacementPath(parts: string[]): SubtreeMemberPath {
  const [top, second, third, fourth, fifth] = parts;
  if (
    !top ||
    parts.length > 5 ||
    parts.join("/").length > 1024 ||
    !parts.every(safePlacementComponent)
  )
    refuse(
      "unsupported-effect",
      "Named placement requires one to five safe native components.",
    );
  if (!second) return [top];
  if (!third) return [top, second];
  if (!fourth) return [top, second, third];
  return fifth
    ? [top, second, third, fourth, fifth]
    : [top, second, third, fourth];
}

export function depthThree(parts: string[]): MemberPath {
  const [top, middle, leaf, excess] = parts;
  if (
    !top ||
    !middle ||
    !leaf ||
    excess !== undefined ||
    !parts.every((part) => ordinary.test(part))
  )
    refuse(
      "unsupported-effect",
      "Single named placement requires three ordinary path components.",
    );
  return [top, middle, leaf];
}

export function placementSourceLocations(
  pathHex: string,
  single: boolean,
): [string, ...string[]] {
  const raw = Buffer.from(pathHex, "hex");
  const value = raw.toString("utf8");
  if (!Buffer.from(value).equals(raw))
    refuse(
      "unsupported-effect",
      "Named placement source path is not exact UTF-8.",
    );
  const [first, ...rest] = (single ? depthThree : nativePlacementPath)(
    value.split("/"),
  );
  return [
    Buffer.from(first).toString("base64"),
    ...rest.map((part) => Buffer.from(part).toString("base64")),
  ];
}

export function isPhysicalCopy(
  operation: Compiled["plan"]["operations"][number],
): operation is CopyOperation {
  return (
    operation.kind === "copy-regular" ||
    operation.kind === "copy-retained-regular"
  );
}

export function placementTop(binding: PlacementBinding) {
  return binding.encoding === singletonEncoding
    ? binding.destinationPath[0]
    : binding.destinationTop;
}

export function placementTopReserved(top: string): boolean {
  const key = collisionKey(top);
  return (
    key === collisionKey("00 Module Admin") ||
    key === collisionKey(".academic-os")
  );
}

export function placementMembers(
  binding: PlacementBinding,
): readonly NamedPlacementMember[] {
  return binding.encoding === singletonEncoding ? [binding] : binding.members;
}

export function isDirectPlacement(binding: PlacementBinding): boolean {
  return (
    binding.encoding !== singletonEncoding &&
    binding.members.length === 1 &&
    binding.members[0].destinationPath.length === 1
  );
}

export function subtreeOperations(
  operations: Compiled["plan"]["operations"],
  top: string,
) {
  const key = collisionKey(top);
  const tree = new Map<string, { raw: string; file: boolean }>();
  const selected: {
    ordinal: number;
    operation: CopyOperation;
    path: SubtreeMemberPath;
  }[] = [];
  let bytes = 0;
  for (const [ordinal, operation] of operations.entries()) {
    if (!("destinationPath" in operation)) continue;
    const parts = operation.destinationPath.split("/");
    if (collisionKey(parts[0] ?? "") !== key) continue;
    if (!isPhysicalCopy(operation) || parts[0] !== top)
      refuse(
        "unsupported-effect",
        "Named subtree contains an unsupported or aliased destination.",
      );
    const path = nativePlacementPath(parts);
    for (let depth = 2; depth <= path.length; depth++) {
      const raw = path.slice(0, depth).join("/");
      const entry = collisionKey(raw);
      const file = depth === path.length;
      const prior = tree.get(entry);
      if (prior && (prior.raw !== raw || prior.file || file))
        refuse("unsupported-effect", "Named subtree has competing paths.");
      tree.set(entry, { raw, file });
    }
    bytes += operation.source.byteLength;
    selected.push({ ordinal, operation, path });
    if (selected.length > maximumMembers || !Number.isSafeInteger(bytes))
      refuse(
        "unsupported-effect",
        "Named subtree exceeds its bounded placement profile.",
      );
  }
  if (selected.length > 1 && selected.some(({ path }) => path.length === 1))
    refuse(
      "unsupported-effect",
      "Named top-level file competes with a subtree.",
    );
  return selected;
}
