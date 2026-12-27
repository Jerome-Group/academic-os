import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout } from "node:timers/promises";

import { GoogleUserRequester } from "../../src/google-user-requester.js";
import { withJournalMutationOwner } from "../../src/journal-mutation-owner.js";
import { writeFileAtomically } from "../../src/write-file-atomically.js";

interface FakeTaskList {
  id: string;
  title: string;
}

interface FakeTask {
  id: string;
  deleted?: boolean;
  [field: string]: unknown;
}

interface FakeTasksState {
  lists: FakeTaskList[];
  listReadFailures?: string[];
  loseListCreateResponse?: boolean;
  nextId?: number;
  taskPageSizes?: Record<string, number>;
  taskReadFailures?: string[];
  taskReadbackFailures?: string[];
  taskWriteFailures?: string[];
  taskWritesIgnored?: string[];
  taskCreateIdsMissing?: boolean;
  taskAfterCreateCorruptFile?: string;
  taskAfterPatchRenameDirectory?: string;
  tasks?: Record<string, FakeTask[]>;
  requests?: Array<{
    body?: unknown;
    credential?: string;
    method?: string;
    scopes?: string[];
    params?: unknown;
    url?: string;
  }>;
}

interface RequestOptions {
  url?: string;
  method?: string;
  data?: unknown;
  params?: unknown;
}

const listsUrl = "https://tasks.googleapis.com/tasks/v1/users/@me/lists";

const prototype = GoogleUserRequester.prototype as unknown as {
  request(
    this: GoogleUserRequester,
    options: RequestOptions,
  ): Promise<{ data: unknown }>;
};

prototype.request = async function (options) {
  const statePath = process.env.ACADEMIC_OS_FAKE_TASKS_STATE;
  if (statePath === undefined) {
    throw new Error("ACADEMIC_OS_FAKE_TASKS_STATE is required.");
  }
  const owner = { stateRoot: dirname(statePath), journalPath: statePath };
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await withJournalMutationOwner(owner, () =>
      requestUnderOwner(this, statePath, options),
    );
    if (result.kind === "owned") return result.value;
    if (result.reason !== "busy") throw new Error(result.evidence);
    await setTimeout(5);
  }
  throw new Error("Timed out waiting for the synthetic Tasks provider.");
};

async function requestUnderOwner(
  requester: GoogleUserRequester,
  statePath: string,
  options: RequestOptions,
): Promise<{ data: unknown }> {
  const state = JSON.parse(await readFile(statePath, "utf8")) as FakeTasksState;
  state.requests = [
    ...(state.requests ?? []),
    {
      ...(options.data === undefined ? {} : { body: options.data }),
      credential: requester.credentialPath,
      method: options.method ?? "GET",
      ...(options.params === undefined ? {} : { params: options.params }),
      scopes: requester.scopes,
      ...(options.url === undefined ? {} : { url: options.url }),
    },
  ];
  await writeFileAtomically(statePath, `${JSON.stringify(state)}\n`);

  if (options.method === "GET" && options.url === listsUrl) {
    if (state.listReadFailures?.includes("lists") === true) {
      throw new Error("Synthetic task-list read failed.");
    }
    return { data: { items: state.lists } };
  }

  if (options.method === "POST" && options.url === listsUrl) {
    const body = options.data as { title?: string };
    const list = {
      id: `created-${state.nextId ?? 1}`,
      title: body.title ?? "",
    };
    state.nextId = (state.nextId ?? 1) + 1;
    state.lists.push(list);
    await writeFileAtomically(statePath, `${JSON.stringify(state)}\n`);
    if (state.loseListCreateResponse)
      throw new Error("Synthetic list POST response loss.");
    return { data: list };
  }

  const taskMatch = options.url?.match(
    /^https:\/\/tasks\.googleapis\.com\/tasks\/v1\/lists\/([^/]+)\/tasks\/([^/]+)$/u,
  );
  if (taskMatch !== null && taskMatch !== undefined) {
    const listId = decodeURIComponent(taskMatch[1] ?? "");
    const taskId = decodeURIComponent(taskMatch[2] ?? "");
    const task = state.tasks?.[listId]?.find(({ id }) => id === taskId);
    if (options.method === "GET") {
      if (
        state.taskReadbackFailures?.some(
          (key) => key === taskId || key === listId,
        )
      )
        throw new Error("Synthetic task readback failed.");
      if (task === undefined) throw missingTask(taskId);
      return { data: task };
    }
    refuseWriteFailure(state, [listId, taskId]);
    if (task === undefined) throw missingTask(taskId);
    if (options.method === "PATCH") {
      if (state.taskWritesIgnored?.includes(taskId) !== true) {
        Object.assign(task, options.data);
      }
      await writeFileAtomically(statePath, `${JSON.stringify(state)}\n`);
      if (state.taskAfterPatchRenameDirectory !== undefined)
        await rename(
          state.taskAfterPatchRenameDirectory,
          `${state.taskAfterPatchRenameDirectory}-moved`,
        );
      return { data: task };
    }
    if (options.method === "DELETE") {
      task.deleted = true;
      await writeFileAtomically(statePath, `${JSON.stringify(state)}\n`);
      return { data: {} };
    }
  }

  const tasksMatch = options.url?.match(
    /^https:\/\/tasks\.googleapis\.com\/tasks\/v1\/lists\/([^/]+)\/tasks$/u,
  );
  if (
    options.method === "POST" &&
    tasksMatch !== null &&
    tasksMatch !== undefined
  ) {
    const listId = decodeURIComponent(tasksMatch[1] ?? "");
    refuseWriteFailure(state, [listId]);
    const written = options.data as Record<string, unknown>;
    const task: FakeTask = {
      id: `created-${state.nextId ?? 1}`,
      status: "needsAction",
      ...(state.taskWritesIgnored?.includes(listId) === true
        ? { title: written.title }
        : written),
    };
    state.nextId = (state.nextId ?? 1) + 1;
    state.tasks = {
      ...state.tasks,
      [listId]: [...(state.tasks?.[listId] ?? []), task],
    };
    await writeFileAtomically(statePath, `${JSON.stringify(state)}\n`);
    if (state.taskAfterCreateCorruptFile !== undefined)
      await writeFile(
        state.taskAfterCreateCorruptFile,
        "{synthetic lifecycle corruption",
      );
    return { data: state.taskCreateIdsMissing === true ? {} : task };
  }
  if (
    options.method === "GET" &&
    tasksMatch !== null &&
    tasksMatch !== undefined
  ) {
    const listId = decodeURIComponent(tasksMatch[1] ?? "");
    if (state.taskReadFailures?.includes(listId) === true) {
      throw new Error(`Synthetic task read failed for ${listId}.`);
    }
    const tasks = state.tasks?.[listId] ?? [];
    const params = options.params as { pageToken?: string } | undefined;
    const offset = Number(params?.pageToken ?? "0");
    const pageSize = state.taskPageSizes?.[listId] ?? tasks.length;
    const nextOffset = offset + Math.max(pageSize, 1);
    return {
      data: {
        items: tasks.slice(offset, nextOffset),
        ...(nextOffset < tasks.length
          ? { nextPageToken: String(nextOffset) }
          : {}),
      },
    };
  }

  throw new Error(`Unexpected synthetic Tasks request: ${options.url}.`);
}

function refuseWriteFailure(state: FakeTasksState, keys: string[]): void {
  const refused = keys.find(
    (key) => state.taskWriteFailures?.includes(key) === true,
  );
  if (refused !== undefined) {
    throw Object.assign(
      new Error(`Synthetic task write failed for ${refused}.`),
      { code: 403 },
    );
  }
}

function missingTask(taskId: string): Error {
  return Object.assign(new Error(`No synthetic task ${taskId}.`), {
    code: 404,
  });
}
