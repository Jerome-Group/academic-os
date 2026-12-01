import type { RunResult } from "../controls/generated/module-verification-1.js";
import type { SchemaOperationTool } from "../operations/types.js";
import { executeVerificationRun } from "./execute-run.js";
import {
  malformed,
  maximumVerificationBytes,
  verificationProblem,
  verificationWireSchema,
} from "./packets.js";
import { moduleVerificationRunToolName } from "./tool-name.js";
import { verificationFailed } from "./verification-report.js";

export function moduleVerificationRunTool(): SchemaOperationTool {
  const schema = verificationWireSchema("WireAction");
  return {
    kind: "schema",
    name: moduleVerificationRunToolName,
    title: "Run synthetic Module verification",
    description:
      "Run exact admitted synthetic checks and retain private evidence.",
    inputSchema: {
      ...schema,
      allOf: [
        ...(Array.isArray(schema.allOf) ? schema.allOf : []),
        { properties: { action: { const: "run" } } },
      ],
    },
    outputSchema: verificationWireSchema("RunResult"),
    maximumResponseBytes: maximumVerificationBytes - 1,
    async call(input, envelope) {
      let report: RunResult;
      try {
        const id = envelope?.jsonRpcId ?? null;
        if (
          (typeof id === "string" && !id.isWellFormed()) ||
          (typeof id === "number" && !Number.isFinite(id)) ||
          Buffer.byteLength(JSON.stringify(id)) > 258
        )
          malformed(
            "The Module verification request ID cannot be returned safely.",
          );
        report = await executeVerificationRun(input);
      } catch (error) {
        report = verificationProblem(error);
      }
      return { report, failed: verificationFailed(report) };
    },
  };
}
