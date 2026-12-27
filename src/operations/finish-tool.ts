import { z } from "zod";
import { finishRequestJsonSchema } from "../finish/request-schema.js";
import {
  finishFailed,
  MAX_FINISH_REQUEST_BYTES,
  parseFinishDocument,
  submitFinish,
} from "../finish/surface.js";
import { OperationalError } from "../operational-error.js";
import type { OperationTool } from "./types.js";

const schemaSelection = z.strictObject({
  action: z.literal("schema"),
  for: z.string(),
});

export function createFinishTool(configPath: string): OperationTool {
  return {
    name: "academic_finish",
    title: "Finish an academic activity",
    description:
      'Inspect a configured Module or Research project before closing work or scheduling study. Use the Finish skill to build a commit or plan with the inspected Definition digest. Set taskId in an inspect request to return only entries for that exact Task. Resume pending work with its original target, sessionId and activityId. Results include evidence, effort and outstanding steps. For the request shape, send {"action":"schema","for":"commit"} in request_json. Select inspect, plan, commit, resume or clock.',
    fields: [
      {
        name: "request_json",
        required: true,
        maxLength: MAX_FINISH_REQUEST_BYTES,
        description:
          'UTF-8 Finish request encoded as a JSON string, at most 1 MiB. Open with {"action":"inspect","target":{"semester":"Y2S1","module":"MH2100"}} or use {"target":{"researchProject":"example"},"action":"inspect"}.',
      },
      {
        name: "workspace_context",
        maxLength: 5,
        description:
          'Set to "start" for an inspect with a work cursor. A target with module or researchProject plus definitionSha256 binds the selected local Definition without sending its path. Returns the configured target, live controls and matching prior record.',
      },
    ],
    call: async (input) => {
      const start = input.has("workspace_context");
      if (start && input.get("workspace_context") !== "start")
        throw new OperationalError(
          "invalid-arguments",
          'Set workspace_context to "start" or leave it omitted.',
        );
      const request_json = input.get("request_json");
      if (!request_json?.isWellFormed())
        throw new OperationalError(
          "invalid-arguments",
          "Supply a well-formed UTF-8 request_json string.",
        );
      const request = parseFinishDocument(Buffer.from(request_json, "utf8"));
      if (
        typeof request === "object" &&
        request !== null &&
        "action" in request &&
        request.action === "schema"
      ) {
        const selection = schemaSelection.safeParse(request);
        const schema = selection.success
          ? finishRequestJsonSchema(selection.data.for)
          : undefined;
        if (!schema || start)
          throw new OperationalError(
            "invalid-arguments",
            'For schema discovery, send only {"action":"schema","for":"commit"} and select inspect, plan, commit, resume or clock.',
          );
        return { report: { outcome: "schema", schema }, failed: false };
      }
      const report = await submitFinish(configPath, request, start);
      return { report, failed: finishFailed(report) };
    },
  };
}
