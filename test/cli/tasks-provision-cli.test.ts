import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import { sha256 } from "../../src/checksum.js";
import { taskRegisterPath } from "../../src/contract/task-register.js";
import {
  seededTaskRegister,
  writeTaskModuleDefinition,
} from "../fixtures/task-register.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const temporaryRoots: string[] = [];
const fakeTasksPreload = new URL(
  "../support/fake-tasks-preload.js",
  import.meta.url,
).href;

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("academic-os tasks provision", () => {
  it("advertises exact provisioning and recovery flags through the CLI", async () => {
    const index = await runCli(
      "capabilities",
      "index",
      "--action",
      "tasks provision",
      "--json",
    );
    assert.equal(index.exitCode, 0, index.stdout + index.stderr);
    const [action] = JSON.parse(index.stdout).actions;
    const help = await runCli("--help");
    assert.equal(help.exitCode, 0, help.stdout + help.stderr);
    assert.deepEqual(
      JSON.parse(help.stdout).actions.find(
        ({ id }: { id: string }) => id === action.id,
      ),
      action,
    );
    const missing = await runCli("tasks", "provision", "--json");
    assert.equal(missing.exitCode, 2, missing.stdout + missing.stderr);
    const { error } = JSON.parse(missing.stdout);
    assert.equal(error.code, "invalid-arguments");
    assert.deepEqual(action.usage, [error.message]);
    assert.equal(
      action.invocation,
      error.message.replace("Usage: academic-os", "bin/academic-os"),
    );
    for (const flag of [
      "--semester",
      "--module",
      "--research-project",
      "--apply",
      "--recover-list-id",
      "--owner-evidence",
    ]) {
      assert.ok(action.invocation.includes(flag), flag);
      assert.ok(action.options?.[flag], flag);
    }
  });

  it("previews a missing list without creating it or writing a register", async () => {
    const fixture = await setupFixture();

    const jsonResult = await runTasksProvision(fixture, "--json");
    const humanResult = await runTasksProvision(fixture);

    assert.equal(jsonResult.exitCode, 0, JSON.stringify(jsonResult));
    assert.deepEqual(JSON.parse(jsonResult.stdout), {
      schemaVersion: 1,
      command: "tasks provision",
      outcome: "preview",
      module: { semester: "Y2S1", module: "MH2100" },
      list: { title: "MH2100", action: "would-create", listId: null },
      register: "not-written",
    });
    assert.match(humanResult.stdout, /^Tasks provision: preview$/mu);
    assert.match(humanResult.stdout, /^MH2100 \(Y2S1\): would create$/mu);
    assert.match(humanResult.stdout, /^Register: not written$/mu);
    assert.equal(await readRegisterOrUndefined(fixture), undefined);

    const provider = await readProvider(fixture);
    assert.ok(provider.requests.every(({ method }) => method === "GET"));
    assert.ok(
      provider.requests.every(
        ({ credential, scopes }) =>
          credential === fixture.readCredential &&
          scopes.length === 1 &&
          scopes[0] === "https://www.googleapis.com/auth/tasks.readonly",
      ),
    );
  });

  it("creates the module's list under --apply and persists its exact ID", async () => {
    const fixture = await setupFixture();

    const result = await runTasksProvision(fixture, "--apply", "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "provisioned");
    assert.equal(report.list.action, "created");
    assert.equal(report.list.listId, "created-1");
    assert.equal(report.register, "written");
    assert.deepEqual(JSON.parse(await readRegisterText(fixture)), {
      list_id: "created-1",
      tasks: [],
    });

    const provider = await readProvider(fixture);
    const created = provider.requests.filter(({ method }) => method === "POST");
    assert.deepEqual(
      created.map(({ body, credential, scopes }) => ({
        body,
        credential,
        scopes,
      })),
      [
        {
          body: { title: "MH2100" },
          credential: fixture.writeCredential,
          scopes: ["https://www.googleapis.com/auth/tasks"],
        },
      ],
    );
  });

  it("sends only one create during concurrent apply and replays the saved binding", async () => {
    const fixture = await setupFixture();
    const contenders = await Promise.all([
      runTasksProvision(fixture, "--apply", "--json"),
      runTasksProvision(fixture, "--apply", "--json"),
    ]);

    assert.ok(contenders.some(({ exitCode }) => exitCode === 0));
    for (const result of contenders) {
      const report = JSON.parse(result.stdout);
      if (result.exitCode === 0) assert.equal(report.list.listId, "created-1");
      else {
        assert.equal(result.exitCode, 2);
        assert.match(report.error.message, /Another invocation owns/u);
      }
    }
    const replay = await runTasksProvision(fixture, "--apply", "--json");
    assert.equal(replay.exitCode, 0, JSON.stringify(replay));
    assert.equal(JSON.parse(replay.stdout).list.action, "bound");
    const provider = await readProvider(fixture);
    assert.deepEqual(provider.lists, [{ id: "created-1", title: "MH2100" }]);
    assert.equal(
      provider.requests.filter(({ method }) => method === "POST").length,
      1,
    );
    assert.deepEqual(JSON.parse(await readRegisterText(fixture)), {
      list_id: "created-1",
      tasks: [],
    });
  });

  it("requires owner-selected exact identity after a lost list POST response", async () => {
    const fixture = await setupFixture();
    await writeProvider(fixture, {
      lists: [{ id: "incumbent", title: "Existing list" }],
      loseListCreateResponse: true,
    });
    const apply = () => runTasksProvision(fixture, "--apply", "--json");
    const recover = (listId: string) =>
      runTasksProvision(
        fixture,
        "--apply",
        "--recover-list-id",
        listId,
        "--owner-evidence",
        "fixture-owner-provider-confirmation",
        "--json",
      );

    const interrupted = await apply();
    assert.equal(interrupted.exitCode, 2);

    const provider = await readProvider(fixture);
    assert.equal(provider.lists[1]?.id, "created-1");
    provider.lists[0] = { id: "incumbent", title: "MH2100" };
    provider.lists[1] = { id: "created-1", title: "Retitled original create" };
    await writeProvider(fixture, provider);

    for (const result of [
      await apply(),
      await runTasksProvision(fixture, "--json"),
    ]) {
      assert.equal(result.exitCode, 2);
      assert.match(
        JSON.parse(result.stdout).error.message,
        /--recover-list-id/u,
      );
    }
    const incumbent = await recover("incumbent");
    assert.equal(incumbent.exitCode, 2);
    assert.match(
      JSON.parse(incumbent.stdout).error.message,
      /before the create/u,
    );
    const invisible = await recover("invisible");
    assert.equal(invisible.exitCode, 2);
    assert.match(JSON.parse(invisible.stdout).error.message, /visible/u);
    assert.equal(await readRegisterOrUndefined(fixture), undefined);

    const recovered = await recover("created-1");
    assert.equal(recovered.exitCode, 0, JSON.stringify(recovered));
    assert.equal(JSON.parse(recovered.stdout).list.listId, "created-1");
    assert.deepEqual(JSON.parse(await readRegisterText(fixture)), {
      list_id: "created-1",
      tasks: [],
    });
    const replay = await apply();
    assert.equal(replay.exitCode, 0, JSON.stringify(replay));
    assert.equal(JSON.parse(replay.stdout).list.action, "bound");
    const finalProvider = await readProvider(fixture);
    assert.deepEqual(finalProvider.lists, provider.lists);
    assert.equal(
      finalProvider.requests.filter(({ method }) => method === "POST").length,
      1,
    );
  });

  it("replays a bound legacy create after an interruption during intent cleanup", async () => {
    const fixture = await setupFixture();
    await writeProvider(fixture, {
      lists: [{ id: "incumbent", title: "Existing list" }],
      loseListCreateResponse: true,
    });
    const apply = () => runTasksProvision(fixture, "--apply", "--json");
    const lost = await apply();
    assert.equal(lost.exitCode, 2);

    const intent = join(
      fixture.stateRoot,
      "task-list-provision",
      `title-${sha256("MH2100")}.json`,
    );
    await writeFile(`${intent}.id`, "created-1", { mode: 0o600 });
    const interrupted = await runTasksProvision(
      { ...fixture, interruptCleanupAt: intent },
      "--apply",
      "--json",
    );
    assert.equal(interrupted.exitCode, 2);
    assert.equal(
      JSON.parse(interrupted.stdout).error.code,
      "operational-failure",
    );
    await assert.rejects(readFile(`${intent}.id`), { code: "ENOENT" });

    const bound = await readRegisterText(fixture);
    assert.equal(JSON.parse(bound).list_id, "created-1");
    const wrong = '{"list_id":"incumbent","tasks":[]}\n';
    await writeFile(fixture.registerPath, wrong);
    const rejected = await apply();
    assert.equal(rejected.exitCode, 2);
    assert.equal(await readRegisterText(fixture), wrong);
    await writeFile(fixture.registerPath, bound);

    const replay = await apply();
    assert.equal(replay.exitCode, 0, JSON.stringify(replay));
    assert.match(JSON.parse(rejected.stdout).error.message, /different ID/u);
    assert.equal(JSON.parse(replay.stdout).list.action, "bound");
    assert.equal(JSON.parse(replay.stdout).list.listId, "created-1");
    assert.equal(await readRegisterText(fixture), bound);
    await assert.rejects(readFile(intent), { code: "ENOENT" });
    assert.equal(
      (await readProvider(fixture)).requests.filter(
        ({ method }) => method === "POST",
      ).length,
      1,
    );
  });

  it("previews an adoptable list without writing a register", async () => {
    const fixture = await setupFixture();
    const provider = await readProvider(fixture);
    provider.lists = [{ id: "module-list", title: "MH2100" }];
    await writeProvider(fixture, provider);

    const result = await runTasksProvision(fixture, "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "preview");
    assert.equal(report.list.action, "would-adopt");
    assert.equal(report.list.listId, "module-list");
    assert.equal(report.register, "not-written");
    assert.equal(await readRegisterOrUndefined(fixture), undefined);
  });

  it("adopts an exactly titled list rather than creating a second one", async () => {
    const fixture = await setupFixture();
    const provider = await readProvider(fixture);
    provider.lists = [
      { id: "other-list", title: "Groceries" },
      { id: "module-list", title: "MH2100" },
    ];
    await writeProvider(fixture, provider);

    const result = await runTasksProvision(fixture, "--apply", "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.list.action, "adopted");
    assert.equal(report.list.listId, "module-list");
    assert.deepEqual(JSON.parse(await readRegisterText(fixture)), {
      list_id: "module-list",
      tasks: [],
    });
    assert.ok(
      (await readProvider(fixture)).requests.every(
        ({ method }) => method === "GET",
      ),
    );
  });

  it("binds an already-provisioned register without rewriting its rows", async () => {
    const fixture = await setupFixture();
    const provider = await readProvider(fixture);
    provider.lists = [{ id: "module-list", title: "MH2100" }];
    await writeProvider(fixture, provider);
    const existing = JSON.stringify({
      list_id: "module-list",
      tasks: [
        {
          title: "Read the notes",
          do_date: "2026-08-21",
          status: "open",
          provenance: { assessment: "Midterm" },
        },
      ],
    });
    await writeFile(fixture.registerPath, existing);

    const result = await runTasksProvision(fixture, "--apply", "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "provisioned");
    assert.equal(report.list.action, "bound");
    assert.equal(report.list.listId, "module-list");
    assert.equal(report.register, "not-written");
    assert.equal(await readRegisterText(fixture), existing);
  });

  it("fills the seeded register rather than reading it as already bound", async () => {
    const fixture = await setupFixture();
    const provider = await readProvider(fixture);
    provider.lists = [{ id: "module-list", title: "MH2100" }];
    await writeProvider(fixture, provider);
    const seeded = seededTaskRegister;
    await writeFile(fixture.registerPath, seeded);

    const preview = await runTasksProvision(fixture, "--json");

    assert.equal(preview.exitCode, 0, JSON.stringify(preview));
    assert.equal(JSON.parse(preview.stdout).list.action, "would-adopt");
    assert.equal(await readRegisterText(fixture), seeded);

    const result = await runTasksProvision(fixture, "--apply", "--json");

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.list.action, "adopted");
    assert.equal(report.list.listId, "module-list");
    assert.equal(report.register, "written");
    assert.deepEqual(JSON.parse(await readRegisterText(fixture)), {
      list_id: "module-list",
      tasks: [],
    });
  });

  it("refuses a duplicated title and a register whose list Google no longer has", async () => {
    const fixture = await setupFixture();
    const provider = await readProvider(fixture);
    provider.lists = [
      { id: "first", title: "MH2100" },
      { id: "second", title: "MH2100" },
    ];
    await writeProvider(fixture, provider);

    const duplicated = await runTasksProvision(fixture, "--apply", "--json");

    assert.equal(duplicated.exitCode, 2, JSON.stringify(duplicated));
    const duplicatedReport = JSON.parse(duplicated.stdout);
    assert.equal(duplicatedReport.outcome, "operational-failure");
    assert.equal(duplicatedReport.error.code, "ambiguous-target");
    assert.equal(await readRegisterOrUndefined(fixture), undefined);

    await writeFile(
      fixture.registerPath,
      '{"list_id":"retired-list","tasks":[]}\n',
    );
    const retired = await runTasksProvision(fixture, "--apply", "--json");

    assert.equal(retired.exitCode, 2, JSON.stringify(retired));
    assert.equal(JSON.parse(retired.stdout).error.code, "missing-target");
    assert.deepEqual(JSON.parse(await readRegisterText(fixture)), {
      list_id: "retired-list",
      tasks: [],
    });
  });
});

interface TasksFixture {
  stateRoot: string;
  interruptCleanupAt?: string;
  configPath: string;
  providerPath: string;
  readCredential: string;
  registerPath: string;
  writeCredential: string;
}

async function setupFixture(): Promise<TasksFixture> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-tasks-provision-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const moduleRoot = join(driveMount, "Semesters", "Y2S1", "MH2100");
  await Promise.all([
    mkdir(join(moduleRoot, "00 Module Admin"), { recursive: true }),
    mkdir(stateRoot),
  ]);
  await writeTaskModuleDefinition(moduleRoot, "MH2100");
  const configPath = join(root, "academic-os.config.json");
  const readCredential = join(root, "tasks-read.credentials.json");
  const writeCredential = join(root, "tasks-write.credentials.json");
  await writeFile(
    configPath,
    `${JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: {
          root: join("Semesters", "Y2S1"),
          status: "active",
          modules: ["MH2100"],
        },
      },
      tasks: {
        credentials: {
          scheduledRead: readCredential,
          interactiveWrite: writeCredential,
        },
      },
    })}\n`,
  );
  const providerPath = join(root, "provider.json");
  await writeFile(providerPath, `${JSON.stringify({ lists: [] })}\n`);
  return {
    stateRoot,
    configPath,
    providerPath,
    readCredential,
    registerPath: join(moduleRoot, taskRegisterPath),
    writeCredential,
  };
}

async function runTasksProvision(
  fixture: TasksFixture,
  ...arguments_: string[]
) {
  let nodeOptions = `--import=${fakeTasksPreload}`;
  if (fixture.interruptCleanupAt !== undefined) {
    const preload = new URL(
      "../support/provision-cleanup-preload.js",
      import.meta.url,
    ).href;
    nodeOptions += ` --import=${preload}`;
  }
  return await runCliWithEnvironment(
    {
      ACADEMIC_OS_FAKE_TASKS_STATE: fixture.providerPath,
      ACADEMIC_OS_FIXTURE_PROVISION_CLEANUP_PATH: fixture.interruptCleanupAt,
      NODE_OPTIONS: nodeOptions,
    },
    "tasks",
    "provision",
    "--config",
    fixture.configPath,
    "--semester",
    "Y2S1",
    "--module",
    "MH2100",
    ...arguments_,
  );
}

async function readRegisterText(fixture: TasksFixture): Promise<string> {
  return await readFile(fixture.registerPath, "utf8");
}

async function readRegisterOrUndefined(
  fixture: TasksFixture,
): Promise<string | undefined> {
  try {
    return await readRegisterText(fixture);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}

async function readProvider(fixture: TasksFixture): Promise<{
  lists: Array<{ id: string; title: string }>;
  requests: Array<{
    body?: unknown;
    credential: string;
    method: string;
    scopes: string[];
  }>;
}> {
  return JSON.parse(await readFile(fixture.providerPath, "utf8"));
}

async function writeProvider(
  fixture: TasksFixture,
  provider: unknown,
): Promise<void> {
  await writeFile(fixture.providerPath, `${JSON.stringify(provider)}\n`);
}
