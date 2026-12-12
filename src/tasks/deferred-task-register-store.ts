import { type LocalConfig, resolveTarget } from "../mounted/index.js";
import { createModuleTaskRegisterStore } from "./module-task-register-store.js";
import type { TaskRegisterStore } from "./types.js";

export function createDeferredTaskRegisterStore(
  config: LocalConfig,
): TaskRegisterStore {
  let store: Promise<TaskRegisterStore> | undefined;
  const resolve = () =>
    (store ??= resolveTarget(config).then(createModuleTaskRegisterStore));
  return {
    read: async () => await (await resolve()).read(),
    write: async (register) => await (await resolve()).write(register),
  };
}
