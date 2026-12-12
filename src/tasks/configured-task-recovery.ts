import { fileURLToPath } from "node:url";
import { resolveStateRoot } from "../config/index.js";
import { createFileTaskRecoveryStore } from "./file-task-recovery-store.js";
import { createFileTaskLifecycleStore } from "./file-task-lifecycle-store.js";
import {
  readTaskCreationHistory,
  creationHistoryUnchanged,
} from "./task-operation-journal-file.js";
import type { TaskRecoveryStore } from "./task-recovery-types.js";

export function configuredTaskRecoveryStore(config: {
  stateRoot: string;
  driveMount: string;
}): TaskRecoveryStore {
  const location = async () => ({
    stateRoot: await resolveStateRoot(config),
    excludedRoots: [
      config.driveMount,
      fileURLToPath(new URL("../../../", import.meta.url)),
    ],
  });
  const openStore = async () => createFileTaskRecoveryStore(await location());
  return {
    retain: async (id, reference) => (await openStore()).retain(id, reference),
    release: async (id, reference) =>
      (await openStore()).release(id, reference),
    read: async (id) => (await openStore()).read(id),
    list: async (target) => (await openStore()).list(target),
    withSnapshot: async (id, run) => (await openStore()).withSnapshot(id, run),
    capture: async (input, previous) => {
      const paths = await location();
      const { stateRoot } = paths;
      const lifecycle = await createFileTaskLifecycleStore(paths).read();
      const store = createFileTaskRecoveryStore({
        ...paths,
        sourcesForCapture: async (prior) => {
          if (
            prior?.sources &&
            (await creationHistoryUnchanged(
              stateRoot,
              prior.capturedAt,
              prior.sources.length,
            ))
          )
            return prior.sources;
          const history = await readTaskCreationHistory(stateRoot, {
            target: input.target,
            listId: input.listId,
          });
          return history.flatMap((record) =>
            record.taskId === null ||
            record.plan.sourceOccurrenceId === undefined
              ? []
              : [
                  {
                    taskId: record.taskId,
                    sourceOccurrenceId: record.plan.sourceOccurrenceId,
                    operationId: record.plan.operationId,
                    planDigest: record.planDigest,
                  },
                ],
          );
        },
      });
      return store.capture(
        {
          ...input,
          lifecycle: {
            ...lifecycle,
            entries: lifecycle.entries.filter(
              (entry) =>
                entry.target.kind === input.target.kind &&
                entry.target.key === input.target.key,
            ),
          },
        },
        previous,
      );
    },
  };
}
