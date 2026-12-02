import { digest } from "./codec.js";
import type {
  AttemptScope,
  AttributeState,
  Identity,
  ManifestEntry,
  ProvenanceDifference,
  RelationSummary,
  SetterObservation,
} from "./generated/native-source-contract-1.js";
import {
  fact,
  framedJson,
  type Manifest,
  refuseNative,
} from "./native-source-framing.js";
import { validateProvenanceDifference } from "./schema.js";

export function physical(object: Identity): string {
  return JSON.stringify([object.volumeUuid, object.device, object.inode]);
}
export function requireStableSource(before: Manifest, after: Manifest): void {
  if (before.entries.length !== after.entries.length)
    refuseNative("source-changed", "Complete source membership changed.");
  for (let i = 0; i < before.entries.length; i++) {
    const a = before.entries[i],
      b = after.entries[i];
    fact(a && b, "Missing source observation.");
    const { atimeNs: beforeAtime, ...left } = a;
    const { atimeNs: afterAtime, ...right } = b;
    void beforeAtime;
    void afterAtime;
    if (digest(left) !== digest(right))
      refuseNative(
        "source-changed",
        `Source identity, ctime, membership, data or required metadata changed at ordinal ${i}.`,
      );
  }
}
export function requireWholePhysicalGroups(manifest: Manifest): void {
  const groups = new Map<string, { count: number; entries: ManifestEntry[] }>();
  for (const entry of manifest.entries) {
    const key = physical(entry.object),
      group = groups.get(key) ?? { count: 0, entries: [] };
    group.count++;
    group.entries.push(entry);
    groups.set(key, group);
  }
  for (const { count, entries } of groups.values())
    for (const e of entries) {
      if (e.object.kind === "directory")
        fact(count === 1, "A directory has aliased memberships.");
      else if (
        BigInt(e.linkCount) !== BigInt(count) ||
        (e.object.kind === "symlink" && count !== 1)
      )
        refuseNative(
          "source-not-eligible",
          "External hardlink or hardlinked symlink is outside the supported profile.",
        );
    }
}
export function requireContainedLinks(manifest: Manifest): void {
  const entries = new Map(
    manifest.paths.map((path, index) => [
      JSON.stringify(path),
      manifest.entries[index],
    ]),
  );
  for (const entry of manifest.entries) {
    if (entry.object.kind !== "symlink") continue;
    const path = manifest.paths[entry.ordinal];
    fact(path, "Missing link membership.");
    let current = path.slice(0, -1),
      pending = splitLink(entry.rawLinkTargetBase64);
    let links = 0;
    const seen = new Set<string>();
    while (pending.length) {
      const raw = pending.shift();
      fact(raw, "Missing raw target component.");
      if (raw.length === 0 || raw.equals(Buffer.from("."))) continue;
      if (raw.equals(Buffer.from(".."))) {
        if (!current.length)
          refuseNative(
            "unsafe-containment",
            "Relative symlink escapes its source root.",
          );
        current.pop();
        continue;
      }
      fact(
        raw.length <= 255 && !raw.includes(0),
        "Invalid symlink target component.",
      );
      const next = [...current, raw.toString("base64")],
        key = JSON.stringify(next),
        observed = entries.get(key);
      if (!observed)
        refuseNative(
          "unsafe-containment",
          "Dangling or unresolved source symlink.",
        );
      if (observed.object.kind === "symlink") {
        if (++links > 40 || seen.has(key))
          refuseNative(
            "unsafe-containment",
            "Cyclic symlink or chain exceeding forty links.",
          );
        seen.add(key);
        pending = [...splitLink(observed.rawLinkTargetBase64), ...pending];
      } else {
        if (pending.length && observed.object.kind !== "directory")
          refuseNative(
            "unsafe-containment",
            "Symlink traverses a non-directory.",
          );
        current = next;
      }
    }
  }
}
function splitLink(encoded: string): Buffer[] {
  const target = Buffer.from(encoded, "base64");
  if (
    target.length === 0 ||
    target.length > 16384 ||
    target[0] === 47 ||
    target.includes(0)
  )
    refuseNative(
      "unsafe-containment",
      "Absolute, empty or invalid symlink target.",
    );
  const parts: Buffer[] = [];
  let start = 0;
  for (let i = 0; i <= target.length; i++)
    if (i === target.length || target[i] === 47) {
      parts.push(target.subarray(start, i));
      start = i + 1;
    }
  return parts;
}
export type PreservationComparison = {
  kind: "exact" | "accounted-provenance-difference";
  differenceOrdinals: number[];
  entryCount: number;
  physicalPartitionsEqual: true;
  identityIntersectionCount: 0;
};
export function compareRepresentation(
  source: Manifest,
  destination: Manifest,
): PreservationComparison {
  fact(
    source.entries.length === destination.entries.length,
    "Source/destination membership count differs.",
  );
  requireWholePhysicalGroups(source);
  requireWholePhysicalGroups(destination);
  requireContainedLinks(source);
  requireContainedLinks(destination);
  const sourceIds = new Set(source.entries.map((e) => physical(e.object))),
    forward = new Map<string, string>(),
    reverse = new Map<string, string>(),
    differences: number[] = [];
  for (let i = 0; i < source.entries.length; i++) {
    const a = source.entries[i],
      b = destination.entries[i];
    fact(a && b, "Missing representation entry.");
    fact(
      !sourceIds.has(physical(b.object)),
      "Source and destination physical identities intersect globally.",
    );
    for (const key of [
      "ordinal",
      "parentOrdinal",
      "rawNameBase64",
      "data",
      "rawLinkTargetBase64",
      "uid",
      "gid",
      "mode",
      "flags",
      "mtimeNs",
      "aclEncoding",
      "acl",
    ] satisfies (keyof ManifestEntry)[])
      fact(
        digest(a[key]) === digest(b[key]),
        `Required representation differs at ordinal ${i}, field ${key}.`,
      );
    fact(
      a.object.kind === b.object.kind &&
        a.object.birthtimeNs === b.object.birthtimeNs,
      "Entry kind or signed birthtime differs.",
    );
    const left = new Map(a.attributes.map((x) => [x.rawNameBase64, x.value])),
      right = new Map(b.attributes.map((x) => [x.rawNameBase64, x.value]));
    for (const name of new Set([...left.keys(), ...right.keys()]))
      if (digest(left.get(name) ?? null) !== digest(right.get(name) ?? null)) {
        fact(
          name === Buffer.from("com.apple.provenance").toString("base64"),
          `Required raw xattr differs at ordinal ${i}.`,
        );
        differences.push(i);
      }
    const x = physical(a.object),
      y = physical(b.object);
    fact(
      (!forward.has(x) || forward.get(x) === y) &&
        (!reverse.has(y) || reverse.get(y) === x),
      "Actual forward or reverse hardlink partitions differ.",
    );
    forward.set(x, y);
    reverse.set(y, x);
  }
  return {
    kind: differences.length ? "accounted-provenance-difference" : "exact",
    differenceOrdinals: differences,
    entryCount: source.entries.length,
    physicalPartitionsEqual: true,
    identityIntersectionCount: 0,
  };
}

export function relationFrames(
  scope: AttemptScope,
  source: Manifest,
  destination: Manifest,
  comparison: PreservationComparison,
) {
  const relation: RelationSummary = {
    schema: "native-relation/1",
    scope,
    sourceManifestDigest: source.planned.sha256,
    destinationManifestDigest: destination.planned.sha256,
    result: comparison.kind,
    provenanceDifferenceCount: String(comparison.differenceOrdinals.length),
    identityIntersectionCount: comparison.identityIntersectionCount,
    physicalPartitionsEqual: comparison.physicalPartitionsEqual,
    entryCount: String(comparison.entryCount),
  };
  return framedJson(5, [relation]);
}
export function provenanceDifference(input: {
  source: Manifest;
  destination: Manifest;
  ordinal: number;
  scope: ProvenanceDifference["scope"];
  setters: Iterable<SetterObservation>;
  mechanismDigest: string;
}): ProvenanceDifference {
  const name = "Y29tLmFwcGxlLnByb3ZlbmFuY2U=";
  const state = (manifest: Manifest): AttributeState => {
    const entry = manifest.entries[input.ordinal];
    fact(entry, "Missing provenance membership.");
    const ordinal = entry.attributes.findIndex((a) => a.rawNameBase64 === name),
      attribute = entry.attributes[ordinal];
    return attribute
      ? {
          kind: "present",
          ...attribute.value,
          entryOrdinal: String(input.ordinal),
          attributeOrdinal: String(ordinal),
          manifestDigest: manifest.planned.sha256,
        }
      : { kind: "absent" };
  };
  const path = input.source.paths[input.ordinal];
  fact(path, "Missing provenance path.");
  const setters = [];
  for (const observation of input.setters)
    if (
      [
        "metadata-copy",
        "provenance-set",
        "provenance-remove",
        "birthtime",
        "object-sync",
        "recovered-object-sync",
      ].includes(observation.operation)
    )
      setters.push(observation);
  fact(
    setters.length > 0,
    "Provenance inequality lacks actual setters/readback.",
  );
  const result = {
    schema: "native-provenance-difference/1",
    scope: input.scope,
    rawPathComponents: path,
    rawAttributeNameBase64: name,
    source: state(input.source),
    destination: state(input.destination),
    setterObservations: setters,
    mechanismDigest: input.mechanismDigest,
    policy: "darwin-native-provenance-accounted/1",
    result: "accounted-provenance-difference",
  };
  fact(
    validateProvenanceDifference(result),
    "Provenance evidence exceeds its closed shape.",
  );
  return result;
}
