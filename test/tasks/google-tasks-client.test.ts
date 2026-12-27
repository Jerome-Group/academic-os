import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createGoogleTaskListReader,
  createGoogleTaskListWriter,
  createGoogleTaskOperationWriter,
  createGoogleTaskRefreshReader,
  type TasksHttpRequest,
  type TasksRequester,
} from "../../src/tasks/index.js";

describe("Google Tasks adapter", () => {
  it("pages task lists and creates one from its exact title", async () => {
    const requests: TasksHttpRequest[] = [];
    const requester: TasksRequester = {
      request: async <T>(request: TasksHttpRequest) => {
        requests.push(request);
        if (request.method === "POST") return { data: { id: "created" } as T };
        return {
          data: (request.params?.pageToken === undefined
            ? { items: [{ id: "first", title: "MH2100" }], nextPageToken: "2" }
            : { items: [{ id: "second", title: "MH2101" }] }) as T,
        };
      },
    };
    const reader = createGoogleTaskListReader("/private/read", requester);
    const writer = createGoogleTaskListWriter("/private/write", requester);

    assert.deepEqual(await reader.listTaskLists(), [
      { id: "first", title: "MH2100" },
      { id: "second", title: "MH2101" },
    ]);
    assert.deepEqual(await writer.createTaskList("MH2100"), { id: "created" });
    assert.equal(
      requests.find(({ method }) => method === "POST")?.retry,
      false,
    );
    assert.deepEqual(
      requests.map(({ url, method, params, data }) => ({
        url,
        method,
        pageToken: params?.pageToken,
        data,
      })),
      [
        {
          url: "https://tasks.googleapis.com/tasks/v1/users/@me/lists",
          method: "GET",
          pageToken: undefined,
          data: undefined,
        },
        {
          url: "https://tasks.googleapis.com/tasks/v1/users/@me/lists",
          method: "GET",
          pageToken: "2",
          data: undefined,
        },
        {
          url: "https://tasks.googleapis.com/tasks/v1/users/@me/lists",
          method: "POST",
          pageToken: undefined,
          data: { title: "MH2100" },
        },
      ],
    );
  });

  it("refuses a created list the provider gave no ID for", async () => {
    const writer = createGoogleTaskListWriter("/private/write", {
      request: async <T>() => ({ data: {} as T }),
    });

    await assert.rejects(
      async () => await writer.createTaskList("MH2100"),
      /returned no ID/u,
    );
  });

  it("reads completed, hidden, deleted and assigned tasks across every page", async () => {
    const requests: TasksHttpRequest[] = [];
    const requester: TasksRequester = {
      request: async <T>(request: TasksHttpRequest) => {
        requests.push(request);
        return {
          data: (request.params?.pageToken === undefined
            ? { items: [{ id: "open" }], nextPageToken: "2" }
            : { items: [{ id: "gone", deleted: true }] }) as T,
        };
      },
    };
    const reader = createGoogleTaskRefreshReader("/private/read", requester);

    assert.deepEqual(await reader.listTasks({ listId: "list/one" }), [
      { id: "open" },
      { id: "gone", deleted: true },
    ]);
    assert.ok(
      requests.every(
        ({ url, method, params }) =>
          method === "GET" &&
          url ===
            "https://tasks.googleapis.com/tasks/v1/lists/list%2Fone/tasks" &&
          params?.showCompleted === true &&
          params?.showDeleted === true &&
          params?.showHidden === true &&
          params?.showAssigned === true &&
          params?.maxResults === 100,
      ),
    );
  });

  it("creates, patches, reads and deletes one task in its list", async () => {
    const requests: TasksHttpRequest[] = [];
    const requester: TasksRequester = {
      request: async <T>(request: TasksHttpRequest) => {
        requests.push(request);
        return {
          data: {
            id: request.method === "GET" ? "task/one" : "created",
            title: "Attempt tutorial 3",
          } as T,
        };
      },
    };
    const writer = createGoogleTaskOperationWriter("/private/write", requester);

    assert.deepEqual(
      await writer.createTask({
        listId: "list/one",
        task: { title: "Attempt tutorial 3", due: "2026-08-27T00:00:00.000Z" },
      }),
      { id: "created" },
    );
    await writer.patchTask({
      listId: "list/one",
      taskId: "task/one",
      patch: { status: "completed" },
    });
    assert.deepEqual(
      await writer.readTask({ listId: "list/one", taskId: "task/one" }),
      { id: "task/one", title: "Attempt tutorial 3" },
    );
    await writer.deleteTask({ listId: "list/one", taskId: "task/one" });

    assert.ok(
      requests
        .filter(({ method }) => method !== "GET")
        .every(({ retry }) => retry === false),
    );
    assert.deepEqual(
      requests.map(({ url, method, data }) => ({ url, method, data })),
      [
        {
          url: "https://tasks.googleapis.com/tasks/v1/lists/list%2Fone/tasks",
          method: "POST",
          data: {
            title: "Attempt tutorial 3",
            due: "2026-08-27T00:00:00.000Z",
          },
        },
        {
          url: "https://tasks.googleapis.com/tasks/v1/lists/list%2Fone/tasks/task%2Fone",
          method: "PATCH",
          data: { status: "completed" },
        },
        {
          url: "https://tasks.googleapis.com/tasks/v1/lists/list%2Fone/tasks/task%2Fone",
          method: "GET",
          data: undefined,
        },
        {
          url: "https://tasks.googleapis.com/tasks/v1/lists/list%2Fone/tasks/task%2Fone",
          method: "DELETE",
          data: undefined,
        },
      ],
    );
  });

  it("reads a task Google no longer has as absent rather than as a failure", async () => {
    const writer = createGoogleTaskOperationWriter("/private/write", {
      request: async () => {
        throw Object.assign(new Error("Not Found"), { code: 404 });
      },
    });

    assert.equal(
      await writer.readTask({ listId: "list-one", taskId: "gone" }),
      undefined,
    );
  });

  it("refuses a created task the provider gave no ID for", async () => {
    const writer = createGoogleTaskOperationWriter("/private/write", {
      request: async <T>() => ({ data: {} as T }),
    });

    await assert.rejects(
      async () =>
        await writer.createTask({
          listId: "list-one",
          task: { title: "Attempt tutorial 3" },
        }),
      /returned no ID/u,
    );
  });
});

it("refuses cycling and empty Tasks pagination tokens before a third request", async () => {
  for (const token of ["repeat", "", null, 42]) {
    for (const kind of ["lists", "tasks"]) {
      let calls = 0;
      const requester: TasksRequester = {
        request: async <T>() => {
          calls += 1;
          if (calls > 3) throw new Error("fixture loop limit");
          return { data: { items: [], nextPageToken: token } as T };
        },
      };
      const pull =
        kind === "lists"
          ? () =>
              createGoogleTaskListReader(
                "/private/synthetic",
                requester,
              ).listTaskLists()
          : () =>
              createGoogleTaskRefreshReader(
                "/private/synthetic",
                requester,
              ).listTasks({ listId: "synthetic" });
      await assert.rejects(pull, /invalid or repeated pagination token/u);
      assert.equal(calls, token === "repeat" ? 2 : 1);
    }
  }
});

it("refuses malformed Tasks pages before they can authorize a partial list", async () => {
  for (const page of [
    null,
    { items: "invalid" },
    { items: [null] },
    { items: [{ title: "Unidentified" }] },
  ]) {
    const reader = createGoogleTaskRefreshReader("/private/synthetic", {
      request: async <T>() => ({ data: page as T }),
    });
    await assert.rejects(
      reader.listTasks({ listId: "fixture" }),
      /malformed Tasks page/u,
    );
  }
});

it("refuses an empty successful Task read instead of treating it as deletion", async () => {
  const writer = createGoogleTaskOperationWriter("/private/synthetic", {
    request: async <T>() => ({ data: undefined as T }),
  });
  await assert.rejects(
    writer.readTask({ listId: "fixture", taskId: "known" }),
    /malformed Task readback/u,
  );
});

it("refuses a successful read of a different Task ID", async () => {
  const writer = createGoogleTaskOperationWriter("/private/synthetic", {
    request: async <T>() => ({ data: { id: "another" } as T }),
  });
  await assert.rejects(
    writer.readTask({ listId: "fixture", taskId: "known" }),
    /returned a different Task ID/u,
  );
});

it("rejects overlong or incomplete walks and duplicate identities", async () => {
  const read = (next: (call: number) => unknown) => {
    let calls = 0;
    const reader = createGoogleTaskRefreshReader("/private/synthetic", {
      request: async <T>() => ({ data: next(++calls) as T }),
    });
    return {
      result: reader.listTasks({ listId: "fixture" }),
      calls: () => calls,
    };
  };
  const oversized = read(() => ({
    items: Array.from({ length: 101 }, (_, index) => ({ id: String(index) })),
  }));
  await assert.rejects(oversized.result, /malformed Tasks page/u);
  assert.equal(oversized.calls(), 1);

  const tooManyPages = read((call) => ({ nextPageToken: String(call) }));
  await assert.rejects(tooManyPages.result, /exceeded the page limit/u);
  assert.equal(tooManyPages.calls(), 2_000);

  const duplicate = read((call) => ({
    items: [{ id: "same" }],
    ...(call === 1 && { nextPageToken: "second" }),
  }));
  await assert.rejects(duplicate.result, /duplicate ID/u);
  assert.equal(duplicate.calls(), 2);

  const empty = read(() => ({}));
  assert.deepEqual(await empty.result, []);
});

it("refuses a Task-list page with an unidentified title", async () => {
  const reader = createGoogleTaskListReader("/private/synthetic", {
    request: async <T>() => ({ data: { items: [{ id: "list" }] } as T }),
  });
  await assert.rejects(reader.listTaskLists(), /malformed Tasks page/u);
});

it("does not interpret a server error as a missing Task", async () => {
  const failure = Object.assign(new Error("Synthetic server error"), {
    code: 404,
    response: { status: 500 },
  });
  const writer = createGoogleTaskOperationWriter("/private/synthetic", {
    request: async () => {
      throw failure;
    },
  });
  await assert.rejects(
    writer.readTask({ listId: "fixture", taskId: "known" }),
    failure,
  );
});
