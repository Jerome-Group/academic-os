import { type LocalConfig, resolveTarget } from "../mounted/index.js";
import { createFileTaskRegisterStore } from "./file-task-register-store.js";
import { createModuleTaskRegisterStore } from "./module-task-register-store.js";
import type { TaskRegisterProvenance, TaskRegisterStore } from "./types.js";

export function createDeferredTaskRegisterStore(
  config: LocalConfig,
): TaskRegisterStore {
  return deferStore(async () =>
    createModuleTaskRegisterStore(await resolveTarget(config)),
  );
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
