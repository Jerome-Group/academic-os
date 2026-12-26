import { GoogleUserRequester } from "../google-user-requester.js";
import { checkedNextPageToken } from "../provider-page-token.js";

import { TaskReadbackConflictError } from "./task-failure.js";
import type {
  LiveTask,
  TaskList,
  TaskListReader,
  TaskListWriter,
  TaskOperationWriter,
  TaskRefreshReader,
} from "./types.js";

export const TASKS_READONLY_SCOPE =
  "https://www.googleapis.com/auth/tasks.readonly";
export const TASKS_WRITE_SCOPE = "https://www.googleapis.com/auth/tasks";

const tasksApiUrl = "https://tasks.googleapis.com/tasks/v1";
const taskListsUrl = `${tasksApiUrl}/users/@me/lists`;

// `tasklists.list` pages at 1000 and `tasks.list` at 100; both are the documented maxima, so a
// module's list and its tasks each arrive in as few pages as the API allows.
const TASK_LIST_PAGE_SIZE = 1000;
const TASK_PAGE_SIZE = 100;
const MAX_TASK_PAGES = 2_000;
const MAX_TASK_ITEMS = 100_000;

export interface TasksHttpRequest {
  url: string;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  params?: {
    maxResults?: number;
    pageToken?: string;
    showCompleted?: true;
    showDeleted?: true;
    showHidden?: true;
    showAssigned?: true;
  };
  data?: Record<string, unknown>;
  retry?: false;
}

export interface TasksRequester {
  request<T>(request: TasksHttpRequest): Promise<{ data: T }>;
}

interface TaskListPage {
  items?: TaskList[];
  nextPageToken?: string;
}

interface TaskPage {
  items?: LiveTask[];
  nextPageToken?: string;
}

export function createGoogleTaskListReader(
  credentialPath: string,
  requester: TasksRequester = new GoogleUserRequester(
    credentialPath,
    TASKS_READONLY_SCOPE,
  ),
): TaskListReader {
  return {
    listTaskLists: async () =>
      await readPages<TaskList>(
        TASK_LIST_PAGE_SIZE,
        async (pageToken) => {
          const response: { data: TaskListPage } = await requester.request({
            url: taskListsUrl,
            method: "GET",
            params: {
              maxResults: TASK_LIST_PAGE_SIZE,
              ...(pageToken === undefined ? {} : { pageToken }),
            },
          });
          return response.data;
        },
        (list) => typeof list.title === "string",
      ),
  };
}

export function createGoogleTaskListWriter(
  credentialPath: string,
  requester: TasksRequester = new GoogleUserRequester(
    credentialPath,
    TASKS_WRITE_SCOPE,
  ),
): TaskListWriter {
  return {
    createTaskList: async (title) => {
      const response: { data: { id?: string } } = await requester.request({
        url: taskListsUrl,
        method: "POST",
        retry: false,
        data: { title },
      });
      const id = providerId(response.data);
      if (id === undefined) {
        throw new Error(`Task-list creation returned no ID for ${title}.`);
      }
      return { id };
    },
  };
}

export function createGoogleTaskRefreshReader(
  credentialPath: string,
  requester: TasksRequester = new GoogleUserRequester(
    credentialPath,
    TASKS_READONLY_SCOPE,
  ),
): TaskRefreshReader {
  return {
    listTasks: async ({ listId }) =>
      // Completed tasks are hidden and a deletion is a flag rather than an absence, so a pull
      // must include every visibility category before absence can establish cancellation.
      await readPages<LiveTask>(TASK_PAGE_SIZE, async (pageToken) => {
        const response: { data: TaskPage } = await requester.request({
          url: taskCollectionUrl(listId),
          method: "GET",
          params: {
            maxResults: TASK_PAGE_SIZE,
            showCompleted: true,
            showDeleted: true,
            showHidden: true,
            showAssigned: true,
            ...(pageToken === undefined ? {} : { pageToken }),
          },
        });
        return response.data;
      }),
  };
}

export function createGoogleTaskOperationWriter(
  credentialPath: string,
  requester: TasksRequester = new GoogleUserRequester(
    credentialPath,
    TASKS_WRITE_SCOPE,
  ),
): TaskOperationWriter {
  return {
    createTask: async ({ listId, task }) => {
      const response: { data: { id?: string } } = await requester.request({
        url: taskCollectionUrl(listId),
        method: "POST",
        retry: false,
        data: { ...task },
      });
      const id = providerId(response.data);
      if (id === undefined) {
        throw new Error(`Task creation returned no ID for ${task.title}.`);
      }
      return { id };
    },
    patchTask: async ({ listId, taskId, patch }) => {
      await requester.request({
        url: taskUrl(listId, taskId),
        method: "PATCH",
        retry: false,
        data: { ...patch },
      });
    },
    readTask: async ({ listId, taskId }) => {
      try {
        const response: { data: LiveTask } = await requester.request({
          url: taskUrl(listId, taskId),
          method: "GET",
        });
        if (providerId(response.data) === undefined)
          throw new Error("Provider returned a malformed Task readback.");
        if (response.data.id !== taskId)
          throw new TaskReadbackConflictError(
            "Provider returned a different Task ID.",
          );
        return response.data;
      } catch (error) {
        // A task Google no longer has is the verified outcome of a cancel push, not a failure.
        if (isMissingTaskError(error)) return undefined;
        throw error;
      }
    },
    deleteTask: async ({ listId, taskId }) => {
      await requester.request({
        url: taskUrl(listId, taskId),
        method: "DELETE",
        retry: false,
      });
    },
  };
}

function isMissingTaskError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const value = error as { code?: unknown; response?: { status?: unknown } };
  return (value.response?.status ?? value.code) === 404;
}

function taskUrl(listId: string, taskId: string): string {
  return `${taskCollectionUrl(listId)}/${encodeURIComponent(taskId)}`;
}

function taskCollectionUrl(listId: string): string {
  return `${tasksApiUrl}/lists/${encodeURIComponent(listId)}/tasks`;
}

async function readPages<TItem extends { id?: string }>(
  pageSize: number,
  readPage: (
    pageToken: string | undefined,
  ) => Promise<{ items?: TItem[]; nextPageToken?: string }>,
  validateItem?: (item: TItem) => boolean,
): Promise<TItem[]> {
  const items: TItem[] = [];
  let pageToken: string | undefined;
  const seenPageTokens = new Set<string>();
  const seenIds = new Set<string>();
  do {
    if (seenPageTokens.size >= MAX_TASK_PAGES)
      throw new Error("Provider Tasks pagination exceeded the page limit.");
    const page = await readPage(pageToken);
    if (
      typeof page !== "object" ||
      page === null ||
      Array.isArray(page) ||
      (page.items !== undefined &&
        (!Array.isArray(page.items) || page.items.length > pageSize))
    )
      throw new Error("Provider returned a malformed Tasks page.");
    const received = page.items ?? [];
    if (items.length + received.length > MAX_TASK_ITEMS)
      throw new Error("Provider Tasks pagination exceeded the item limit.");
    for (const item of received) {
      const id = providerId(item);
      if (
        id === undefined ||
        (validateItem !== undefined && !validateItem(item))
      )
        throw new Error("Provider returned a malformed Tasks page.");
      if (seenIds.has(id))
        throw new Error("Provider Tasks pagination returned a duplicate ID.");
      seenIds.add(id);
      items.push(item);
    }
    pageToken = checkedNextPageToken(page.nextPageToken, seenPageTokens);
  } while (pageToken !== undefined);
  return items;
}

function providerId(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return undefined;
  const id: unknown = Reflect.get(value, "id");
  return typeof id === "string" && id.trim() !== "" && !id.includes("\0")
    ? id
    : undefined;
}
