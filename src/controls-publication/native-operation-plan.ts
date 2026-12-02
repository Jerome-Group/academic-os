import { digest } from "./codec.js";
import type {
  Binding,
  PlanOperation,
  Scope,
} from "./generated/native-source-contract-1.js";
import { maximumPlanPredecessors } from "./native-source-capacity.js";
import {
  bindingFor,
  copyAttempt,
  envelopeClaimId,
  evidenceClaimId,
  mechanismDigest,
  nativeReceiptName,
  nativeReceiptStagingNames,
  payloadClaimId,
  sourceRowDigest,
} from "./native-source-scope.js";
import {
  fact,
  type Manifest,
  type PlanningAllocation,
  refuseNative,
} from "./native-source-framing.js";
import { physical } from "./native-preservation.js";
import { validatePlanOperation } from "./schema.js";

type Effect = Binding["effect"];
type Selector = { ordinal?: number; name?: string };
type Predecessor = PlanOperation["predecessors"][number];
type Layout = ReadonlyMap<string, { chunks: number }>;
type StageRoots = { sources: string; staging: string };
type IndexKind = "chunk" | "page" | "index";

const rawName = (name: string) => Buffer.from(name).toString("base64");
const evidencePart = /^(.*)-(chunk|page|index)-(0|[1-9][0-9]*)$/u;

export function createOperationPlan(input: {
  scope: Scope;
  manifest: Manifest;
  namespace: string;
  roots: StageRoots;
  layout: Layout;
  allocation: PlanningAllocation;
}) {
  const { scope, manifest, namespace, roots, layout, allocation } = input;
  const count = manifest.entries.length;
  allocation.add(3 * (64 + Int32Array.BYTES_PER_ELEMENT * count));
  const leaders = new Int32Array(count);
  const previousMetadata = new Int32Array(count).fill(-1);
  const previousAlias = new Int32Array(count).fill(-1);
  let finalMetadata = -1;
  let finalAlias = -1;
  let firstDirectoryMetadata = -1;
  allocation.scoped(() => {
    const physicalLeaders = new Map<string, number>();
    for (const entry of manifest.entries) {
      const identity = physical(entry.object);
      const previous = physicalLeaders.get(identity);
      leaders[entry.ordinal] = previous ?? entry.ordinal;
      if (previous === undefined) {
        allocation.charge(identity);
        physicalLeaders.set(identity, entry.ordinal);
      }
    }
  });
  for (const member of payloadSchedule()) {
    if (member.effect === "metadata-epoch") {
      if (
        firstDirectoryMetadata < 0 &&
        manifest.entries[member.ordinal]?.object.kind === "directory"
      )
        firstDirectoryMetadata = member.ordinal;
      previousMetadata[member.ordinal] = finalMetadata;
      finalMetadata = member.ordinal;
    } else if (member.effect === "link-alias") {
      previousAlias[member.ordinal] = finalAlias;
      finalAlias = member.ordinal;
    }
  }
  const witnesses = new WeakSet<PlanOperation>();

  function* payloadSchedule(): Generator<{
    effect: "create-entry" | "link-alias" | "metadata-epoch";
    ordinal: number;
    leader: number;
  }> {
    for (let ordinal = 0; ordinal < count; ordinal++)
      if (leaders[ordinal] === ordinal)
        yield { effect: "create-entry", ordinal, leader: ordinal };
    for (let ordinal = count - 1; ordinal >= 0; ordinal--)
      if (
        leaders[ordinal] === ordinal &&
        manifest.entries[ordinal]?.object.kind !== "directory"
      )
        yield { effect: "metadata-epoch", ordinal, leader: ordinal };
    for (let ordinal = 0; ordinal < count; ordinal++) {
      const leader = leaders[ordinal];
      if (leader !== undefined && leader !== ordinal)
        yield { effect: "link-alias", ordinal, leader };
    }
    for (let ordinal = count - 1; ordinal >= 0; ordinal--)
      if (
        leaders[ordinal] === ordinal &&
        manifest.entries[ordinal]?.object.kind === "directory"
      )
        yield { effect: "metadata-epoch", ordinal, leader: ordinal };
  }

  function attempt(number: number) {
    fact(
      Number.isInteger(number) && number >= 1 && number <= 3,
      "Native operation attempt is outside the frozen plan.",
    );
    const a = Object.freeze(copyAttempt(scope, number));
    const envelope = envelopeClaimId(a),
      evidence = evidenceClaimId(a);

    function record(
      effect: Effect,
      parentClaimId: string,
      rawNameBase64: string,
      input: unknown,
      claimId: string,
      permittedRecords: PlanOperation["permittedRecords"],
      ordinal?: number,
    ): PlanOperation {
      const binding = bindingFor(
        a,
        effect,
        { parentClaimId, rawNameBase64 },
        input,
        claimId,
      );
      return {
        schema: "native-plan-operation/1",
        scope: a,
        binding,
        permittedRecords,
        predecessors: [],
        sourceEntryOrdinal: ordinal === undefined ? null : String(ordinal),
        inputDigest: binding.plannedEffectDigest,
        maximumResultBytes: "1048576",
      };
    }

    function payload(effect: Effect, ordinal: number): PlanOperation {
      const entry = manifest.entries[ordinal],
        leader = leaders[ordinal];
      fact(
        entry && leader !== undefined && entry.ordinal === ordinal,
        "No native payload member has this ordinal.",
      );
      const parent =
        entry.parentOrdinal === null
          ? envelope
          : payloadClaimId(a, entry.parentOrdinal);
      const name = entry.rawNameBase64 ?? rawName("payload");
      const claim = payloadClaimId(a, leader);
      const sourceDigest = sourceRowDigest(entry);
      const alias = ordinal !== leader;
      switch (effect) {
        case "create-entry":
        case "link-alias":
          fact(
            effect === (alias ? "link-alias" : "create-entry"),
            "Payload creation kind differs from its physical leader.",
          );
          return record(
            effect,
            parent,
            name,
            { sourceDigest, leader },
            claim,
            [
              "payload-entry-intent",
              alias ? "payload-alias-claimed" : "payload-object-claimed",
            ],
            ordinal,
          );
        case "entry-parent": {
          const creation = payload(
            alias ? "link-alias" : "create-entry",
            ordinal,
          );
          return record(
            effect,
            parent,
            name,
            { creation: creation.binding.operationId },
            claim,
            ["payload-entry-parent-durable"],
            ordinal,
          );
        }
        case "copy-data":
          fact(
            !alias && entry.object.kind === "regular",
            "Only a regular physical leader has a copy operation.",
          );
          return record(
            effect,
            parent,
            name,
            { sourceDigest, data: entry.data },
            claim,
            ["payload-effect-intent", "payload-effect-durable"],
            ordinal,
          );
        case "metadata-epoch":
          fact(!alias, "Only a physical leader has a metadata epoch.");
          return record(
            effect,
            parent,
            name,
            { sourceDigest, mechanismDigest },
            claim,
            ["payload-metadata-intent", "payload-metadata-durable"],
            ordinal,
          );
        default:
          refuseNative("unsupported-release", "Unknown native payload effect.");
      }
    }

    function part(
      purpose: string,
      kind: IndexKind,
      ordinal: number,
    ): PlanOperation {
      const slot = layout.get(purpose);
      fact(
        slot &&
          Number.isInteger(ordinal) &&
          ordinal >= 0 &&
          ordinal <
            (kind === "chunk"
              ? slot.chunks
              : kind === "page"
                ? Math.ceil(slot.chunks / 512)
                : 1),
        "Evidence part is outside the frozen native plan.",
      );
      return record(
        "write-evidence",
        evidence,
        rawName(`${purpose}-${kind}-${ordinal}`),
        { purpose, kind, ordinal },
        digest({ a, purpose, kind, ordinal }),
        [
          "native-evidence-intent",
          "native-evidence-claimed",
          "native-evidence-durable",
        ],
      );
    }

    const seal = (purpose: string) =>
      record(
        "seal-evidence",
        evidence,
        rawName(`${purpose}-index-0`),
        { purpose },
        digest({ a, purpose, sealed: true }),
        ["native-evidence-sealed"],
      );

    function base(effect: Effect, selector: Selector = {}): PlanOperation {
      const { name, ordinal } = selector;
      if (ordinal !== undefined) return payload(effect, ordinal);
      switch (effect) {
        case "reserve-stage":
          return record(
            effect,
            roots.staging,
            rawName(a.attemptId),
            { final: scope.candidateId },
            envelope,
            ["native-stage-reserved"],
          );
        case "create-envelope": {
          const common = [
            [namespace, "native-sources", roots.sources],
            [roots.sources, ".staging", roots.staging],
            [roots.staging, a.attemptId, envelope],
            [envelope, "evidence", evidence],
          ] as const;
          const slot = common.find((value) => value[1] === name);
          fact(slot, "Strict native directory is outside the frozen plan.");
          return record(
            effect,
            slot[0],
            rawName(slot[1]),
            { strictDirectory: slot[2] },
            slot[2],
            ["native-strict-claim-bound"],
          );
        }
        case "entry-parent":
          fact(
            name === undefined || name === a.attemptId,
            "Unknown stage durability boundary.",
          );
          return record(
            effect,
            roots.staging,
            rawName(a.attemptId),
            { stage: envelope },
            envelope,
            ["native-stage-parent-durable"],
          );
        case "write-evidence":
        case "seal-evidence": {
          const parsed = evidencePart.exec(name ?? "");
          const purpose = parsed?.[1],
            kind = parsed?.[2];
          fact(
            parsed &&
              purpose &&
              (kind === "chunk" || kind === "page" || kind === "index"),
            "Invalid native evidence slot.",
          );
          const index = Number(parsed[3]);
          if (effect === "write-evidence") return part(purpose, kind, index);
          fact(
            kind === "index" && index === 0 && layout.has(purpose),
            "Native seal lacks its frozen index slot.",
          );
          return seal(purpose);
        }
        case "preservation":
          return record(
            effect,
            envelope,
            rawName("payload"),
            { source: scope.intentDigest },
            payloadClaimId(a, 0),
            ["native-preservation-durable"],
          );
        case "promotion":
          return record(
            effect,
            roots.staging,
            rawName(a.attemptId),
            { final: scope.candidateId },
            envelope,
            ["native-promotion-intent", "native-promotion-observed"],
          );
        case "promotion-parent": {
          fact(
            name === a.attemptId || name === scope.candidateId,
            "Unknown native promotion parent.",
          );
          const side = name === a.attemptId ? "staging" : "final";
          return record(
            effect,
            side === "staging" ? roots.staging : roots.sources,
            rawName(name),
            { side },
            envelope,
            ["native-promotion-parent-durable"],
          );
        }
        case "receipt":
          return record(
            effect,
            envelope,
            rawName(nativeReceiptName),
            { source: scope.intentDigest, staging: nativeReceiptStagingNames },
            digest({ a, receipt: true }),
            [
              "native-receipt-intent",
              "native-receipt-claimed",
              "native-receipt-settled",
            ],
          );
        case "admission":
          return record(
            effect,
            roots.sources,
            rawName(scope.candidateId),
            { source: scope.intentDigest },
            envelope,
            ["native-source-admitted"],
          );
        case "retain-attempt":
          return record(
            effect,
            roots.staging,
            rawName(a.attemptId),
            { retain: true },
            envelope,
            ["native-attempt-retained"],
          );
        default:
          refuseNative(
            "unsupported-release",
            "Unknown native acquisition effect.",
          );
      }
    }

    function predecessor(effect: Effect, selector: Selector = {}): Predecessor {
      const operation = base(effect, selector),
        recordKind = operation.permittedRecords.at(-1);
      fact(recordKind, "Native predecessor has no durable record.");
      return { operationId: operation.binding.operationId, recordKind };
    }

    function operation(
      effect: Effect,
      selector: Selector = {},
      issue = false,
    ): PlanOperation {
      const value = base(effect, selector);
      const { ordinal, name } = selector;
      const stage = () => predecessor("entry-parent");
      const append = (...prerequisites: Predecessor[]) =>
        value.predecessors.push(...prerequisites);
      switch (effect) {
        case "entry-parent":
          append(
            ordinal === undefined
              ? predecessor("reserve-stage")
              : predecessor(
                  leaders[ordinal] === ordinal ? "create-entry" : "link-alias",
                  { ordinal },
                ),
          );
          break;
        case "create-entry":
          append(stage());
          break;
        case "link-alias": {
          const leader = ordinal === undefined ? undefined : leaders[ordinal];
          fact(
            ordinal !== undefined && leader !== undefined,
            "Alias must name a bound leader.",
          );
          append(stage(), predecessor("metadata-epoch", { ordinal: leader }));
          const previous = previousAlias[ordinal];
          if (previous !== undefined && previous >= 0)
            append(predecessor("entry-parent", { ordinal: previous }));
          break;
        }
        case "copy-data":
        case "metadata-epoch": {
          fact(
            ordinal !== undefined,
            "Native data or metadata lacks its member ordinal.",
          );
          append(predecessor("entry-parent", { ordinal }));
          if (effect === "metadata-epoch") {
            if (manifest.entries[ordinal]?.object.kind === "regular")
              append(predecessor("copy-data", { ordinal }));
            const previous = previousMetadata[ordinal];
            if (previous !== undefined && previous >= 0)
              append(predecessor("metadata-epoch", { ordinal: previous }));
            if (ordinal === firstDirectoryMetadata && finalAlias >= 0)
              append(predecessor("entry-parent", { ordinal: finalAlias }));
          }
          break;
        }
        case "write-evidence":
          append(stage());
          break;
        case "seal-evidence":
          fact(name !== undefined, "Native seal lacks its index name.");
          append(predecessor("write-evidence", { name }));
          break;
        case "preservation":
          for (const purpose of layout.keys())
            append(
              predecessor("seal-evidence", { name: `${purpose}-index-0` }),
            );
          if (finalMetadata >= 0)
            append(predecessor("metadata-epoch", { ordinal: finalMetadata }));
          break;
        case "promotion":
          append(predecessor("preservation"));
          break;
        case "promotion-parent":
          append(predecessor("promotion"));
          break;
        case "receipt":
          append(
            predecessor("promotion-parent", { name: a.attemptId }),
            predecessor("promotion-parent", { name: scope.candidateId }),
          );
          break;
        case "admission":
          append(predecessor("receipt"));
          break;
      }
      fact(
        value.predecessors.length <= maximumPlanPredecessors(effect) &&
          validatePlanOperation(value),
        "Streamed native operation differs from the frozen graph.",
      );
      if (issue) {
        Object.freeze(value.binding.location);
        Object.freeze(value.binding);
        Object.freeze(value.permittedRecords);
        for (const prior of value.predecessors) Object.freeze(prior);
        Object.freeze(value.predecessors);
        witnesses.add(Object.freeze(value));
      }
      return value;
    }

    function* rows(): Generator<PlanOperation> {
      yield operation("reserve-stage");
      for (const name of [
        "native-sources",
        ".staging",
        a.attemptId,
        "evidence",
      ])
        yield operation("create-envelope", { name });
      yield operation("entry-parent");
      for (const { effect, ordinal } of payloadSchedule()) {
        yield operation(effect, { ordinal });
        if (effect === "metadata-epoch") continue;
        yield operation("entry-parent", { ordinal });
        if (
          effect === "create-entry" &&
          manifest.entries[ordinal]?.object.kind === "regular"
        )
          yield operation("copy-data", { ordinal });
      }
      for (const [purpose, { chunks }] of layout) {
        for (let ordinal = 0; ordinal < chunks; ordinal++)
          yield operation("write-evidence", {
            name: `${purpose}-chunk-${ordinal}`,
          });
        for (let ordinal = 0; ordinal < Math.ceil(chunks / 512); ordinal++)
          yield operation("write-evidence", {
            name: `${purpose}-page-${ordinal}`,
          });
        yield operation("write-evidence", { name: `${purpose}-index-0` });
        yield operation("seal-evidence", { name: `${purpose}-index-0` });
      }
      yield operation("preservation");
      yield operation("promotion");
      yield operation("promotion-parent", { name: a.attemptId });
      yield operation("promotion-parent", { name: scope.candidateId });
      yield operation("receipt");
      yield operation("admission");
      yield operation("retain-attempt");
    }
    return { operation, rows };
  }

  return {
    forAttempt(number: number) {
      const selected = attempt(number);
      return {
        operation: (effect: Effect, selector?: Selector) =>
          selected.operation(effect, selector, true),
        rows: selected.rows,
        payloadSchedule,
      };
    },
    accepts: (operation: PlanOperation) => witnesses.has(operation),
    *[Symbol.iterator]() {
      for (let number = 1; number <= 3; number++) yield* attempt(number).rows();
    },
  };
}
