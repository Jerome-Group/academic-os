export interface OperationToolField {
  name: string;
  description: string;
  required?: true;
}

// What a tool did, in the shape its report already takes, plus the one thing the protocol needs
// to know about it: an operation that did not do what was asked reaches the calling agent as an
// error result, so a parked push is visible without the agent having to read the report for it.
export interface OperationToolResult {
  report: unknown;
  failed: boolean;
}

export interface OperationTool {
  name: string;
  title: string;
  description: string;
  fields: readonly OperationToolField[];
  call(input: ReadonlyMap<string, string>): Promise<OperationToolResult>;
}

export interface SchemaOperationTool {
  kind: "schema";
  name: string;
  title: string;
  description: string;
  inputSchema: { type: "object"; [key: string]: unknown };
  maximumResponseBytes?: number;
  outputSchema?: { type: "object"; [key: string]: unknown };
  call(
    input: unknown,
    envelope?: { jsonRpcId: string | number | null },
  ): Promise<OperationToolResult>;
}

export type ServedOperationTool = OperationTool | SchemaOperationTool;

export interface McpServerInfo {
  name: string;
  title: string;
  version: string;
}

export interface JsonRpcError {
  code: number;
  message: string;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: JsonRpcError;
}
