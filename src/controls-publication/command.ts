import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { ExternalCatalogRole } from "./external-catalog.js";
import {
  createNativeSourceService,
  createPublicationService,
} from "./index.js";
import {
  isNamedPlacementCommand,
  runNamedPlacementCommand,
} from "./native-named-placement-command.js";

const externalCatalogActions = new Map<string, ExternalCatalogRole>([
  ["inspect-external-catalog", "empty"],
  ["plan-external-catalog-bootstrap", "bootstrap-plan"],
  ["bootstrap-external-catalog", "bootstrap"],
  ["plan-enrolled-native-source", "acquisition-plan"],
  ["acquire-enrolled-native-source", "acquisition"],
  ["inspect-enrolled-native-source", "acquisition"],
  ["plan-enrolled-generated-candidate", "genesis"],
  ["create-enrolled-generated-candidate", "genesis"],
  ["inspect-enrolled-generated-candidate", "genesis"],
  ["publish-enrolled-contract9-generation", "publication"],
  ["inspect-enrolled-contract9-generation", "publication"],
]);
const enclosedNamedActions = {
  "prepare-enrolled-named-placement": "prepare",
  "apply-enrolled-named-placement": "apply",
  "retry-enrolled-named-placement": "retry",
  "inspect-enrolled-named-placement": "inspect",
} as const;

export async function runControlsPublicationCommand(
  arguments_: string[],
): Promise<void> {
  const operation = arguments_[0];
  if (
    operation === "compile-enrolled-verification" ||
    operation === "run-enrolled-verification"
  ) {
    const [_, flag, path] = arguments_;
    if (arguments_.length !== 3 || flag !== "--input" || !path)
      throw new Error("Supply one verification packet with --input.");
    const { runExternalVerification } = await import("./external-catalog.js");
    const { report, failed } = await runExternalVerification(
      operation === "compile-enrolled-verification" ? "compile" : "run",
      path,
    );
    process.stdout.write(JSON.stringify(report) + "\n");
    if (failed) process.exitCode = 2;
    return;
  }
  if (operation && Object.hasOwn(enclosedNamedActions, operation)) {
    const parsed = parseArgs({
      args: arguments_.slice(1),
      strict: true,
      allowPositionals: false,
      options: { group: { type: "string" }, json: { type: "boolean" } },
    });
    const group = parsed.values.group;
    if (
      typeof group !== "string" ||
      !/^[1-6]$/u.test(group) ||
      arguments_.filter(
        (value) => value === "--group" || value.startsWith("--group="),
      ).length !== 1
    )
      throw new Error("One enrolled placement group is required.");
    const { inspectExternalCatalog } = await import("./external-catalog.js");
    const report = await inspectExternalCatalog(
      "named-placement",
      false,
      "plan",
      {
        action:
          enclosedNamedActions[operation as keyof typeof enclosedNamedActions],
        groupIndex: Number(group) - 1,
      },
    );
    process.stdout.write(`${JSON.stringify(report)}\n`);
    if (["refused", "owner-failure", "recovery-required"].includes(report.kind))
      process.exitCode = 2;
    return;
  }
  if (isNamedPlacementCommand(operation))
    return runNamedPlacementCommand(operation, arguments_.slice(1));
  const catalogRole = externalCatalogActions.get(operation ?? "");
  if (catalogRole !== undefined) {
    if (
      arguments_.slice(1).some((argument) => argument !== "--json") ||
      arguments_.length > 2
    )
      throw new Error("Unsupported external catalog command arguments.");
    const { inspectExternalCatalog } = await import("./external-catalog.js");
    const result = await inspectExternalCatalog(
      catalogRole,
      operation === "inspect-enrolled-native-source",
      operation === "create-enrolled-generated-candidate"
        ? "create"
        : operation === "inspect-enrolled-generated-candidate"
          ? "inspect"
          : "plan",
      undefined,
      operation === "publish-enrolled-contract9-generation"
        ? "publish"
        : "inspect",
    );
    process.stdout.write(`${JSON.stringify(result)}\n`);
    if (["refused", "owner-failure", "recovery-required"].includes(result.kind))
      process.exitCode = 2;
    return;
  }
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
