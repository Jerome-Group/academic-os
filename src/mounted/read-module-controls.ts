import { moduleControlPaths } from "../conformance/control-paths.js";
import type { ModuleControls } from "../conformance/index.js";
import { readOptionalControl } from "./read-optional-control.js";

export async function readModuleControls(
  moduleRoot: string,
  checkMaterialized = false,
): Promise<ModuleControls> {
  const entries = await Promise.all(
    Object.entries(moduleControlPaths).map(async ([name, relativePath]) => {
      const contents = await readOptionalControl(
        moduleRoot,
        relativePath,
        checkMaterialized,
      );
      return contents === undefined ? undefined : [name, contents];
    }),
  );
  return Object.fromEntries(
    entries.filter((entry) => entry !== undefined),
  ) as ModuleControls;
}
