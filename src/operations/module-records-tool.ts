import { resolveConfiguredAuditTarget } from "../cohort/index.js";
import { loadLocalConfig } from "../config/index.js";
import { resolveTarget } from "../mounted/index.js";
import { readMountedRecordReport } from "../mounted/read-mounted-record-selection.js";
import { OperationalError } from "../operational-error.js";
import type { OperationTool } from "./types.js";

export function createModuleRecordsTool(configPath: string): OperationTool {
  return {
    name: "module_read_records",
    title: "Read selected Module records",
    description:
      "Observe the record authority of a configured Module. Returns selected record digests and Source Map unit order when the JSON record selector is present.",
    fields: [
      {
        name: "semester",
        description: "Exact configured semester.",
        required: true,
      },
      {
        name: "module",
        description: "Exact configured Module code.",
        required: true,
      },
    ],
    call: async (input) => {
      const config = await loadLocalConfig(configPath);
      if (!("activeSemester" in config))
        throw new OperationalError(
          "invalid-config",
          "Module records require a cohort configuration.",
        );
      const target = await resolveTarget(
        resolveConfiguredAuditTarget(
          config,
          input.get("semester") ?? "",
          input.get("module") ?? "",
        ),
      );
      return {
        report: await readMountedRecordReport(
          target.moduleRoot,
          target.module,
          target.semester,
        ),
        failed: false,
      };
    },
  };
}
