import { OperationalError } from "../operational-error.js";
import { parseTransportJson } from "../operations/parse-transport-json.js";
import {
  type FinishReport,
  FinishRequestError,
  runConfiguredFinish,
} from "./configured.js";

export const MAX_FINISH_REQUEST_BYTES = 1_048_576;

export function parseFinishDocument(bytes: Uint8Array): unknown {
  if (bytes.byteLength > MAX_FINISH_REQUEST_BYTES) {
    throw new OperationalError(
      "invalid-arguments",
      "The Finish request exceeds 1 MiB.",
    );
  }
  try {
    return parseTransportJson(bytes);
  } catch {
    throw new OperationalError(
      "invalid-arguments",
      "Supply one UTF-8 Finish JSON document with unique object keys.",
    );
  }
}

export async function submitFinish(
  configPath: string,
  request: unknown,
  start = false,
) {
  try {
    return await runConfiguredFinish({ configPath, request, start });
  } catch (error) {
    if (error instanceof FinishRequestError) throw error;
    if (!(error instanceof OperationalError))
      throw new OperationalError(
        "operational-failure",
        "Finish failed. Check the configured service before retrying.",
      );
    const message =
      error.code === "invalid-arguments"
        ? "Invalid Finish request. Review the Finish request schema and required fields."
        : error.code === "invalid-config" || error.code === "unsafe-state-root"
          ? "Check the cohort configuration, mounted academic folders and private state."
          : "Check the exact target identity and mounted academic folder.";
    throw new OperationalError(error.code, message);
  }
}

export function finishFailed({ outcome }: FinishReport): boolean {
  return outcome !== "applied" && outcome !== "inspected";
}
