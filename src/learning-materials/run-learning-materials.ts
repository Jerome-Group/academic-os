import { createHash } from "node:crypto";
import { planCohortAudit } from "../cohort/index.js";
import type { AcademicConfig } from "../config/index.js";
import { moduleControlPaths } from "../conformance/control-paths.js";
import { inventoryMountedModule } from "../mounted/inventory-mounted-module.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import { OperationalError } from "../operational-error.js";
import { assessLearningMaterials } from "./assess-learning-materials.js";
import type {
  LearningMaterialsAssessment,
  LearningMaterialsReport,
} from "./types.js";

export async function runLearningMaterials(
  config: AcademicConfig,
): Promise<LearningMaterialsReport> {
  const plan = planCohortAudit(config);
  const modules: LearningMaterialsReport["modules"] = [];
  for (const targetConfig of plan.targets) {
    try {
      const { target, inventory } = await inventoryMountedModule(targetConfig);
      const path = moduleControlPaths.sourceMap;
      const sourceMap = inventory.entries.some(
        (entry) => entry.path === path && entry.kind === "file",
      )
        ? await readSafeFile(target.moduleRoot, path.split("/"), "Source Map")
        : undefined;
      const assessment = assessLearningMaterials(sourceMap, inventory);
      modules.push({
        sourceMap:
          sourceMap === undefined
            ? null
            : {
                path,
                sha256: createHash("sha256").update(sourceMap).digest("hex"),
              },
        module: {
          semester: targetConfig.semester,
          module: targetConfig.module,
        },
        outcome: assessment.outcome,
        assessment,
      });
    } catch (error) {
      const operationalError =
        error instanceof OperationalError
          ? error
          : new OperationalError(
              "operational-failure",
              "Learning materials could not read the module target.",
            );
      modules.push({
        module: {
          semester: targetConfig.semester,
          module: targetConfig.module,
        },
        outcome: "incomplete",
        error: {
          code: operationalError.code,
          message: operationalError.message,
        },
      });
      plan.selection.unresolved.push({
        semester: targetConfig.semester,
        module: targetConfig.module,
        reason: operationalError.code,
      });
    }
  }
  return {
    schemaVersion: 1,
    mode: "learning-materials",
    activeSemester: config.activeSemester,
    outcome: cohortOutcome(
      modules.map(({ outcome }) => outcome),
      plan.selection.unresolved.length,
    ),
    selection: plan.selection,
    modules,
  };
}

function cohortOutcome(
  outcomes: LearningMaterialsAssessment["outcome"][],
  unresolved: number,
): LearningMaterialsAssessment["outcome"] {
  if (
    outcomes.length === 0 ||
    unresolved > 0 ||
    outcomes.includes("incomplete")
  )
    return "incomplete";
  if (outcomes.includes("invalid")) return "invalid";
  return outcomes.includes("gaps") ? "gaps" : "available";
}
