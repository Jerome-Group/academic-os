import { moduleControlPaths } from "../conformance/control-paths.js";
import type { Inventory, ModuleControls } from "../conformance/types.js";
import { readControls } from "../controls/index.js";
import { moduleHeadPath } from "../controls/authority-paths.js";
import { sha256 } from "../controls/canonical-json.js";
import { OperationalError } from "../operational-error.js";
import { observeModuleControls } from "./observe-module-controls.js";
import { readMountedRecordSelection } from "./read-mounted-record-selection.js";
import {
  selectedControl,
  selectedControlEvidence,
} from "./read-selected-control.js";

export const selectedControlNames = {
  definition: "definition",
  sourceMap: "source-map",
  taskRegister: "task-register",
  textbookRegister: "textbook-register",
} as const;

export async function readModuleControlView(
  root: string,
  inventory: Inventory,
  semester?: string,
) {
  const existing = (
    files: Awaited<ReturnType<typeof observeModuleControls>>,
  ) => ({
    kind: "existing" as const,
    read: readControls({ moduleCode: inventory.moduleCode, files }),
  });
  const admin = inventory.entries.find(
    ({ path }) => path === "00 Module Admin",
  );
  if (admin !== undefined && admin.kind !== "directory") {
    const files = await observeModuleControls(root, inventory);
    return existing(
      files.filter(({ path }) => !path.startsWith("00 Module Admin/")),
    );
  }
  const selection = await readMountedRecordSelection(
    root,
    inventory.moduleCode,
    semester,
  );
  const files = await observeModuleControls(root, inventory);
  const current = await readMountedRecordSelection(
    root,
    inventory.moduleCode,
    semester,
  );
  const observedHead = files.find((file) => file.path === moduleHeadPath);
  if (
    current.kind !== selection.kind ||
    (current.kind === "selected" &&
      selection.kind === "selected" &&
      current.selectorSha256 !== selection.selectorSha256) ||
    (selection.kind !== "canonical" && observedHead !== undefined) ||
    (current.kind === "canonical" &&
      selection.kind === "canonical" &&
      (current.headSha256 !== selection.headSha256 ||
        !observedHead ||
        (observedHead.kind === "file" ? sha256(observedHead.bytes) : null) !==
          selection.headSha256))
  )
    throw new OperationalError(
      "invalid-target",
      "Module record authority changed during observation.",
    );
  if (selection.kind !== "selected") return existing(files);
  const excluded = new Set<string>(
    Object.keys(selectedControlNames).map(
      (name) => moduleControlPaths[name as keyof typeof selectedControlNames],
    ),
  );
  const controls: ModuleControls = {};
  for (const [name, path] of Object.entries(moduleControlPaths)) {
    if (excluded.has(path)) continue;
    const file = files.find((file) => file.path === path);
    if (file?.kind === "file")
      controls[name as keyof ModuleControls] = new TextDecoder("utf-8", {
        fatal: true,
      }).decode(file.bytes);
  }
  for (const [name, kind] of Object.entries(selectedControlNames)) {
    if (selection.records.has(kind))
      controls[name as keyof typeof selectedControlNames] = selectedControl(
        selection,
        kind,
      ).text;
  }
  const selectedControls = selectedControlEvidence(selection);
  return {
    kind: "selected" as const,
    controls,
    selectedControls,
    read: {
      kind: "selected" as const,
      shape: {
        kind: "selected" as const,
        ...selectedControls,
      },
      coverage: "selected-record-controls" as const,
      diagnostics: [],
      evidence: selection.evidence,
      selectedControls,
      records: [...selection.records].map(([kind, value]) => ({ kind, value })),
      readiness: {
        mutation: "not-implemented" as const,
        prompt: "morning-maintenance-only" as const,
      },
    },
  };
}
