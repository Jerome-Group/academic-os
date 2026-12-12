import { isRecord } from "../conformance/value-shape.js";
import { readStrictJson } from "../controls/strict-json.js";
import { recoverableRegisterFile } from "./recoverable-register-file.js";
import {
  invalidRegister,
  readTaskRegisterValue,
  updateTaskRegisterValue,
} from "./task-register-value.js";
import type { TaskRegisterProvenance, TaskRegisterStore } from "./types.js";

export function createJsonTaskRegisterStore(input: {
  targetRoot: string;
  registerPath: string;
  stateRoot: string;
  provenanceKeys: readonly (keyof TaskRegisterProvenance)[];
  validate?(source: string): void;
  assertAuthority?(): Promise<void>;
}): TaskRegisterStore {
  const { registerPath, provenanceKeys } = input;
  const file = recoverableRegisterFile(input);
  let snapshot: { source: string; value: Record<string, unknown> } | undefined;
  let observed = false;

  const parse = (source: string) => {
    const parsed = readStrictJson(Buffer.from(source), registerPath);
    if (parsed.kind !== "read" || !isRecord(parsed.value))
      throw invalidRegister(registerPath);
    input.validate?.(source);
    return parsed.value;
  };
  const read = async () => {
    const source = await file.read();
    const value = source === undefined ? undefined : parse(source);
    const register =
      value === undefined
        ? undefined
        : readTaskRegisterValue(value, registerPath, provenanceKeys);
    snapshot =
      source === undefined || value === undefined
        ? undefined
        : { source, value };
    observed = true;
    return register;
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
        contents === previous?.source ? previous.value : parse(contents);
      await file.replace(previous?.source, contents, input.assertAuthority);
      snapshot = { source: contents, value };
    },
  };
}
