import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { OperationalError } from "../operational-error.js";

export async function withModuleRecordOwner<T>(
  location: { stateRoot: string; moduleRoot: string },
  run: () => Promise<T>,
) {
  const result = await withJournalMutationOwner(
    {
      stateRoot: location.stateRoot,
      journalPath: join(
        location.stateRoot,
        "module-record-owners",
        `${sha256(location.moduleRoot)}.json`,
      ),
    },
    run,
  );
  if (result.kind !== "owned")
    throw new OperationalError("invalid-target", result.evidence);
  return result.value;
}
