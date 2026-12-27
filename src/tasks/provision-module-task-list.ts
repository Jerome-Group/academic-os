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
  recoverCreate?: { listId: string; ownerEvidence: string } | undefined;
}

interface ProvisionIntent {
  target: string;
  before?: readonly string[];
  listId?: string;
}

export async function provisionTaskList(
  input: ProvisionInput,
): Promise<TaskTargetProvisionReport> {
  const recovery = input.recoverCreate;
  if (
    recovery !== undefined &&
    (!input.apply ||
      !nonblank(recovery.listId) ||
      !nonblank(recovery.ownerEvidence))
  )
    throw provisionFailure(
      "Task-list create recovery needs --apply, an exact list ID and owner evidence.",
    );

  const stateRoot = await resolveStateRoot(input.state);
  const directory = join(stateRoot, "task-list-provision");
  if (input.apply)
    await mkdir(directory, { mode: 0o700 }).catch((error: unknown) => {
      if (!hasCode(error, "EEXIST")) throw error;
    });
  const exists = await requireDirectory(directory).then(
    () => true,
    (error: unknown) => {
      if (!input.apply && hasCode(error, "ENOENT")) return false;
      throw error;
    },
  );
  const identity = targetIdentity(input.target);
  const titlePath = async () =>
    (await findTargetIntent(directory, identity)) ??
    join(directory, titleIntentName(input.target.title));
  if (!input.apply)
    return observeAndProvision(input, exists ? await titlePath() : undefined);

  const targetPath = join(directory, `target-${sha256(identity)}.json`);
  const byTarget = await withJournalMutationOwner(
    { stateRoot, journalPath: targetPath },
    async () => {
      const path = await titlePath();
      return withJournalMutationOwner({ stateRoot, journalPath: path }, () =>
        observeAndProvision(input, path),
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
    if ((await readProvisionIntent(path))?.target !== identity) continue;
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
    intentPath === undefined
      ? undefined
      : await readProvisionIntent(intentPath);
  const identity = targetIdentity(input.target);
  const legacyId =
    intentPath === undefined
      ? undefined
      : await readPrivateOptional(`${intentPath}.id`);
  if (legacyId !== undefined && intent === undefined)
    throw provisionFailure(
      "The private Task-list create intent is incomplete.",
    );

  if (
    legacyId !== undefined &&
    (!nonblank(legacyId) ||
      (intent?.listId !== undefined && intent.listId !== legacyId))
  )
    throw provisionFailure(
      "The recorded Task-list create IDs are invalid or inconsistent.",
    );
  let knownId = intent?.listId ?? legacyId;
  if (knownId !== undefined && intent?.before?.includes(knownId))
    throw provisionFailure(
      "The recorded list ID was already visible before the create.",
    );

  const boundListId = register?.listId;
  const selection = input.recoverCreate?.listId;
  const ownsIntent = intent?.target === identity;
  if (selection !== undefined) {
    if (boundListId !== undefined && boundListId !== selection)
      throw provisionFailure(
        "The Task register is already bound to a different list ID.",
      );
    if (!ownsIntent && (intent !== undefined || boundListId === undefined))
      throw provisionFailure(
        "This target has no unresolved Task-list create to recover.",
      );
    if (knownId !== undefined && selection !== knownId)
      throw provisionFailure(
        "Recovery ID differs from the recorded Task-list create ID.",
      );
    if (intent?.before?.includes(selection))
      throw provisionFailure(
        "This list ID was already visible before the create.",
      );
    if (!lists.some(({ id }) => id === selection))
      throw provisionFailure(
        "The recovery list ID is not visible to the configured reader.",
      );
    if (ownsIntent) knownId ??= selection;
  }
  if (ownsIntent && knownId === undefined)
    throw provisionFailure(
      "A previous Task-list create remains unresolved. If the owner can verify its exact ID independently, retry with --apply --recover-list-id <id> --owner-evidence <reference>.",
    );

  // Keep the confirmed ID in the intent before cleanup can remove its legacy sidecar.
  if (
    input.apply &&
    intentPath !== undefined &&
    ownsIntent &&
    intent.listId === undefined &&
    knownId !== undefined
  )
    await recordKnownId(intentPath, intent, knownId);

  // A seeded register can exist before its Task list is bound.
  if (boundListId !== undefined) {
    if (!lists.some(({ id }) => id === boundListId)) {
      throw new OperationalError(
        "missing-target",
        `The Task register for ${title} names a task list Google does not have: ${boundListId}.`,
      );
    }
    if (ownsIntent && intentPath !== undefined) {
      if (knownId !== boundListId)
        throw provisionFailure(
          "The Task register is bound to a different ID than the unresolved create.",
        );
      if (input.apply) await clearIntent(intentPath, true);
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

  if (intent !== undefined && !ownsIntent)
    throw provisionFailure(
      "A different target has an unresolved create for this Task-list title.",
    );
  const named =
    knownId === undefined
      ? lists.filter((list) => list.title === title)
      : lists.filter(({ id }) => id === knownId);
  if (named.length > 1) {
    throw new OperationalError(
      "ambiguous-target",
      `Task-list provisioning found ${named.length} matching lists for ${title}.`,
    );
  }
  const adopted = named[0];
  if (knownId !== undefined && adopted === undefined)
    throw provisionFailure(
      "A previous Task-list create remains unresolved; its recorded ID is not visible to the configured reader.",
    );
  if (!input.apply || intentPath === undefined) {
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
    const before = lists.map((list) => requireListId(list, title));
    const pending = { target: identity, before };
    await publish(
      dirname(intentPath),
      basename(intentPath),
      JSON.stringify(pending),
    );
    try {
      listId = requireListId(await input.writer.createTaskList(title), title);
    } catch (error) {
      if (definitiveTaskProviderRejection(error)) await clearIntent(intentPath);
      throw error;
    }
    if (before.includes(listId))
      throw provisionFailure(
        "The create returned a list ID already visible before the create.",
      );
    await recordKnownId(intentPath, pending, listId);
    const readback = await input.reader.listTaskLists();
    if (!readback.some(({ id }) => id === listId))
      throw provisionFailure(
        "The created Task-list ID is not visible to the configured reader; create remains unresolved.",
      );
  }
  await input.registerStore.write({ listId, tasks: register?.tasks ?? [] });
  if (intent !== undefined || adopted === undefined)
    await clearIntent(intentPath, intent !== undefined);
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
  recoverCreate?: ProvisionInput["recoverCreate"];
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
    recoverCreate: input.recoverCreate,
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

async function readProvisionIntent(
  path: string,
): Promise<ProvisionIntent | undefined> {
  const contents = await readPrivateOptional(path);
  if (contents === undefined) return undefined;
  const record: unknown = JSON.parse(contents);
  if (
    Array.isArray(record) &&
    record.length === 2 &&
    (record[0] === "module" || record[0] === "research-project") &&
    nonblank(record[1])
  )
    return { target: contents };
  if (
    record !== null &&
    typeof record === "object" &&
    "target" in record &&
    nonblank(record.target)
  ) {
    const listId = "listId" in record ? record.listId : undefined;
    if (listId !== undefined && !nonblank(listId))
      throw provisionFailure("The recorded Task-list create ID is invalid.");
    if ("before" in record) {
      if (Array.isArray(record.before) && record.before.every(nonblank))
        return {
          target: record.target,
          before: record.before,
          ...(listId === undefined ? {} : { listId }),
        };
    } else if (listId !== undefined) {
      return { target: record.target, listId };
    }
  }
  throw provisionFailure("The private Task-list create intent is malformed.");
}

async function recordKnownId(
  path: string,
  intent: ProvisionIntent,
  listId: string,
): Promise<void> {
  await publish(
    dirname(path),
    basename(path),
    JSON.stringify({ ...intent, listId }),
    {
      replaceExisting: true,
    },
  );
}

function readPrivateOptional(path: string): Promise<string | undefined> {
  return readPrivateFile(path).catch((error: unknown) => {
    if (!hasCode(error, "ENOENT")) throw error;
    return undefined;
  });
}

async function clearIntent(
  path: string,
  cleanupLegacySidecar = false,
): Promise<void> {
  if (cleanupLegacySidecar) {
    // Seal any intent replacement left by an interrupted invocation.
    await syncDirectory(dirname(path));
    await unlink(`${path}.id`).catch((error: unknown) => {
      if (!hasCode(error, "ENOENT")) throw error;
    });
    // Make the sidecar removal durable before unlinking the intent.
    await syncDirectory(dirname(path));
  }
  await unlink(path);
  await syncDirectory(dirname(path));
}

function provisionFailure(message: string): OperationalError {
  return new OperationalError("operational-failure", message);
}

function requireListId(list: { id?: string }, title: string): string {
  if (!nonblank(list.id)) {
    throw new OperationalError(
      "invalid-target",
      `Task-list provisioning found no provider ID for ${title}.`,
    );
  }
  return list.id;
}

function nonblank(value: unknown): value is string {
  return (
    typeof value === "string" && value.trim() !== "" && !value.includes("\0")
  );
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
