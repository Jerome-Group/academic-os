import { join } from "node:path";
import { planCohortAudit } from "../cohort/index.js";
import type { AcademicConfig } from "../config/index.js";
import {
  type PinnedDocumentName,
  pinnedDocumentNames,
  pinnedDocumentPaths,
} from "../contract/pinned-documents.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import {
  type LocalConfig,
  OperationalError,
  type ResolvedTarget,
  readModuleControls,
  resolveConfiguredSemesterRoots,
  resolveTarget,
} from "../mounted/index.js";
import { assertNoMountedPublication } from "../mounted/replace-mounted-file.js";
import { observePinnedCopy } from "./pinned-copy-io.js";
import type {
  CohortPinnedCopies,
  ObservedModuleCopies,
  UnresolvedModule,
} from "./types.js";

export async function observeCohortPinnedCopies(
  config: AcademicConfig,
  scope: { semester?: string; document?: PinnedDocumentName } = {},
): Promise<CohortPinnedCopies> {
  const semester = scope.semester ?? config.activeSemester;
  const selectedSemester = config.semesters[semester];
  if (selectedSemester === undefined) {
    throw new OperationalError(
      "invalid-config",
      `Semester ${semester} is not configured.`,
    );
  }
  const { driveMount, stateRoot } = await resolveConfiguredSemesterRoots({
    driveMount: config.driveMount,
    stateRoot: config.stateRoot,
    semester,
    semesterRoot: selectedSemester.root,
  });
  const modules: ObservedModuleCopies[] = [];
  const moduleRoots = new Map<string, string>();
  const plan = planCohortAudit(config, semester);
  const unresolved: UnresolvedModule[] = plan.selection.unresolved.filter(
    (item) => scope.semester === undefined || item.semester === semester,
  );
  for (const target of plan.targets) {
    const resolved = await readableModule(target, driveMount, scope.document);
    if ("reason" in resolved) unresolved.push(resolved);
    else {
      moduleRoots.set(resolved.target.module, resolved.target.moduleRoot);
      modules.push(resolved.copies);
    }
  }
  return { driveMount, stateRoot, modules, moduleRoots, unresolved };
}

async function readableModule(
  target: LocalConfig,
  driveMount: string,
  document: PinnedDocumentName | undefined,
): Promise<
  { target: ResolvedTarget; copies: ObservedModuleCopies } | UnresolvedModule
> {
  try {
    const resolved = await resolveTarget(target);
    let controls: ObservedModuleCopies["controls"];
    if (document === undefined) {
      await ensureMaterialized(resolved.moduleRoot);
      const observed = await readModuleControls(resolved.moduleRoot);
      for (const name of pinnedDocumentNames)
        await assertNoMountedPublication(
          join(resolved.moduleRoot, pinnedDocumentPaths[name]),
        );
      controls = Object.fromEntries(
        pinnedDocumentNames
          .map((name) => [name, observed[name]])
          .filter(([, body]) => body !== undefined),
      );
    } else {
      const relativePath = pinnedDocumentPaths[document];
      const body = await observePinnedCopy({
        root: resolved.moduleRoot,
        driveMount,
        relativePath,
        label: `${resolved.module} ${relativePath}`,
      });
      controls = body === undefined ? {} : { [document]: body };
    }
    return {
      target: resolved,
      copies: {
        module: resolved.module,
        semester: resolved.semester,
        controls,
      },
    };
  } catch (error) {
    return {
      module: target.module,
      semester: target.semester,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
