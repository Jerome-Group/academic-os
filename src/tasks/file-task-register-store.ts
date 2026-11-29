import { isAbsolute, normalize } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { isMap, isSeq, parseDocument, stringify } from "yaml";

import {
  taskProvenanceKeys,
  taskRegisterPath,
} from "../contract/task-register.js";
import { OperationalError } from "../operational-error.js";
import { recoverableRegisterFile } from "./recoverable-register-file.js";
import {
  invalidRegister,
  readTaskRegisterValue,
  retainedTaskRowIndexes,
  taskEntryFields,
  taskRegisterValue,
} from "./task-register-value.js";
import type {
  TaskRegister,
  TaskRegisterProvenance,
  TaskRegisterStore,
} from "./types.js";

export function createFileTaskRegisterStore(
  targetRoot: string,
  registerPath = taskRegisterPath,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[] = taskProvenanceKeys,
  options: { stateRoot?: string } = {},
): TaskRegisterStore {
  if (
    registerPath.length === 0 ||
    isAbsolute(registerPath) ||
    registerPath.includes("\\") ||
    normalize(registerPath) !== registerPath ||
    registerPath
      .split("/")
      .some((part) => part.length === 0 || part === "." || part === "..")
  ) {
    throw new OperationalError(
      "invalid-config",
      "A Task-register path must be a normalized relative path inside its target root.",
    );
  }
  const file = recoverableRegisterFile({
    targetRoot,
    registerPath,
    ...options,
  });
  let observed = false;
  let original: string | undefined;
  const read = async (): Promise<TaskRegister | undefined> => {
    original = await file.read();
    const register =
      original === undefined
        ? undefined
        : parseRegister(original, registerPath, provenanceKeys);
    observed = true;
    return register;
  };
  return {
    read,
    write: async (register) => {
      if (!observed) await read();
      const serialized = stringify(taskRegisterValue(register, provenanceKeys));
      const intended = parseRegister(serialized, registerPath, provenanceKeys);
      const previous =
        original === undefined
          ? undefined
          : parseRegister(original, registerPath, provenanceKeys);
      const contents = isDeepStrictEqual(previous, intended)
        ? (original as string)
        : original === undefined
          ? serialized
          : updateDocument(original, previous as TaskRegister, intended);
      await file.replace(original, contents);
      original = contents;
    },
  };
}

function parseRegister(
  contents: string,
  registerPath: string,
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[],
): TaskRegister {
  let value: unknown;
  try {
    const document = parseDocument(contents);
    if (document.errors.length > 0) throw invalidRegister(registerPath);
    value = document.toJS();
  } catch {
    throw invalidRegister(registerPath);
  }
  return readTaskRegisterValue(value, registerPath, provenanceKeys);
}

function updateDocument(
  original: string,
  previous: TaskRegister,
  intended: TaskRegister,
): string {
  const document = parseDocument(original);
  if (previous.listId !== intended.listId) {
    if (intended.listId === undefined) document.delete("list_id");
    else document.set("list_id", intended.listId);
  }
  const sequence = document.get("tasks");
  if (!isSeq(sequence) && previous.tasks.length > 0)
    throw invalidRegister("Task register");
  const oldNodes = isSeq(sequence) ? sequence.items : [];
  const indexes = retainedTaskRowIndexes(
    previous.tasks,
    intended.tasks,
    "Task register",
  );
  const nodes = intended.tasks.map((entry, position) => {
    const index = indexes[position];
    if (index === undefined) return document.createNode(taskEntryFields(entry));
    const node = oldNodes[index];
    const prior = previous.tasks[index];
    if (!isMap(node) || prior === undefined)
      throw invalidRegister("Task register");
    const before = taskEntryFields(prior);
    for (const [key, value] of Object.entries(taskEntryFields(entry))) {
      if (isDeepStrictEqual(before[key], value)) continue;
      if (value === undefined) node.delete(key);
      else node.set(key, value);
    }
    return node;
  });
  if (isSeq(sequence)) {
    if (sequence.items.length === 0 && nodes.length > 0) sequence.flow = false;
    sequence.items = nodes;
  } else document.set("tasks", document.createNode(nodes));
  return document.toString();
}
