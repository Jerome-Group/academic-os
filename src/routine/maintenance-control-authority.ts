import { readMountedRecordSelection } from "../mounted/read-mounted-record-selection.js";
import {
  type SelectedControlEvidence,
  selectedControlEvidence,
} from "../mounted/read-selected-control.js";
import { OperationalError } from "../operational-error.js";

// Re-read both the selector and its digest-checked records. A selector that still
// names a damaged record is a change too; retained YAML never repairs authority.
export async function verifyMaintenanceControlAuthority(input: {
  moduleRoot: string;
  module: string;
  semester: string;
  selected: SelectedControlEvidence | undefined;
}): Promise<void> {
  const current = await readMountedRecordSelection(
    input.moduleRoot,
    input.module,
    input.semester,
  );
  const unchanged =
    input.selected === undefined
      ? current.kind === "legacy"
      : current.kind === "selected" &&
        JSON.stringify(selectedControlEvidence(current)) ===
          JSON.stringify(input.selected);
  if (!unchanged)
    throw new OperationalError(
      "invalid-target",
      "Module control authority changed since preflight. Reconcile the selector and selected role paths/digests in an attended session; no unattended selector publication or control amendment is authorized.",
    );
}
