import { mkdir, opendir, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { sha256 } from "../checksum.js";
import { resolveStateRoot } from "../config/resolve-state-root.js";
import { withJournalMutationOwner } from "../journal-mutation-owner.js";
import { OperationalError } from "../operational-error.js";
import { definitiveTaskProviderRejection } from "./task-failure.js";
import {
  hasCode,
  publish,
  readPrivateFile,
  requireDirectory,
  syncDirectory,
} from "./task-recovery-files.js";
import type {
  ConfiguredModuleIdentity,
  TaskListReader,
  TaskListWriter,
  TaskProvisionReport,
  TaskRegisterStore,
  TaskTargetIdentity,
  TaskTargetProvisionReport,
} from "./types.js";

type ProvisionState = Parameters<typeof resolveStateRoot>[0];

interface ProvisionInput {
  state: ProvisionState;
  target: TaskTargetIdentity;
  reader: TaskListReader;
  writer: TaskListWriter;
  registerStore: TaskRegisterStore;
  apply: boolean;
}

export async function provisionTaskList(
  input: ProvisionInput,
): Promise<TaskTargetProvisionReport> {
  if (!input.apply) return observeAndProvision(input);
  const stateRoot = await resolveStateRoot(input.state);
  const directory = join(stateRoot, "task-list-provision");
  await mkdir(directory, { mode: 0o700 }).catch((error: unknown) => {
    if (!hasCode(error, "EEXIST")) throw error;
  });
  await requireDirectory(directory);
  const identity = targetIdentity(input.target);
  const targetPath = join(directory, `target-${sha256(identity)}.json`);
  const byTarget = await withJournalMutationOwner(
    { stateRoot, journalPath: targetPath },
    async () => {
      const titlePath =
        (await findTargetIntent(directory, identity)) ??
        join(directory, titleIntentName(input.target.title));
      return withJournalMutationOwner(
        { stateRoot, journalPath: titlePath },
        () => observeAndProvision(input, titlePath),
      );
    },
  );
  if (byTarget.kind === "refused") throw provisionFailure(byTarget.evidence);
  if (byTarget.value.kind === "refused")
    throw provisionFailure(byTarget.value.evidence);
  return byTarget.value.value;
}

async function findTargetIntent(directory: string, identity: string) {
  let match: string | undefined;
  for await (const entry of await opendir(directory)) {
    if (!/^title-[a-f0-9]{64}\.json$/u.test(entry.name)) continue;
    const path = join(directory, entry.name);
    if ((await readIntent(path)) !== identity) continue;
    if (match !== undefined)
      throw provisionFailure(
        "This target has multiple unresolved Task-list creates; verify each before retrying.",
      );
    match = path;
  }
  return match;
}

function titleIntentName(title: string) {
  return `title-${sha256(title)}.json`;
}

function targetIdentity(target: TaskTargetIdentity) {
  return JSON.stringify([target.kind, target.key]);
}

async function observeAndProvision(
  input: ProvisionInput,
  intentPath?: string,
): Promise<TaskTargetProvisionReport> {
  const title = input.target.title;
  const register = await input.registerStore.read();
  const lists = await input.reader.listTaskLists();
  const intent =
    intentPath === undefined ? undefined : await readIntent(intentPath);
  const identity = targetIdentity(input.target);
  const knownIdPath = intentPath === undefined ? undefined : `${intentPath}.id`;
  const knownId =
    knownIdPath === undefined ? undefined : await readIntent(knownIdPath);
  if (knownId !== undefined && intent === undefined)
    throw provisionFailure(
      "The private Task-list create intent is incomplete.",
    );
  // Seeding writes the register before the list exists, so the header's ID — and never the file —
  // is what says the target is already bound. Without one, provisioning runs as it does for a
  // target with no register at all, and fills the skeleton it finds.
  const boundListId = register?.listId;
  if (boundListId !== undefined) {
    if (!lists.some(({ id }) => id === boundListId)) {
      throw new OperationalError(
        "missing-target",
        `The Task register for ${title} names a task list Google does not have: ${boundListId}.`,
      );
    }
    if (intent === identity && intentPath !== undefined) {
      if (knownId !== undefined && knownId !== boundListId)
        throw provisionFailure(
          "The Task register is bound to a different ID than the unresolved create.",
        );
      await clearIntent(intentPath);
    }
    return targetReport({
      target: input.target,
      outcome: "provisioned",
      title,
      action: "bound",
      listId: boundListId,
      register: "not-written",
    });
  }

  if (intent !== undefined && intent !== identity)
    throw provisionFailure(
      "A different target has an unresolved create for this Task-list title.",
    );
  const named =
    knownId === undefined
      ? lists.filter(
          (list) =>
            list.title !== undefined &&
            (intentPath === undefined
              ? list.title === title
              : titleIntentName(list.title) === basename(intentPath)),
        )
      : lists.filter(({ id }) => id === knownId);
  if (named.length > 1) {
    throw new OperationalError(
      "ambiguous-target",
      `Task-list provisioning found ${named.length} lists titled ${title}.`,
    );
  }
  const adopted = named[0];
  if (intentPath === undefined || knownIdPath === undefined) {
    return targetReport({
      target: input.target,
      outcome: "preview",
      title,
      action: adopted === undefined ? "would-create" : "would-adopt",
      listId: adopted === undefined ? null : requireListId(adopted, title),
      register: "not-written",
    });
  }
  let listId: string;
  if (adopted !== undefined) {
    listId = requireListId(adopted, title);
  } else {
    if (intent !== undefined)
      throw provisionFailure(
        "A previous Task-list create remains unresolved; retry after checking the provider.",
      );
    await publish(dirname(intentPath), basename(intentPath), identity);
    try {
      listId = requireListId(await input.writer.createTaskList(title), title);
    } catch (error) {
      if (definitiveTaskProviderRejection(error)) await clearIntent(intentPath);
      throw error;
    }
    await publish(dirname(knownIdPath), basename(knownIdPath), listId);
    const readback = await input.reader.listTaskLists();
    if (!readback.some(({ id }) => id === listId))
      throw provisionFailure(
        "The created Task-list ID is not visible to the configured reader; create remains unresolved.",
      );
  }
  await input.registerStore.write({ listId, tasks: register?.tasks ?? [] });
  if (intent !== undefined || adopted === undefined)
    await clearIntent(intentPath);
  return targetReport({
    target: input.target,
    outcome: "provisioned",
    title,
    action: adopted === undefined ? "created" : "adopted",
    listId,
    register: "written",
  });
}

export async function provisionModuleTaskList(input: {
  module: ConfiguredModuleIdentity;
  state: ProvisionState;
  reader: TaskListReader;
  writer: TaskListWriter;
  registerStore: TaskRegisterStore;
  apply: boolean;
}): Promise<TaskProvisionReport> {
  const target = await provisionTaskList({
    target: {
      kind: "module",
      key: `${input.module.semester}/${input.module.module}`,
      title: input.module.module,
    },
    state: input.state,
    reader: input.reader,
    writer: input.writer,
    registerStore: input.registerStore,
    apply: input.apply,
  });
  return {
    schemaVersion: 1,
    command: "tasks provision",
    outcome: target.outcome,
    module: input.module,
    list: target.list,
    register: target.register,
  };
}

function readIntent(path: string): Promise<string | undefined> {
  return readPrivateFile(path, 4096).catch((error: unknown) => {
    if (!hasCode(error, "ENOENT")) throw error;
    return undefined;
  });
}

async function clearIntent(path: string): Promise<void> {
  await unlink(`${path}.id`).catch((error: unknown) => {
    if (!hasCode(error, "ENOENT")) throw error;
  });
  await unlink(path);
  await syncDirectory(dirname(path));
}

function provisionFailure(message: string): OperationalError {
  return new OperationalError("operational-failure", message);
}

function requireListId(list: { id?: string }, title: string): string {
  if (
    typeof list.id !== "string" ||
    list.id.trim() === "" ||
    list.id.includes("\0")
  ) {
    throw new OperationalError(
      "invalid-target",
      `Task-list provisioning found no provider ID for ${title}.`,
    );
  }
  return list.id;
}

function targetReport(input: {
  target: TaskTargetIdentity;
  outcome: TaskProvisionReport["outcome"];
  title: string;
  action: TaskProvisionReport["list"]["action"];
  listId: string | null;
  register: TaskProvisionReport["register"];
}): TaskTargetProvisionReport {
  return {
    target: input.target,
    outcome: input.outcome,
    list: { title: input.title, action: input.action, listId: input.listId },
    register: input.register,
  };
}
