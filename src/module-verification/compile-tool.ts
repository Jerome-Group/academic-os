import { existsSync } from "node:fs";
import type {
  CompileResult,
  WireAction,
} from "../controls/generated/module-verification-1.js";
import type { SchemaOperationTool } from "../operations/types.js";
import { compileVerificationSnapshot } from "./compile.js";
import { moduleVerificationRunTool } from "./run-tool.js";
import { moduleVerificationCompileToolName } from "./tool-name.js";
import {
  malformed,
  maximumVerificationBytes,
  parseVerification,
  VerificationFailure,
  verificationProblem,
  verificationWireSchema,
} from "./packets.js";

export function configuredModuleVerificationTools(): SchemaOperationTool[] {
  const installed = [
    "release/anchor.json",
    "release/package.json",
    "fixtures/accepted-manifests.json",
  ];
  if (
    process.versions.node.split(".")[0] !== "24" ||
    !installed.every((name) =>
      existsSync(new URL("./" + name, import.meta.url)),
    )
  )
    return [];
  const tools = [moduleVerificationCompileTool()];
  if (existsSync(new URL("./run-retention/anchor.json", import.meta.url)))
    tools.push(moduleVerificationRunTool());
  return tools;
}

export function moduleVerificationCompileTool(): SchemaOperationTool {
  const inputSchema = verificationWireSchema("WireAction");
  return {
    kind: "schema",
    name: moduleVerificationCompileToolName,
    title: "Compile Module verification kit",
    description:
      "Return the structural kit for an exact admitted synthetic Module snapshot.",
    inputSchema: {
      ...inputSchema,
      allOf: [
        ...(Array.isArray(inputSchema.allOf) ? inputSchema.allOf : []),
        { properties: { action: { const: "compile" } } },
      ],
    },
    outputSchema: verificationWireSchema("CompileResult"),
    maximumResponseBytes: maximumVerificationBytes - 1,
    async call(input, envelope) {
      let report: CompileResult;
      try {
        const packet = parseVerification<WireAction>(input, "WireAction");
        if (packet.action !== "compile")
          malformed("Expected a compile action.");
        report = compileVerificationSnapshot(packet.snapshot);
        const id = envelope?.jsonRpcId ?? null;
        const payload = JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(report) }],
            structuredContent: report,
            isError: report.kind !== "compiled",
          },
        });
        const actualBytes = Buffer.byteLength(payload);
        if (actualBytes >= maximumVerificationBytes)
          throw new VerificationFailure({
            kind: "packet-overflow",
            direction: "response",
            actualBytes,
            limitBytes: maximumVerificationBytes - 1,
          });
      } catch (error) {
        report = verificationProblem(error);
      }
      return { report, failed: report.kind !== "compiled" };
    },
  };
}
