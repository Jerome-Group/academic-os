import type { SchemaOperationTool } from "../operations/types.js";
import {
  createPublicationService,
  createNativeSourceService,
} from "./index.js";
import type { RuntimeContext } from "./owner.js";
import {
  validateCreateInput,
  validateInspectInput,
  validatePublishInput,
  wireSchema,
  nativeWireSchema,
  validateNativeCreateInput,
  validateNativeRetryInput,
  validateNativeInspectInput,
} from "./schema.js";

export function createPublicationTools(
  context: RuntimeContext = { exclusionPaths: [] },
): SchemaOperationTool[] {
  const service = createPublicationService(context);
  const native = createNativeSourceService(context);
  return [
    {
      kind: "schema",
      name: "controls_create_native_source",
      title: "Acquire immutable native migration source",
      description:
        "Copy one installed private source slot into a checked immutable migration input. Requires a claimed installed policy.",
      inputSchema: nativeWireSchema("CreateInput"),
      async call(input) {
        if (!validateNativeCreateInput(input)) return invalidNative();
        const report = await native.create(input);
        return { report, failed: report.kind !== "admitted" };
      },
    },
    {
      kind: "schema",
      name: "controls_retry_native_source",
      title: "Retry native source acquisition",
      description:
        "Resume the original retained request or return its exact owned historical receipt.",
      inputSchema: nativeWireSchema("RetryInput"),
      async call(input) {
        if (!validateNativeRetryInput(input)) return invalidNative();
        const report = await native.retry(input);
        return { report, failed: report.kind !== "admitted" };
      },
    },
    {
      kind: "schema",
      name: "controls_inspect_native_source",
      title: "Inspect native migration source",
      description:
        "Read a request or candidate through the existing gate. Reports retained or checked source-only output without settlement.",
      inputSchema: nativeWireSchema("InspectInput"),
      async call(input) {
        if (!validateNativeInspectInput(input)) return invalidNative();
        const report = await native.inspect(input);
        return {
          report,
          failed:
            report.kind !== "absent" &&
            report.kind !== "pending" &&
            report.kind !== "source-only",
        };
      },
    },
    {
      kind: "schema",
      name: "controls_create_generated_candidate",
      title: "Create generated Module candidate",
      description:
        "Create a private host-owned Module candidate from exact identity bytes. No existing target admission.",
      inputSchema: wireSchema("CreateWireInput"),
      async call(input) {
        if (!validateCreateInput(input)) return invalid();
        const report = await service.create({
          requestId: input.requestId,
          identityBytes: Buffer.from(input.identityBytesBase64, "base64"),
        });
        return { report, failed: report.kind !== "created" };
      },
    },
    {
      kind: "schema",
      name: "controls_publish_generation",
      title: "Publish complete generated Module controls",
      description:
        "Publish a complete version 1 Contract 8 bundle, or an initial version 2 Contract 9 bundle with an absent expectation, to a generated candidate.",
      inputSchema: wireSchema("PublishWireInput"),
      async call(input) {
        if (!validatePublishInput(input)) return invalid();
        const report = await service.publish({
          candidateId: input.candidateId,
          requestId: input.requestId,
          expectedHead: input.expectedHead,
          bundleBytes: Buffer.from(input.inputBytesBase64, "base64"),
        });
        return { report, failed: report.kind !== "published" };
      },
    },
    {
      kind: "schema",
      name: "controls_inspect_candidate",
      title: "Inspect generated Module controls",
      description:
        "Read current or pinned complete controls under an existing gate. Does not initialize or settle publisher data.",
      inputSchema: wireSchema("InspectWireInput"),
      async call(input) {
        if (!validateInspectInput(input)) return invalid();
        const report = await service.inspect(input);
        return {
          report,
          failed: report.kind !== "empty" && report.kind !== "inspected",
        };
      },
    },
  ];
}

function invalid() {
  return {
    report: {
      kind: "refused",
      code: "invalid-controls",
      evidence: ["Input does not match the strict publication action schema."],
    },
    failed: true,
  };
}

function invalidNative() {
  return {
    report: {
      kind: "refused",
      code: "invalid-input",
      evidence: ["Input does not match the strict native acquisition schema."],
    },
    failed: true,
  };
}
