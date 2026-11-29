import { realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import { sha256 as pathKey } from "../checksum.js";
import { readDefinitionImporterRoots } from "../conformance/validate-definition.js";
import { validateTaskRegister } from "../conformance/validate-task-register.js";
import {
  taskProvenanceKeys,
  taskRegisterPath,
} from "../contract/task-register.js";
import { encodeCanonicalJson, sha256 } from "../controls/canonical-json.js";
import {
  readRecordAuthority,
  recordAuthorityPaths,
  recordSelectorPath,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { withModuleRecordOwner } from "../mounted/module-record-owner.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { readMountedRecordSelection } from "../mounted/read-mounted-record-selection.js";
import { replaceMountedFile } from "../mounted/replace-mounted-file.js";
import {
  ordinaryDirectory,
  retainExactFile,
  syncDirectory,
} from "../mounted/retain-exact-record.js";
import type { ResolvedTarget } from "../mounted/types.js";
import { OperationalError } from "../operational-error.js";
import { createFileTaskRegisterStore } from "./file-task-register-store.js";
import {
  readTaskRegisterValue,
  updateTaskRegisterValue,
} from "./task-register-value.js";
import type { TaskRegister, TaskRegisterStore } from "./types.js";

type StoreLocation = Pick<
  ResolvedTarget,
  "moduleRoot" | "module" | "semester" | "stateRoot"
>;
type Selected = Extract<
  Awaited<ReturnType<typeof readMountedRecordSelection>>,
  { kind: "selected" }
>;
type Observation = Selected | { kind: "legacy" };

export function createModuleTaskRegisterStore(
  location: StoreLocation,
): TaskRegisterStore {
  const legacy = createFileTaskRegisterStore(
    location.moduleRoot,
    taskRegisterPath,
    taskProvenanceKeys,
    {
      stateRoot: location.stateRoot,
    },
  );
  const observe = async (): Promise<Observation> => {
    const observed = await readMountedRecordSelection(
      location.moduleRoot,
      location.module,
      location.semester,
    );
    if (observed.kind === "selected") return observed;
    if (observed.kind === "legacy") return { kind: "legacy" };
    throw failure("Native control publication owns the Module Task Register.");
  };
  let snapshot: Observation | undefined;
  const read = async () => {
    const observed = await observe();
    snapshot = observed;
    if (observed.kind === "legacy") return legacy.read();
    const register = observed.records.get("task-register");
    return register === undefined
      ? undefined
      : readTaskRegisterValue(register, taskRegisterPath, taskProvenanceKeys);
  };
  return {
    read,
    write: async (register) => {
      if (snapshot === undefined) await read();
      const previous = snapshot;
      if (previous === undefined)
        throw failure("Task-register authority was not observed.");
      const root = await realpath(location.moduleRoot);
      const state = await realpath(location.stateRoot);
      if (isContainedBy(root, state))
        throw failure(
          "Module record mutation state must be outside the Module.",
        );
      const result = await withModuleRecordOwner(
        { stateRoot: state, moduleRoot: root },
        async () => {
          const current = await observe();
          if (
            current.kind !== previous.kind ||
            (current.kind === "selected" &&
              (previous.kind !== "selected" ||
                current.selectorSha256 !== previous.selectorSha256))
          )
            throw failure(
              "Module record authority changed; refresh the Task Register before retrying.",
            );
          if (current.kind !== "selected") {
            await legacy.write(register);
            return current;
          }
          return publishTaskRegister(
            { ...location, moduleRoot: root, stateRoot: state },
            current,
            register,
          );
        },
      );
      snapshot = result;
    },
  };
}

async function publishTaskRegister(
  location: StoreLocation,
  previous: Selected,
  register: TaskRegister,
) {
  const task = updateTaskRegisterValue(
    previous.records.get("task-register"),
    register,
    taskRegisterPath,
    taskProvenanceKeys,
  );
  const definition = previous.records.get("definition");
  const importerRoots = readDefinitionImporterRoots(JSON.stringify(definition));
  if (
    validateTaskRegister(JSON.stringify(task), importerRoots).status !== "pass"
  )
    throw failure("The projected Task Register fails Module conformance.");
  const candidate = line({
    kind: "task-register",
    record: task,
    schemaVersion: 1,
  });
  if (candidate.byteLength > 8 * 1024 * 1024)
    throw failure(
      "The projected Task Register exceeds the selected record size limit.",
    );
  const digest = sha256(candidate);
  if (previous.selector.records["task-register"] === digest) return previous;
  const selector = {
    ...previous.selector,
    records: { ...previous.selector.records, "task-register": digest },
  };
  const reference = selectedRecordReferences(selector).find(
    ({ kind }) => kind === "task-register",
  );
  if (reference === undefined)
    throw failure("Missing candidate Task-register reference.");
  const selectorBytes = line(selector);
  const intent = line({
    schemaVersion: 1,
    module: location.module,
    modulePathSha256: pathKey(location.moduleRoot),
    previousSelector: previous.selector,
    previousSelectorSha256: previous.selectorSha256,
    nextSelectorSha256: sha256(selectorBytes),
    candidateSha256: digest,
  });
  const retained = join(location.stateRoot, "module-record-mutations");
  await ordinaryDirectory(retained, true);
  const intentPath = join(retained, `${sha256(intent)}.json`);
  await retainExactFile(intentPath, intent);

  const candidatePath = join(location.moduleRoot, reference.path);
  await ordinaryDirectory(join(location.moduleRoot, ".academic-os"));
  await ordinaryDirectory(
    join(location.moduleRoot, ".academic-os/module-records"),
  );
  await ordinaryDirectory(dirname(candidatePath), true);
  await retainExactFile(candidatePath, candidate);
  await replaceMountedFile({
    path: join(location.moduleRoot, recordSelectorPath),
    expectedSha256: previous.selectorSha256,
    contents: selectorBytes.toString("utf8"),
    readContents: async () => {
      const observed = await observeControlFiles(
        location.moduleRoot,
        recordAuthorityPaths,
      );
      const authority = readRecordAuthority(location.module, observed);
      if (authority.kind !== "selected") return undefined;
      return line(authority.selector).toString("utf8");
    },
  });
  await syncDirectory(dirname(join(location.moduleRoot, recordSelectorPath)));
  const current = await readMountedRecordSelection(
    location.moduleRoot,
    location.module,
    location.semester,
  );
  if (
    current.kind !== "selected" ||
    current.selectorSha256 !== sha256(selectorBytes)
  )
    throw failure(
      "Task-register selector readback is uncertain; retain its mutation intent.",
    );
  return current;
}

function line(record: unknown) {
  return Buffer.concat([encodeCanonicalJson(record), Buffer.from("\n")]);
}

function failure(message: string) {
  return new OperationalError("operational-failure", message);
}
