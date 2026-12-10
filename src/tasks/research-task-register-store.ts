import { isDeepStrictEqual } from "node:util";
import type { ResolvedResearchProject } from "../config/index.js";
import { validateResearchProjectDefinition } from "../conformance/validate-research-project-definition.js";
import { researchTaskProvenanceKeys } from "../contract/task-register.js";
import { isRecord } from "../conformance/value-shape.js";
import { readStrictJson } from "../controls/strict-json.js";
import {
  readResearchProjectAuthority,
  type ResearchProjectAuthority,
} from "../mounted/research-project-authority.js";
import { withResearchProjectRecordOwner } from "../mounted/research-project-record-owner.js";
import { OperationalError } from "../operational-error.js";
import { createFileTaskRegisterStore } from "./file-task-register-store.js";
import { recoverableRegisterFile } from "./recoverable-register-file.js";
import {
  invalidRegister,
  readTaskRegisterValue,
  updateTaskRegisterValue,
} from "./task-register-value.js";
import type { TaskRegister, TaskRegisterStore } from "./types.js";

export function createResearchTaskRegisterStore(input: {
  resolveRoot(): Promise<string>;
  stateRoot: string;
  project: ResolvedResearchProject;
}): TaskRegisterStore {
  let observed:
    | {
        root: string;
        authority: ResearchProjectAuthority;
        store: TaskRegisterStore;
      }
    | undefined;
  const read = async () => {
    const root = await input.resolveRoot();
    const authority = await readResearchProjectAuthority(root);
    if (
      authority.kind === "json" &&
      validateResearchProjectDefinition(
        authority.definitionSource,
        input.project,
        "json",
      ).some(({ status }) => status !== "pass")
    ) {
      throw new OperationalError(
        "invalid-target",
        "Canonical Research Definition does not match the configured Task target.",
      );
    }
    const store =
      authority.kind === "json"
        ? createJsonResearchTaskStore(
            root,
            authority.paths.taskRegister,
            input.stateRoot,
          )
        : createFileTaskRegisterStore(
            root,
            authority.paths.taskRegister,
            researchTaskProvenanceKeys,
            { stateRoot: input.stateRoot },
          );
    const register = await store.read();
    await assertAuthority(root, authority);
    observed = { root, authority, store };
    return register;
  };
  return {
    read,
    write: async (register) => {
      if (observed === undefined) await read();
      const previous = observed;
      if (previous === undefined) throw failure();
      await withResearchProjectRecordOwner(
        { stateRoot: input.stateRoot, projectRoot: previous.root },
        async () => {
          if ((await input.resolveRoot()) !== previous.root) throw failure();
          await assertAuthority(previous.root, previous.authority);
          await previous.store.write(register);
        },
      );
    },
  };
}

function createJsonResearchTaskStore(
  targetRoot: string,
  registerPath: string,
  stateRoot: string,
): TaskRegisterStore {
  const file = recoverableRegisterFile({ targetRoot, registerPath, stateRoot });
  let original: string | undefined;
  let observed = false;
  const read = async (): Promise<TaskRegister | undefined> => {
    original = await file.read();
    const value =
      original === undefined ? undefined : parse(original, registerPath);
    observed = true;
    return value === undefined
      ? undefined
      : readTaskRegisterValue(value, registerPath, researchTaskProvenanceKeys);
  };
  return {
    read,
    write: async (register) => {
      if (!observed) await read();
      const previous =
        original === undefined ? undefined : parse(original, registerPath);
      const projected = updateTaskRegisterValue(
        previous,
        register,
        registerPath,
        researchTaskProvenanceKeys,
      );
      const contents = isDeepStrictEqual(previous, projected)
        ? original
        : `${JSON.stringify(projected, null, 2)}\n`;
      if (contents === undefined) throw invalidRegister(registerPath);
      parse(contents, registerPath);
      await file.replace(original, contents);
      original = contents;
    },
  };
}

function parse(contents: string, path: string): Record<string, unknown> {
  const parsed = readStrictJson(Buffer.from(contents), path);
  if (parsed.kind !== "read" || !isRecord(parsed.value))
    throw invalidRegister(path);
  return parsed.value;
}

async function assertAuthority(
  root: string,
  previous: ResearchProjectAuthority,
): Promise<void> {
  const current = await readResearchProjectAuthority(root);
  if (
    current.kind !== previous.kind ||
    current.definitionSha256 !== previous.definitionSha256
  )
    throw failure();
}

function failure(): OperationalError {
  return new OperationalError(
    "operational-failure",
    "Research metadata authority changed; refresh the Task Register before retrying.",
  );
}
