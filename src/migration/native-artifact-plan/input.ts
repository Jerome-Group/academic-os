import { Ajv } from "ajv";
import { readStrictJson } from "../../controls/strict-json.js";
import { validateNamingRequest } from "../../naming/schema-registry.js";
import type { NamingRequest, OccupiedPath } from "../../naming/types.js";

const maximumMembers = 2_048;
const digest = { type: "string", pattern: "^[a-f0-9]{64}$" };
const pathHex = { type: "string", pattern: "^(?:[a-f0-9]{2})*$" };
const size = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER };

function object(properties: Record<string, unknown>) {
  return {
    type: "object",
    additionalProperties: false,
    properties,
    required: Object.keys(properties),
  };
}

type Directory = { kind: "directory"; pathHex: string };
export type RegularMember = {
  kind: "regular";
  pathHex: string;
  byteLength: number;
  byteSha256: string;
};
export type SourceMember = Directory | RegularMember;

const retentionReasons = [
  "reserved-control",
  "unchanged-material",
  "mount-artifact",
] as const;

export type RetainedMember = {
  pathHex: string;
  reason: (typeof retentionReasons)[number];
  evidence: [string, ...string[]];
};

type PacketObservations = {
  source: {
    rootId: string;
    admissionSha256: string;
    receiptSha256: string;
    manifestSha256: string;
    preservationPolicySha256: string;
    members: SourceMember[];
  };
  destination: {
    rootId: string;
    headSha256: string | null;
    occupiedPaths: OccupiedPath[];
  };
};

type Packet = PacketObservations &
  ({ schemaVersion: 1 } | { schemaVersion: 2; retain: RetainedMember[] });

const observations = {
  source: object({
    rootId: digest,
    admissionSha256: digest,
    receiptSha256: digest,
    manifestSha256: digest,
    preservationPolicySha256: digest,
    members: {
      type: "array",
      minItems: 1,
      maxItems: maximumMembers,
      items: {
        oneOf: [
          object({ kind: { const: "directory" }, pathHex }),
          object({
            kind: { const: "regular" },
            pathHex,
            byteLength: size,
            byteSha256: digest,
          }),
        ],
      },
    },
  }),
  destination: object({
    rootId: digest,
    headSha256: { anyOf: [digest, { type: "null" }] },
    occupiedPaths: {
      type: "array",
      maxItems: maximumMembers,
      items: object({
        path: { type: "string" },
        kind: { enum: ["file", "directory", "native-bundle"] },
      }),
    },
  }),
  naming: { type: "object" },
};

const validatePacket = new Ajv({ strict: true }).compile<
  Packet & { naming: unknown }
>({
  oneOf: [
    object({ schemaVersion: { const: 1 }, ...observations }),
    object({
      schemaVersion: { const: 2 },
      ...observations,
      retain: {
        type: "array",
        maxItems: maximumMembers,
        items: object({
          pathHex,
          reason: { enum: retentionReasons },
          evidence: {
            type: "array",
            minItems: 1,
            maxItems: 16,
            uniqueItems: true,
            items: { type: "string", minLength: 1, maxLength: 2_048 },
          },
        }),
      },
    }),
  ],
});

export function parseArtifactPlanPacket(
  bytes: Uint8Array,
): (Packet & { naming: NamingRequest }) | undefined {
  const read = readStrictJson(bytes, "native artifact migration packet");
  if (
    read.kind !== "read" ||
    !validatePacket(read.value) ||
    !validateNamingRequest(read.value.naming)
  )
    return undefined;
  return { ...read.value, naming: read.value.naming };
}
