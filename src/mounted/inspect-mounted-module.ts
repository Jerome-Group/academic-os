import { moduleControlPaths } from "../conformance/control-paths.js";
import { OperationalError } from "../operational-error.js";
import { inventoryMountedModule } from "./inventory-mounted-module.js";
import { readModuleControlView } from "./read-module-control-view.js";
import type { LocalConfig, MountedAuditInputResult } from "./types.js";

export async function inspectMountedModule(
  config: LocalConfig,
  options: { controls: "any" | "legacy" } = { controls: "legacy" },
): Promise<
  MountedAuditInputResult & {
    controlRead: Awaited<ReturnType<typeof readModuleControlView>>["read"];
  }
> {
  const mounted = await inventoryMountedModule(config);
  const view = await readModuleControlView(
    mounted.target.moduleRoot,
    mounted.inventory,
    mounted.target.semester,
  );
  const controlRead = view.read;
  if (view.kind === "selected") {
    if (options.controls === "legacy")
      throw new OperationalError(
        "invalid-target",
        "Selected Module records require a read-only consumer; legacy mutation and prompt coverage are unavailable.",
      );
    return {
      ...mounted,
      controls: view.controls,
      selectedControls: view.selectedControls,
      controlRead,
    };
  }
  const legacyPaths = new Set<string>(Object.values(moduleControlPaths));
  const unreadableLegacy =
    controlRead.kind === "legacy"
      ? controlRead.diagnostics.find(
          (item) =>
            ["invalid-legacy-utf8", "legacy-control-read-failure"].includes(
              item.code,
            ) && legacyPaths.has(item.path),
        )
      : undefined;
  if (unreadableLegacy !== undefined)
    throw new OperationalError(
      "operational-failure",
      `Control cannot be read: ${unreadableLegacy.path}.`,
    );
  if (controlRead.kind !== "legacy" && options.controls === "legacy") {
    throw new OperationalError(
      "invalid-target",
      `Canonical controls require module inspect; legacy audit and mutation coverage are unavailable. ${controlRead.diagnostics.map((item) => `${item.code} at ${item.path}: ${item.message} ${item.remediation}`).join(" ")}`,
    );
  }
  const documents = controlRead.kind === "legacy" ? controlRead.documents : [];
  const controls = Object.fromEntries(
    Object.entries(moduleControlPaths).flatMap(([name, path]) => {
      const document = documents.find((document) => document.path === path);
      return document === undefined ? [] : [[name, document.source]];
    }),
  );
  return { ...mounted, controls, controlRead };
}
