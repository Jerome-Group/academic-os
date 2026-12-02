import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readMigrationPacketBytes } from "../migration/read-migration-packet.js";
import {
  applyNamedPlacement,
  inspectNamedPlacement,
  inspectNamedPlacementSourceMetadata,
  retryNamedPlacement,
} from "./native-named-placement.js";
import { prepareNamedPlacement } from "./native-named-placement-preparation.js";

const preparation = [
  "json",
  "request",
  "candidate",
  "source-candidate",
  "packet",
  "template-acceptance",
  "template-acceptance-sha256",
  "operation",
  "operation-sha256",
  "subtree",
];
const commands = {
  "prepare-named-placement": [
    ...preparation,
    "preserve-paired-source-metadata",
  ],
  "apply-named-placement": [
    ...preparation,
    "approval",
    "preserve-paired-source-metadata",
  ],
  "retry-named-placement": [
    "json",
    "request",
    "preserve-paired-source-metadata",
  ],
  "inspect-named-placement": [
    "json",
    "request",
    "settlement-sha256",
    "source-metadata",
  ],
};
type Command = keyof typeof commands;

export function isNamedPlacementCommand(
  value: string | undefined,
): value is Command {
  return value !== undefined && Object.hasOwn(commands, value);
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`Missing --${name}.`);
  return value;
}

export async function runNamedPlacementCommand(
  command: Command,
  args: string[],
) {
  const { values } = parseArgs({
    args,
    strict: true,
    allowPositionals: false,
    options: {
      json: { type: "boolean" },
      request: { type: "string" },
      candidate: { type: "string" },
      "source-candidate": { type: "string" },
      packet: { type: "string" },
      "template-acceptance": { type: "string" },
      "template-acceptance-sha256": { type: "string" },
      operation: { type: "string" },
      "operation-sha256": { type: "string" },
      subtree: { type: "boolean" },
      approval: { type: "string" },
      "settlement-sha256": { type: "string" },
      "source-metadata": { type: "boolean" },
      "preserve-paired-source-metadata": { type: "boolean" },
    },
  });
  if (Object.keys(values).some((key) => !commands[command].includes(key)))
    throw new Error("Unsupported named placement option.");
  const requestId = required(values.request, "request");
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(requestId))
    throw new Error("Named placement requires a canonical request identifier.");
  const report = await (async () => {
    const emptyContext = { exclusionPaths: [] };
    const preservePairedSourceMetadata = values[
      "preserve-paired-source-metadata"
    ]
      ? (true as const)
      : undefined;
    if (command === "retry-named-placement")
      return retryNamedPlacement(
        requestId,
        emptyContext,
        preservePairedSourceMetadata,
      );
    if (command === "inspect-named-placement") {
      const expectedSettlementSha256 = required(
        values["settlement-sha256"],
        "settlement-sha256",
      );
      if (!/^[a-f0-9]{64}$/u.test(expectedSettlementSha256))
        throw new Error("Named placement requires an exact settlement digest.");
      const inspect = values["source-metadata"]
        ? inspectNamedPlacementSourceMetadata
        : inspectNamedPlacement;
      return inspect({ requestId, expectedSettlementSha256 }, emptyContext);
    }
    const packetPath = required(values.packet, "packet");
    const acceptancePath = required(
      values["template-acceptance"],
      "template-acceptance",
    );
    const ordinal = required(values.operation, "operation");
    if (!/^(?:0|[1-9][0-9]{0,5})$/u.test(ordinal))
      throw new Error(
        "Named placement requires a canonical operation ordinal.",
      );
    const apply = command === "apply-named-placement";
    const paths = apply
      ? [packetPath, acceptancePath, required(values.approval, "approval")]
      : [packetPath, acceptancePath];
    const [template, templateAcceptance, approvalBytes] = await Promise.all(
      paths.map((path) =>
        readMigrationPacketBytes(path).catch(() => undefined),
      ),
    );
    if (!template || !templateAcceptance || (apply && !approvalBytes))
      return {
        kind: "refused",
        code: "invalid-controls",
        evidence: ["Named placement inputs are unavailable."],
      } as const;
    const input = {
      requestId,
      destinationCandidateId: required(values.candidate, "candidate"),
      sourceCandidateId: required(
        values["source-candidate"],
        "source-candidate",
      ),
      template,
      templateAcceptance,
      templateAcceptanceSha256: required(
        values["template-acceptance-sha256"],
        "template-acceptance-sha256",
      ),
      subtree: values.subtree === true,
      ...(preservePairedSourceMetadata ? { preservePairedSourceMetadata } : {}),
      operationOrdinal: Number(ordinal),
      operationSha256: required(values["operation-sha256"], "operation-sha256"),
      context: { exclusionPaths: paths.map((path) => dirname(resolve(path))) },
    };
    return approvalBytes
      ? applyNamedPlacement({ ...input, approvalBytes })
      : prepareNamedPlacement(input);
  })();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (report.kind === "refused" || report.kind === "recovery-required")
    process.exitCode = 2;
}
