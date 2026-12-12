import { once } from "node:events";
import { withJournalMutationOwner } from "../../src/journal-mutation-owner.js";

const [stateRoot = "", journalPath = "", mode = "hold"] = process.argv.slice(2);
const result = await withJournalMutationOwner(
  { stateRoot, journalPath },
  async () => {
    process.send?.({ kind: "held" });
    if (mode === "hold") await once(process, "message");
    return "finished";
  },
);
process.stdout.write(`${JSON.stringify(result)}\n`);
process.disconnect?.();
