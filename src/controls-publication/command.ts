import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readMigrationPacketBytes } from "../migration/read-migration-packet.js";
import {
  createPublicationService,
  createNativeSourceService,
} from "./index.js";
import { prepareNamedPlacement } from "./native-named-placement-preparation.js";

export async function runControlsPublicationCommand(
  arguments_: string[],
): Promise<void> {
  const operation = arguments_[0];
  const { values } = parseArgs({
    args: arguments_.slice(1),
    strict: true,
    allowPositionals: false,
    options: {
      json: { type: "boolean" },
      request: { type: "string" },
      candidate: { type: "string" },
      identity: { type: "string" },
      bundle: { type: "string" },
      generation: { type: "string" },
      "expect-absent": { type: "boolean" },
      "expected-head": { type: "string" },
      "source-key": { type: "string" },
      "source-candidate": { type: "string" },
      packet: { type: "string" },
      "template-acceptance": { type: "string" },
      "template-acceptance-sha256": { type: "string" },
      operation: { type: "string" },
      "operation-sha256": { type: "string" },
    },
  });
  const permitted =
    operation === "create-generated-candidate"
      ? ["json", "request", "identity"]
      : operation === "publish-generation"
        ? [
            "json",
            "request",
            "candidate",
            "bundle",
            "expect-absent",
            "expected-head",
          ]
        : operation === "inspect-candidate"
          ? ["json", "candidate", "generation"]
          : operation === "create-native-source"
            ? ["json", "request", "source-key"]
            : operation === "retry-native-source"
              ? ["json", "request"]
              : operation === "inspect-native-source"
                ? ["json", "request", "candidate"]
                : operation === "prepare-named-placement"
                  ? [
                      "json",
                      "request",
                      "candidate",
                      "source-candidate",
                      "packet",
                      "template-acceptance",
                      "template-acceptance-sha256",
                      "operation",
                      "operation-sha256",
                    ]
                  : [];
  if (
    !permitted.length ||
    Object.keys(values).some((key) => !permitted.includes(key))
  )
    throw new Error("Unsupported controls publication command or option.");
  function required(value: string | undefined, name: string): string {
    if (!value) throw new Error(`Missing --${name}.`);
    return value;
  }
  if (operation === "prepare-named-placement") {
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
    const [template, templateAcceptance] = await Promise.all(
      [packetPath, acceptancePath].map((path) =>
        readMigrationPacketBytes(path).catch(() => undefined),
      ),
    );
    const report =
      template && templateAcceptance
        ? await prepareNamedPlacement({
            requestId: required(values.request, "request"),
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
            operationOrdinal: Number(ordinal),
            operationSha256: required(
              values["operation-sha256"],
              "operation-sha256",
            ),
            context: {
              exclusionPaths: [
                dirname(resolve(packetPath)),
                dirname(resolve(acceptancePath)),
              ],
            },
          })
        : {
            kind: "refused",
            code: "invalid-controls",
            evidence: ["Named placement inputs are unavailable."],
            effects: [],
          };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (report.kind === "refused" || report.kind === "recovery-required")
      process.exitCode = 2;
    return;
  }
  if (
    [
      "create-native-source",
      "retry-native-source",
      "inspect-native-source",
    ].includes(operation ?? "")
  ) {
    const native = createNativeSourceService();
    const report =
      operation === "create-native-source"
        ? await native.create({
            requestId: required(values.request, "request"),
            sourceKey: required(values["source-key"], "source-key"),
            expectedBinding: null,
          })
        : operation === "retry-native-source"
          ? await native.retry({
              requestId: required(values.request, "request"),
            })
          : values.request !== undefined && values.candidate === undefined
            ? await native.inspect({
                kind: "request",
                requestId: values.request,
              })
            : values.candidate !== undefined && values.request === undefined
              ? await native.inspect({
                  kind: "candidate",
                  candidateId: values.candidate,
                })
              : {
                  kind: "refused",
                  code: "invalid-input",
                  evidence: [
                    "Supply exactly one --request or --candidate selector.",
                  ],
                };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (["refused", "recovery-required", "owner-failure"].includes(report.kind))
      process.exitCode = 2;
    return;
  }
  const source =
    operation === "create-generated-candidate"
      ? required(values.identity, "identity")
      : operation === "publish-generation"
        ? required(values.bundle, "bundle")
        : undefined;
  const service = createPublicationService({
    exclusionPaths: source === undefined ? [] : [dirname(resolve(source))],
  });
  const report =
    operation === "create-generated-candidate"
      ? await service.create({
          requestId: required(values.request, "request"),
          identityBytes: await readFile(required(source, "identity")),
        })
      : operation === "publish-generation"
        ? await service.publish({
            candidateId: required(values.candidate, "candidate"),
            requestId: required(values.request, "request"),
            expectedHead:
              values["expect-absent"] === true &&
              values["expected-head"] === undefined
                ? { kind: "absent" }
                : values["expect-absent"] === undefined &&
                    values["expected-head"] !== undefined
                  ? { kind: "digest", headByteSha256: values["expected-head"] }
                  : (() => {
                      throw new Error(
                        "Supply exactly one of --expect-absent or --expected-head.",
                      );
                    })(),
            bundleBytes: await readFile(required(source, "bundle")),
          })
        : await service.inspect({
            candidateId: required(values.candidate, "candidate"),
            selection:
              values.generation === undefined
                ? { kind: "current" }
                : { kind: "pinned", generationId: values.generation },
          });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (report.kind === "refused" || report.kind === "recovery-required")
    process.exitCode = 2;
}
