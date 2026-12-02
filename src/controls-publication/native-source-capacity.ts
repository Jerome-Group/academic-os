import {
  bridgeReplayAllocation,
  nativeCopyRequestAllocation,
} from "./native-bridge-replay.js";
import { encodePublication } from "./codec.js";
import { publicationSchemas } from "./generated/schemas.js";
import {
  acquisitionRowWorkspace,
  compactAcquisitionRecord,
  compactReferenceAllocation,
} from "./native-replay-workspace.js";
import {
  fact,
  type Manifest,
  nativeWindow,
  refuseNative,
} from "./native-source-framing.js";
import { physical } from "./native-preservation.js";
import type { AcquisitionPlan, CapacityRow } from "./native-source-plan.js";
import {
  internedKeyAllocation,
  maximumReplayAllocation,
} from "./replay-allocation.js";
import { nativeSchemaId, parseBytes, validateMixedEvent } from "./schema.js";
import { maximumSetterEvidenceLength } from "./native-setter-evidence.js";

const attempts = 3;
const maximumEvidence = 2147483648;
const maximumChunks = 2048;
const entriesPerPage = 512;
const maximumPlanFrame = 8192;
const nativeAttributeWindow = 65536;
export const maximumPlanPredecessors = (effect: string) =>
  effect === "preservation"
    ? 8
    : effect === "metadata-epoch" || effect === "link-alias"
      ? 3
      : effect === "receipt"
        ? 2
        : 1;
const sharedEvidencePurposes = ["destination", "claims"] as const;
type SharedEvidencePurpose = (typeof sharedEvidencePurposes)[number];
const isShared = (purpose: string): purpose is SharedEvidencePurpose =>
  purpose === "destination" || purpose === "claims";
const chunksFor = (bytes: number) =>
  Math.max(1, Math.ceil(bytes / nativeWindow));
export const indexParts = (chunks: number) =>
  Math.ceil(chunks / entriesPerPage) + 1;

export function optionalEvidenceChunk(
  layout: ReadonlyMap<string, { baseChunks: number; chunks: number }>,
  name: string,
): string | undefined {
  const parsed = /^(destination|claims)-chunk-(0|[1-9][0-9]*)$/u.exec(name);
  const purpose = parsed?.[1];
  const slot = purpose === undefined ? undefined : layout.get(purpose);
  const ordinal = Number(parsed?.[2]);
  return slot && ordinal >= slot.baseChunks && ordinal < slot.chunks
    ? purpose
    : undefined;
}

export function evidenceEscrow(
  manifest: Manifest,
  availableReplayBytes: number,
  retainedEventCount?: number,
  sourceAccessTimesWidth?: number,
) {
  const memberCount = manifest.entries.length;
  const sourceBytes = Number(manifest.planned.byteLength);
  const leaders = new Map<string, Manifest["entries"][number]>();
  for (const entry of manifest.entries)
    leaders.set(physical(entry.object), entry);
  const regularCount = [...leaders.values()].filter(
    ({ object }) => object.kind === "regular",
  ).length;
  const metadataWidths = new Map<number, number>();
  let payloadBytes = 0n;
  let metadataDescriptors = 0;
  for (const entry of leaders.values()) {
    const width = maximumSetterEvidenceLength(entry.attributes.length);
    metadataWidths.set(width, (metadataWidths.get(width) ?? 0) + attempts);
    payloadBytes +=
      BigInt(entry.data.byteLength) +
      BigInt(entry.acl.byteLength) +
      BigInt(Buffer.byteLength(entry.rawLinkTargetBase64, "base64"));
    let attributeSpan = 0;
    let hasValue = false;
    for (const attribute of entry.attributes) {
      const length = Number(attribute.value.byteLength);
      payloadBytes += BigInt(attribute.value.byteLength);
      hasValue ||= length > 0;
      const frames = Math.max(1, Math.ceil(length / nativeAttributeWindow));
      attributeSpan +=
        length +
        frames * (43 + Buffer.byteLength(attribute.rawNameBase64, "base64"));
    }
    if (hasValue)
      metadataDescriptors = Math.max(
        metadataDescriptors,
        Math.min(
          manifest.planned.chunkCount,
          Math.ceil((attributeSpan + nativeWindow - 1) / nativeWindow),
        ),
      );
  }
  const base = {
    "source-before": sourceBytes,
    "source-after": sourceBytes + memberCount * 512,
    destination: sourceBytes + memberCount * 1024,
    differences: manifest.paths.reduce(
      (total, path) =>
        total +
        20000 +
        path.reduce((size, component) => size + component.length + 3, 2),
      1024,
    ),
    claims: manifest.entries.reduce(
      (bytes, entry) => bytes + (entry.attributes.length + 12) * 2048 + 2048,
      0,
    ),
    relation: 8192,
  };
  const fixedRows = new Map<string, number>([
    ["NativeIntent", 1],
    ["native-stage-reserved", attempts],
    ["native-strict-claim-bound", attempts * 4],
    ["native-stage-parent-durable", attempts],
    ["payload-entry-intent", attempts * memberCount],
    ["payload-object-claimed", attempts * leaders.size],
    ["payload-alias-claimed", attempts * (memberCount - leaders.size)],
    ["payload-entry-parent-durable", attempts * memberCount],
    ["payload-effect-intent", attempts * regularCount],
    ["payload-effect-durable", attempts * regularCount],
    ["payload-metadata-intent", attempts * leaders.size],
    ["payload-metadata-durable", attempts * leaders.size],
    ["native-evidence-sealed", attempts * (Object.keys(base).length + 1)],
    ["native-preservation-durable", attempts],
    ["native-promotion-intent", attempts],
    ["native-promotion-observed", attempts],
    ["native-promotion-parent-durable", attempts * 2],
    ["native-receipt-intent", attempts],
    ["native-receipt-claimed", attempts],
    ["native-receipt-settled", attempts],
    ["native-source-admitted", attempts],
    ["native-attempt-retained", attempts],
  ]);
  const choose = (poolChunks: number) => {
    const layout = new Map<
      string,
      { baseChunks: number; chunks: number; bytes: number }
    >();
    for (const [purpose, bytes] of Object.entries(base)) {
      const baseChunks = chunksFor(bytes);
      const chunks = baseChunks + (isShared(purpose) ? poolChunks : 0);
      if (chunks > maximumChunks) return undefined;
      layout.set(purpose, {
        baseChunks,
        chunks,
        bytes: isShared(purpose) ? chunks * nativeWindow : bytes,
      });
    }
    const partCount = [...layout.values()].reduce(
      (count, slot) => count + slot.chunks + indexParts(slot.chunks),
      0,
    );
    const fixedOperations =
      partCount + 20 + 2 * memberCount + regularCount + leaders.size;
    let planChunks = 1;
    while (true) {
      const bytes =
        attempts *
          (fixedOperations + planChunks + indexParts(planChunks)) *
          maximumPlanFrame +
        1024;
      const next = chunksFor(bytes);
      if (next > maximumChunks) return undefined;
      if (next === planChunks) {
        layout.set("operation-plan", { baseChunks: next, chunks: next, bytes });
        break;
      }
      planChunks = next;
    }
    const operations =
      attempts * (fixedOperations + planChunks + indexParts(planChunks));
    const indexCount =
      [...layout.values()].reduce(
        (count, slot) => count + indexParts(slot.chunks),
        0,
      ) * attempts;
    const mandatoryChunks =
      [...layout.values()].reduce((count, slot) => count + slot.baseChunks, 0) *
      attempts;
    const indexBytes = indexCount * nativeWindow;
    const retained =
      (mandatoryChunks + poolChunks) * nativeWindow +
      indexBytes +
      attempts * 65536;
    if (retained > maximumEvidence) return undefined;
    const parts = mandatoryChunks + poolChunks + indexCount;
    const counts = new Map(fixedRows);
    for (const kind of [
      "native-evidence-intent",
      "native-evidence-claimed",
      "native-evidence-durable",
    ])
      counts.set(kind, parts);
    const capacity = reserveAcquisition(counts, {
      files: parts + attempts,
      dirs: attempts * 4,
      promotions: attempts * 2,
      orphans: attempts,
      retained,
      indexBytes,
      metadataWidths,
      ...(sourceAccessTimesWidth === undefined
        ? {}
        : { sourceAccessTimesWidth }),
    });
    const replayBytes = capacity.allocation + capacity.workspace;
    if (replayBytes >= maximumReplayAllocation) return undefined;
    return {
      layout,
      poolChunks,
      capacity,
      counts,
      parts,
      replayBytes,
      operations,
      physical: {
        payloadBytes,
        payloadDescriptors: leaders.size,
        metadataDescriptors,
      },
    };
  };
  const attributeFrameBytes =
    512 * (13 + 30 + Buffer.byteLength("com.apple.provenance"));
  // Protect at least one complete maximum-sized platform value per attempt.
  // Nothing in the plan assumes a smaller value will be observed.
  const minimum = attempts * chunksFor(33554432 + attributeFrameBytes);
  let lower = minimum;
  let upper = maximumChunks;
  let chosen: ReturnType<typeof choose>;
  while (lower <= upper) {
    const middle = Math.floor((lower + upper) / 2);
    const capacity = choose(middle);
    const eventCount =
      capacity && Number(capacity.capacity.reservation.eventCount);
    if (
      capacity &&
      retainedEventCount !== undefined &&
      eventCount === retainedEventCount
    )
      return capacity;
    if (
      capacity &&
      (retainedEventCount === undefined
        ? capacity.replayBytes <= availableReplayBytes
        : Number(eventCount) < retainedEventCount)
    ) {
      chosen = capacity;
      lower = middle + 1;
    } else {
      upper = middle - 1;
    }
  }
  if (!chosen || retainedEventCount !== undefined)
    refuseNative(
      "capacity-exhausted",
      "The complete recovery suffix exceeds the available 256 MiB replay or 2 GiB evidence capacity.",
    );
  return chosen;
}

export function reserveAcquisition(
  counts: Map<string, number>,
  input: {
    files: number;
    dirs: number;
    promotions: number;
    orphans: number;
    retained: number;
    indexBytes: number;
    metadataWidths?: ReadonlyMap<number, number>;
    sourceAccessTimesWidth?: number;
  },
): AcquisitionPlan["capacity"] {
  const schema = publicationSchemas.find((s) => s.$id === nativeSchemaId);
  fact(schema, "Native schema is absent.");
  const definitions: Map<string, unknown> = new Map(
    Object.entries(schema.definitions),
  );
  const maximum = (value: unknown): unknown => {
    fact(
      typeof value === "object" && value !== null,
      "Missing maximum schema.",
    );
    if ("$ref" in value && typeof value.$ref === "string")
      return maximum(
        definitions.get(value.$ref.slice("#/definitions/".length)),
      );
    if ("const" in value) return value.const;
    for (const variant of ["enum", "oneOf", "anyOf"]) {
      const choices = Reflect.get(value, variant);
      if (Array.isArray(choices))
        return choices
          .map((x) => (variant === "enum" ? x : maximum(x)))
          .reduce((a: unknown, b: unknown) =>
            encodePublication(a).byteLength >= encodePublication(b).byteLength
              ? a
              : b,
          );
    }
    if ("type" in value && value.type === "object") {
      const properties = Reflect.get(value, "properties");
      fact(
        typeof properties === "object" && properties !== null,
        "Missing object properties.",
      );
      return Object.fromEntries(
        Object.entries(properties).map(([k, v]) => [k, maximum(v)]),
      );
    }
    if ("type" in value && value.type === "array") {
      const count = Reflect.get(value, "maxItems");
      fact(
        typeof count === "number" && count <= 2048,
        "Unbounded maximum array.",
      );
      return Array.from({ length: count }, () =>
        maximum(Reflect.get(value, "items")),
      );
    }
    if ("type" in value && value.type === "string") {
      const pattern = Reflect.get(value, "pattern"),
        length = Reflect.get(value, "maxLength");
      if (pattern === "^[a-f0-9]{64}$") return "f".repeat(64);
      if (typeof pattern === "string" && pattern.includes("-?"))
        return "-" + "9".repeat(28);
      if (typeof pattern === "string" && pattern.includes("[1-9]"))
        return "9".repeat(20);
      if (typeof pattern === "string" && pattern.includes("A-Za-z"))
        return "A".repeat(
          typeof length === "number" ? Math.floor(length / 4) * 4 : 340,
        );
      fact(
        typeof length === "number" && length <= 1024,
        "Unbounded maximum string.",
      );
      return "\u0001".repeat(length);
    }
    if ("type" in value && value.type === "integer")
      return Reflect.get(value, "maximum");
    if ("type" in value && value.type === "boolean") return true;
    if ("type" in value && value.type === "null") return null;
    if ("type" in value && Array.isArray(value.type)) return null;
    throw Error("Unsupported finite maximum schema.");
  };
  const allocationKeys = new Set<string>();
  const bridgeRequests = new Set(["n" + "f".repeat(64)]);
  const breakdown: CapacityRow[] = [];
  let bytes = 0,
    rows = 0,
    allocation = 0,
    workspace = 0,
    compactRows = 0;
  const charge = (record: unknown, count: number) => {
    const priorAllocation = allocation;
    const event = {
      schemaVersion: 1,
      sequence: Number.MAX_SAFE_INTEGER,
      previousEventByteSha256: "f".repeat(64),
      record,
    };
    const encoded = encodePublication(event);
    fact(
      encoded.byteLength < 8388608,
      "Reserved event exceeds 8 MiB including LF.",
    );
    const { record: planned } = parseBytes(encoded, validateMixedEvent);
    bytes += (encoded.byteLength + 1) * count;
    rows += count;
    const compact = compactAcquisitionRecord(planned, encoded.byteLength);
    if (compact || planned.kind === "payload-metadata-durable")
      compactRows += count;
    const recordWorkspace = acquisitionRowWorkspace(planned, compact) * count;
    workspace += recordWorkspace;
    const measure = () =>
      bridgeReplayAllocation(
        planned,
        bridgeRequests,
        (row) => internedKeyAllocation(row, allocationKeys),
        true,
      ) +
      (planned.kind === "native-copy-intent" ? nativeCopyRequestAllocation : 0);
    if (!compact) {
      if (count > 0) allocation += measure();
      if (count > 1) allocation += (count - 1) * measure();
    }
    fact(
      typeof record === "object" &&
        record !== null &&
        "kind" in record &&
        typeof record.kind === "string",
      "Reserved record kind is absent.",
    );
    breakdown.push({
      kind: record.kind,
      count,
      maximumEncodedEventBytes: encoded.byteLength + 1,
      ledgerBytes: (encoded.byteLength + 1) * count,
      allocationBytes: allocation - priorAllocation,
      workspaceBytes: recordWorkspace,
    });
    fact(
      Number.isSafeInteger(bytes) && Number.isSafeInteger(allocation),
      "Reservation arithmetic overflow.",
    );
  };
  const kindDefinitions = new Map<string, string>();
  for (const [name, node] of definitions)
    if (
      typeof node === "object" &&
      node !== null &&
      "properties" in node &&
      typeof node.properties === "object" &&
      node.properties !== null &&
      "kind" in node.properties
    ) {
      const kind = node.properties.kind;
      if (
        typeof kind === "object" &&
        kind !== null &&
        "const" in kind &&
        typeof kind.const === "string"
      )
        kindDefinitions.set(kind.const, name);
    }
  for (const [key, count] of counts) {
    const name = key === "NativeIntent" ? key : kindDefinitions.get(key);
    fact(name, "No frozen record definition for reservation.");
    const definition = definitions.get(name);
    if (key === "NativeIntent") {
      fact(
        definition &&
          typeof definition === "object" &&
          "properties" in definition &&
          typeof definition.properties === "object" &&
          definition.properties !== null,
        "Native intent reservation schema is absent.",
      );
      const properties: Record<string, unknown> = { ...definition.properties };
      if (input.sourceAccessTimesWidth !== undefined) {
        properties.sourceAccessTimesBase64 = {
          const: "A".repeat(input.sourceAccessTimesWidth),
        };
      } else {
        delete properties.sourceAccessTimesBase64;
      }
      charge(maximum({ ...definition, properties }), count);
    } else if (key === "payload-metadata-durable") {
      fact(
        definition &&
          typeof definition === "object" &&
          "properties" in definition &&
          typeof definition.properties === "object" &&
          definition.properties !== null &&
          input.metadataWidths &&
          [...input.metadataWidths.values()].reduce(
            (total, rows) => total + rows,
            0,
          ) === count,
        "Metadata settlement widths differ from the complete reservation.",
      );
      for (const [width, rows] of input.metadataWidths) {
        const schema = {
          ...definition,
          properties: {
            ...definition.properties,
            setterObservations: { const: "A".repeat(width) },
          },
        };
        charge(maximum(schema), rows);
      }
    } else charge(maximum(definition), count);
  }
  const hash = "f".repeat(64),
    object = {
      kind: "regular",
      volumeUuid: hash,
      device: "18446744073709551615",
      inode: "18446744073709551615",
      birthtimeNs: "9223372036854775807999999999",
    },
    directory = { ...object, kind: "directory" },
    location = {
      parent: directory,
      rawNameBase64: Buffer.alloc(255, 120).toString("base64"),
    },
    claim = {
      object,
      location,
      metadata: {
        uid: Number.MAX_SAFE_INTEGER,
        gid: Number.MAX_SAFE_INTEGER,
        mode: Number.MAX_SAFE_INTEGER,
        flags: Number.MAX_SAFE_INTEGER,
        linkCount: Number.MAX_SAFE_INTEGER,
        aclBytesBase64: Buffer.alloc(65536, 120).toString("base64"),
        localVolume: true,
      },
    },
    common = { schemaVersion: 1, requestId: `n${hash}`, attemptId: `a${hash}` };
  charge(
    {
      ...common,
      kind: "directory-claimed",
      directory: { ...claim, object: directory },
    },
    input.dirs,
  );
  charge(
    {
      ...common,
      kind: "file-claimed",
      path: "x".repeat(1024),
      file: claim,
      planned: { byteLength: 1048576, byteSha256: hash },
    },
    input.files,
  );
  charge(
    {
      ...common,
      kind: "promotion-intent",
      source: { ...claim, object: directory },
      destination: location,
      destinationExpectation: "absent",
    },
    input.promotions,
  );
  charge(
    {
      ...common,
      kind: "promotion-observed",
      object: directory,
      from: location,
      to: location,
    },
    input.promotions,
  );
  charge(
    {
      ...common,
      kind: "orphan-attempt",
      location,
      observedObject: directory,
      reason: "creation-without-durable-claim",
      disposition: "retained-unadmitted",
    },
    input.orphans,
  );
  return {
    reservation: {
      eventCount: String(rows),
      ledgerBytes: String(bytes),
      retainedBytes: String(input.retained),
      indexBytes: String(input.indexBytes),
      maximumAttempts: 3,
    },
    allocation: allocation + compactReferenceAllocation(compactRows),
    workspace,
    compactRows,
    breakdown,
  };
}
