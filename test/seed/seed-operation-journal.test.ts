import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  appendSeedJournalEvent,
  readSeedJournal,
  startSeedJournal,
} from "../../src/mounted/seed-operation-journal.js";

test("reads a durable terminal failure or its matching receipt", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "academic-os-failure-receipt-"));
  t.after(async () => await rm(root, { recursive: true }));
  for (const recordedOutcome of [
    undefined,
    "blocked",
    "partially-completed",
  ] as const) {
    const path = join(root, `${recordedOutcome ?? "legacy"}.jsonl`);
    const journal = await startSeedJournal({
      path,
      target: {
        module: "AA1234",
        semester: "Y1S1",
        semesterRoot: root,
        moduleRoot: join(root, "AA1234"),
      },
      plan: {
        module: "AA1234",
        semester: "Y1S1",
        operations: [],
        blockers: [],
      },
      preconditions: {
        contractVersion: 10,
        targetState: "absent",
        completedOperations: [],
        remainingOperations: [],
      },
      stagingRoot: join(root, ".stage"),
      ownership: {
        parent: { device: "1", inode: "2" },
        publicationDirectories: [],
      },
    });
    await appendSeedJournalEvent(journal, {
      type: "failure",
      phase: "staging",
      evidence: "Synthetic failure evidence.",
      ...(recordedOutcome === undefined ? {} : { recordedOutcome }),
    });
    const interrupted = await readSeedJournal(path);
    assert.equal(interrupted.diagnostic, undefined);
    assert.deepEqual(interrupted.journal, journal);

    const failureOnly = journal.events
      .map((event) => JSON.stringify(event))
      .join("\n");
    await writeFile(path, failureOnly);
    assert.match(
      (await readSeedJournal(path)).diagnostic ?? "",
      /incomplete journal/u,
    );
    await writeFile(path, `${failureOnly}\n`);

    const mismatched =
      recordedOutcome === "blocked" ? "partially-completed" : "completed";
    await appendSeedJournalEvent(journal, {
      type: "outcome",
      outcome: mismatched,
    });
    assert.match(
      (await readSeedJournal(path)).diagnostic ?? "",
      /ambiguous journal lifecycle/u,
    );
    await writeFile(path, `${failureOnly}\n`);
    journal.events.pop();

    if (recordedOutcome === undefined) {
      await appendSeedJournalEvent(journal, {
        type: "outcome",
        outcome: "blocked",
      });
      assert.deepEqual((await readSeedJournal(path)).journal, journal);
      await writeFile(path, `${failureOnly}\n`);
      journal.events.pop();
    }

    await appendSeedJournalEvent(journal, {
      type: "outcome",
      outcome: recordedOutcome ?? "interrupted",
    });
    assert.deepEqual((await readSeedJournal(path)).journal, journal);
  }
});
