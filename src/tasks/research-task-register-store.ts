import type { ResolvedResearchProject } from "../config/index.js";
import { validateResearchProjectDefinition } from "../conformance/validate-research-project-definition.js";
import { researchTaskProvenanceKeys } from "../contract/task-register.js";
import {
  readResearchProjectAuthority,
  type ResearchProjectAuthority,
} from "../mounted/research-project-authority.js";
import { withResearchProjectRecordOwner } from "../mounted/research-project-record-owner.js";
import { OperationalError } from "../operational-error.js";
import { createJsonTaskRegisterStore } from "./json-task-register-store.js";
import { createLegacyResearchTaskRegisterStore } from "./legacy-research-task-register-store.js";
import type { TaskRegisterStore } from "./types.js";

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
    const location = {
      targetRoot: root,
      registerPath: authority.paths.taskRegister,
      stateRoot: input.stateRoot,
    };
    const store =
      authority.kind === "json"
        ? createJsonTaskRegisterStore({
            ...location,
            provenanceKeys: researchTaskProvenanceKeys,
          })
        : createLegacyResearchTaskRegisterStore(location);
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
