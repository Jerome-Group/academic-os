import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { createResearchTaskRegisterStore } from "../../src/tasks/research-task-register-store.js";

const roots: string[] = [];
const definition = {
  contract_version: 4,
  project: {
    key: "example",
    folder: "Example",
    title: "Example research",
    status: "active",
  },
  profile: "generic",
  evidence: { identity: "owner-supplied", confirmation: "confirmed" },
};

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "research-task-json-"));
  roots.push(root);
  const projectRoot = join(root, "Example");
  const stateRoot = join(root, "state");
  const admin = join(projectRoot, "00 Project Admin");
  await mkdir(admin, { recursive: true });
  await mkdir(stateRoot, { mode: 0o700 });
  const store = createResearchTaskRegisterStore({
    resolveRoot: async () => projectRoot,
    stateRoot,
    project: {
      root,
      key: "example",
      folder: "Example",
      status: "active",
    },
  });
  return { admin, store };
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("Research task register authority", () => {
  it("preserves JSON annotations and provenance through an update and a zero-change replay", async () => {
    const { admin, store } = await fixture();
    await writeFile(
      join(admin, "10 Project Definition.json"),
      JSON.stringify(definition),
    );
    const registerPath = join(admin, "30 Task Register.json");
    await writeFile(
      registerPath,
      JSON.stringify({
        list_id: "list",
        annotation: "retained",
        tasks: [
          {
            task_id: "task",
            title: "Read",
            status: "open",
            annotation: { source: "owner" },
            provenance: { claim: "C-1", meeting: "Meeting.md" },
          },
        ],
      }),
    );
    const register = await store.read();
    assert.ok(register);
    assert.ok(register.tasks[0]);
    register.tasks[0].status = "completed";
    await store.write(register);
    const bytes = await readFile(registerPath, "utf8");
    assert.deepEqual(JSON.parse(bytes), {
      list_id: "list",
      annotation: "retained",
      tasks: [
        {
          task_id: "task",
          title: "Read",
          status: "completed",
          annotation: { source: "owner" },
          provenance: { claim: "C-1", meeting: "Meeting.md" },
        },
      ],
    });
    await store.write(register);
    assert.equal(await readFile(registerPath, "utf8"), bytes);
  });

  it("keeps YAML authoritative while JSON registers are staged without a Definition", async () => {
    const { admin, store } = await fixture();
    const yamlPath = join(admin, "30 Task Register.yaml");
    const stagedPath = join(admin, "30 Task Register.json");
    await writeFile(yamlPath, "list_id: legacy\ntasks: []\n");
    const staged = JSON.stringify({ list_id: "staged", tasks: [] });
    await writeFile(stagedPath, staged);
    assert.equal((await store.read())?.listId, "legacy");
    await store.write({ listId: "legacy", tasks: [] });
    assert.equal(await readFile(stagedPath, "utf8"), staged);
  });

  it("refuses an authority cutover after reading and preserves both registers", async () => {
    const { admin, store } = await fixture();
    const yamlPath = join(admin, "30 Task Register.yaml");
    const yaml = "list_id: legacy\ntasks: []\n";
    await writeFile(yamlPath, yaml);
    const register = await store.read();
    assert.ok(register);
    await writeFile(
      join(admin, "10 Project Definition.json"),
      JSON.stringify(definition),
    );
    const jsonPath = join(admin, "30 Task Register.json");
    const json = JSON.stringify({ list_id: "current", tasks: [] });
    await writeFile(jsonPath, json);
    await assert.rejects(store.write(register), /metadata authority changed/u);
    assert.equal(await readFile(yamlPath, "utf8"), yaml);
    assert.equal(await readFile(jsonPath, "utf8"), json);
  });

  it("rejects duplicate JSON keys and never falls back to the retained YAML register", async () => {
    const { admin, store } = await fixture();
    await writeFile(
      join(admin, "10 Project Definition.json"),
      JSON.stringify(definition),
    );
    await writeFile(join(admin, "30 Task Register.yaml"), "tasks: []\n");
    await writeFile(
      join(admin, "30 Task Register.json"),
      '{"tasks":[],"tasks":[]}',
    );
    await assert.rejects(store.read(), /not a readable Task register/u);
  });

  it("refuses replacement of JSON bytes observed before a competing writer", async () => {
    const { admin, store } = await fixture();
    await writeFile(
      join(admin, "10 Project Definition.json"),
      JSON.stringify(definition),
    );
    const path = join(admin, "30 Task Register.json");
    await writeFile(path, '{"tasks":[]}');
    const register = await store.read();
    assert.ok(register);
    const competing = '{"tasks":[],"annotation":"competing writer"}';
    await writeFile(path, competing);
    await assert.rejects(store.write(register), /changed after it was read/u);
    assert.equal(await readFile(path, "utf8"), competing);
  });

  it("refuses a valid JSON Definition for a different configured project", async () => {
    const { admin, store } = await fixture();
    const wrong = {
      ...definition,
      project: { ...definition.project, key: "other" },
    };
    await writeFile(
      join(admin, "10 Project Definition.json"),
      JSON.stringify(wrong),
    );
    await writeFile(join(admin, "30 Task Register.json"), '{"tasks":[]}');
    await assert.rejects(
      store.read(),
      /does not match the configured Task target/u,
    );
  });

  it("retains a readable register when a projected write exceeds the JSON limit", async () => {
    const { admin, store } = await fixture();
    await writeFile(
      join(admin, "10 Project Definition.json"),
      JSON.stringify(definition),
    );
    const path = join(admin, "30 Task Register.json");
    const initial = '{"tasks":[]}';
    await writeFile(path, initial);
    const register = await store.read();
    assert.ok(register);
    register.tasks.push({ title: "x".repeat(8 * 1024 * 1024), status: "open" });
    await assert.rejects(
      store.write(register),
      /not a readable Task register/u,
    );
    assert.equal(await readFile(path, "utf8"), initial);
  });
});
