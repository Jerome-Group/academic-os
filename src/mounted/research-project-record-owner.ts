import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { OperationalError } from "../operational-error.js";

export async function withResearchProjectRecordOwner<T>(
  location: { stateRoot: string; projectRoot: string },
  run: () => Promise<T>,
): Promise<T> {
  const projectRoot = await realpath(location.projectRoot);
  const result = await withJournalMutationOwner(
    {
      stateRoot: location.stateRoot,
      journalPath: join(
        location.stateRoot,
        "research-project-record-owners",
        `${sha256(projectRoot)}.json`,
      ),
    },
    run,
  );
  if (result.kind !== "owned")
    throw new OperationalError("invalid-target", result.evidence);
  return result.value;
}
