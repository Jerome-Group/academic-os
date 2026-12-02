import type { compileNativeArtifactPlan } from "../migration/native-artifact-plan/compile.js";
import { collisionKey } from "../naming/unicode.js";
import { refuse } from "./failure.js";
import type {
  MemberPath,
  NamedSubtreeMember,
  PlacementBinding,
  SubtreeMemberPath,
} from "./generated/native-named-placement-3.js";

const ordinary = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,126}[A-Za-z0-9_-])?$/u;
const maximumMembers = 32;
const maximumSubtreeBytes = 64 * 1024 * 1024;

export const singletonEncoding =
  "academic-os-named-artifact-placement-approval/1";
export const subtreeEncoding =
  "academic-os-named-artifact-placement-approval/2";

type Compiled = Extract<
  ReturnType<typeof compileNativeArtifactPlan>,
  { outcome: "compiled" }
>;
export type CopyOperation = Extract<
  Compiled["plan"]["operations"][number],
  { kind: "copy-regular" | "copy-retained-regular" }
>;

export function ordinaryPlacementPath(parts: string[]): SubtreeMemberPath {
  const [top, middle, third, fourth, excess] = parts;
  if (
    !top ||
    !middle ||
    !third ||
    excess !== undefined ||
    !parts.every((name) => ordinary.test(name))
  )
    refuse(
      "unsupported-effect",
      "Named placement requires three or four ordinary path components.",
    );
  return fourth === undefined
    ? [top, middle, third]
    : [top, middle, third, fourth];
}

export function depthThree(parts: string[]): MemberPath {
  const path = ordinaryPlacementPath(parts);
  if (path.length !== 3)
    refuse(
      "unsupported-effect",
      "Single named placement requires three ordinary path components.",
    );
  return path;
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

export function placementMembers(
  binding: PlacementBinding,
): readonly NamedSubtreeMember[] {
  return binding.encoding === singletonEncoding ? [binding] : binding.members;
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
    const path = ordinaryPlacementPath(parts);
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
    if (selected.length > maximumMembers || bytes > maximumSubtreeBytes)
      refuse(
        "unsupported-effect",
        "Named subtree exceeds its bounded placement profile.",
      );
  }
  return selected;
}
