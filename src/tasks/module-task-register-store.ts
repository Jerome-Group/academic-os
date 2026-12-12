import { moduleControlPaths } from "../conformance/control-paths.js";
import {
  declaredImporterRoots,
  readDefinitionIdentity,
} from "../conformance/definition-shape.js";
import {
  semesterNumber,
  supportedContractVersion,
} from "../conformance/validate-definition.js";
import { validateTaskRegister } from "../conformance/validate-task-register.js";
import { isRecord } from "../conformance/value-shape.js";
import {
  taskProvenanceKeys,
  taskRegisterPath,
} from "../contract/task-register.js";
import { readStrictJson } from "../controls/strict-json.js";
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
    const parsed = readStrictJson(Buffer.from(definition), path);
    const value =
      parsed.kind === "read" && isRecord(parsed.value)
        ? parsed.value
        : undefined;
    const identity =
      value === undefined ? undefined : readDefinitionIdentity(value);
    if (
      value?.schema_version !== 2 ||
      value.contract_version !== supportedContractVersion ||
      identity?.code !== location.module ||
      identity.semester !== semesterNumber(location.semester)
    ) {
      throw new OperationalError(
        "invalid-target",
        "Module Definition version or identity differs from the configured Task target.",
      );
    }
    const importerRoots = declaredImporterRoots(value.sources);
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
      provenanceKeys: taskProvenanceKeys,
      validate: (source) => {
        if (validateTaskRegister(source, importerRoots).status !== "pass")
          throw new OperationalError(
            "operational-failure",
            "The Task register fails Module conformance.",
          );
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
