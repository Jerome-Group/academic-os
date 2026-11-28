import { type LocalConfig, resolveTarget } from "../mounted/index.js";
import { createFileTaskRegisterStore } from "./file-task-register-store.js";
import { createModuleTaskRegisterStore } from "./module-task-register-store.js";
import type { TaskRegisterProvenance, TaskRegisterStore } from "./types.js";

// Resolving a module folder is a Drive read that can fail on its own, so a cohort refresh defers
// it to the moment the register is touched: one unresolvable module reports stale beside the
// modules that refreshed rather than aborting the run before it starts.
export function createDeferredTaskRegisterStore(
  config: LocalConfig,
): TaskRegisterStore {
  return deferStore(async () => {
    const { moduleRoot, module, stateRoot } = await resolveTarget(config);
    return createModuleTaskRegisterStore({ moduleRoot, module, stateRoot });
  });
}

export function createDeferredPathTaskRegisterStore(input: {
  resolveRoot(): Promise<string>;
  registerPath: string;
  provenanceKeys?: readonly (keyof TaskRegisterProvenance)[];
  stateRoot?: string;
}): TaskRegisterStore {
  return deferStore(async () =>
    createFileTaskRegisterStore(
      await input.resolveRoot(),
      input.registerPath,
      input.provenanceKeys,
      input.stateRoot === undefined ? {} : { stateRoot: input.stateRoot },
    ),
  );
}

function deferStore(
  create: () => Promise<TaskRegisterStore>,
): TaskRegisterStore {
  let store: Promise<TaskRegisterStore> | undefined;
  const resolved = (): Promise<TaskRegisterStore> => {
    store ??= create();
    return store;
  };
  return {
    read: async () => await (await resolved()).read(),
    write: async (register) => await (await resolved()).write(register),
  };
}
