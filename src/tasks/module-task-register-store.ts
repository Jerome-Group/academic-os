import { moduleControlPaths } from "../conformance/control-paths.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { inspectTaskRegister } from "../conformance/validate-task-register.js";
import {
  moduleTaskProvenanceKeys,
  taskRegisterPath,
} from "../contract/task-register.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import type { ResolvedTarget } from "../mounted/types.js";
import { OperationalError } from "../operational-error.js";
import { createJsonTaskRegisterStore } from "./json-task-register-store.js";
import type { TaskRegisterStore } from "./types.js";

type StoreLocation = Pick<
  ResolvedTarget,
  "moduleRoot" | "module" | "semester" | "stateRoot"
>;

export function createModuleTaskRegisterStore(
  location: StoreLocation,
): TaskRegisterStore {
  const path = moduleControlPaths.definition;
  const readDefinition = () =>
    readSafeFile(location.moduleRoot, path.split("/"), "Module Definition");
  let observed: TaskRegisterStore | undefined;

  const observe = async () => {
    const definition = await readDefinition();
    const { findings } = validateDefinition(
      definition,
      location.module,
      location.semester,
    );
    if (findings.some((row) => row.status !== "pass"))
      throw new OperationalError(
        "invalid-target",
        "Module Definition version or identity differs from the configured Task target, or the record fails conformance.",
      );
    const assertAuthority = async () => {
      if ((await readDefinition()) !== definition)
        throw new OperationalError(
          "operational-failure",
          "Module Definition changed; refresh the Task Register before retrying.",
        );
    };
    const store = createJsonTaskRegisterStore({
      targetRoot: location.moduleRoot,
      registerPath: taskRegisterPath,
      stateRoot: location.stateRoot,
      provenanceKeys: moduleTaskProvenanceKeys,
      parse: (source) => {
        const { valid, finding } = inspectTaskRegister(source);
        if (!valid)
          throw new OperationalError(
            "operational-failure",
            `The Task register fails Module conformance. ${finding.evidence.slice(0, 240)}`,
          );
        return valid;
      },
      assertAuthority,
    });
    const register = await store.read();
    await assertAuthority();
    observed = store;
    return register;
  };
  return {
    read: observe,
    write: async (register) => {
      if (observed === undefined) await observe();
      if (observed === undefined)
        throw new Error("Task Register was not observed.");
      await observed.write(register);
    },
  };
}
