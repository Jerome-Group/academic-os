import { resolve } from "node:path";
import { dashboardPort, serve } from "../dashboard/server.js";
import { snapshot } from "../dashboard/snapshot.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

export const dashboardUsage = [
  "dashboard status --config <path> [--json]",
  "dashboard serve --config <path> [--port <port>] [--json]",
];
export async function runDashboardCommand(args: string[]) {
  const action = args[0],
    usage = dashboardUsage.join("\n");
  if (action !== "status" && action !== "serve")
    throw new OperationalError("invalid-arguments", usage);
  const { values } = parseArgumentTokens({
    arguments: args,
    command: action,
    valueFlags: action === "serve" ? ["--config", "--port"] : ["--config"],
    booleanFlags: ["--json"],
    usage,
  });
  const path = values.get("--config");
  const raw = values.get("--port") ?? String(dashboardPort);
  if (!path || !/^(?:0|[1-9][0-9]{0,4})$/u.test(raw) || Number(raw) > 65535)
    throw new OperationalError("invalid-arguments", usage);
  try {
    if (action === "status") {
      process.stdout.write(
        `${JSON.stringify(await snapshot(resolve(path)), null, 2)}\n`,
      );
    } else {
      const { url } = await serve(resolve(path), Number(raw));
      process.stdout.write(`${JSON.stringify({ schemaVersion: 1, url })}\n`);
    }
  } catch {
    throw new OperationalError(
      "operational-failure",
      "Check the academic configuration, local storage and dashboard port.",
    );
  }
}
