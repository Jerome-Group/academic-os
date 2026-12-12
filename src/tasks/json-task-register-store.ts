import { isRecord } from "../conformance/value-shape.js";
import { readStrictJson } from "../controls/strict-json.js";
import { recoverableRegisterFile } from "./recoverable-register-file.js";
import {
  invalidRegister,
  readTaskRegisterValue,
  updateTaskRegisterValue,
} from "./task-register-value.js";
import type {
  TaskRegister,
  TaskRegisterProvenance,
  TaskRegisterStore,
} from "./types.js";

export function createJsonTaskRegisterStore(input: {
  targetRoot: string;
  registerPath: string;
  stateRoot: string;
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[];
  parse?(source: string): {
    value: Record<string, unknown>;
    register: TaskRegister;
  };
  assertAuthority?(): Promise<void>;
}): TaskRegisterStore {
  const { registerPath, provenanceKeys } = input;
  const file = recoverableRegisterFile(input);
  let snapshot: { source: string; value: Record<string, unknown> } | undefined;
  let observed = false;

  const parse = (source: string) => {
    if (input.parse) return input.parse(source);
    const parsed = readStrictJson(Buffer.from(source), registerPath);
    if (parsed.kind !== "read" || !isRecord(parsed.value))
      throw invalidRegister(registerPath);
    return {
      value: parsed.value,
      register: readTaskRegisterValue(
        parsed.value,
        registerPath,
        provenanceKeys,
      ),
    };
  };
  const read = async () => {
    const source = await file.read();
    const parsed = source === undefined ? undefined : parse(source);
    snapshot =
      source === undefined || !parsed
        ? undefined
        : { source, value: parsed.value };
    observed = true;
    return parsed?.register;
  };
  return {
    read,
    write: async (register) => {
      if (!observed) await read();
      const previous = snapshot;
      const projected = updateTaskRegisterValue(
        previous?.value,
        register,
        registerPath,
        provenanceKeys,
      );
      const contents =
        previous?.value === projected
          ? previous.source
          : `${JSON.stringify(projected, null, 2)}\n`;
      const value =
        contents === previous?.source ? previous.value : parse(contents).value;
      await file.replace(previous?.source, contents, input.assertAuthority);
      snapshot = { source: contents, value };
    },
  };
}
