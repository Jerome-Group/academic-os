import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import {
  type Capability,
  capabilityIndex,
  cliCapabilities,
} from "../../src/capabilities/catalog.js";
import {
  observeProcess,
  privateProcessDiagnostics,
} from "../../src/capabilities/checks.js";
import { createMcpDispatcher } from "../../src/operations/index.js";
import {
  createConfiguredOperationsTools,
  OPERATIONS_SERVER_INFO,
} from "../../src/operations/run-operations-server.js";
import { morningFixture } from "../fixtures/morning.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

it("observes usable latexmk without executing host startup files", {
  skip: spawnSync("latexmk", ["-norc", "--version"]).status !== 0,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "academic-latexmk-health-"));
  try {
    await writeFile(
      join(root, ".latexmkrc"),
      'open(my $out, ">", "$ENV{HOME}/startup-executed") or die $!; close($out); die "health-startup-sentinel\\n";\n',
    );
    const observed = await runCliWithEnvironment(
      { HOME: root },
      "capabilities",
      "health",
      "--json",
    );
    assert.equal(observed.exitCode, 0, observed.stdout);
    const health: { tools: { action: string; outcome: string }[] } = JSON.parse(
      observed.stdout,
    );
    assert.equal(
      health.tools.find(({ action }) => action === "latexmk")?.outcome,
      "passed",
    );
    assert.equal(existsSync(join(root, "startup-executed")), false);
    assert.ok(!observed.stdout.includes("health-startup-sentinel"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

let discoveredIndex: ReturnType<typeof readFullIndex> | undefined;

async function readFullIndex() {
  const result = await runCli("capabilities", "index", "--json");
  assert.equal(result.exitCode, 0, result.stdout);
  return JSON.parse(result.stdout) as {
    actions: (Capability & { usage: string[] })[];
    profiles: Record<string, string[]>;
    workflows: string[];
  };
}

function fullIndex() {
  discoveredIndex ??= readFullIndex();
  return discoveredIndex;
}

it("discovers commands, prerequisites, effects and feature verification without config", async () => {
  const index = await fullIndex();
  assert.equal(
    new Set(index.actions.map((action) => action.id)).size,
    index.actions.length,
  );
  for (const action of index.actions) {
    assert.equal(action.status, "supported");
    assert.equal(action.health, "not-observed");
    assert.ok(action.prerequisites.length);
    await access(action.implementation);
    for (const test of action.tests) await access(test);
  }
  const source = await readFile("src/cli.ts", "utf8");
  for (const imported of source.matchAll(
    /(?:from |import\()\s*"\.\/commands\/([a-z-]+)-command\.js"/g,
  )) {
    assert.ok(
      cliCapabilities.some(
        (action) =>
          action.implementation === `src/commands/${imported[1]}-command.ts`,
      ),
      `Unmapped command ${imported[1]}`,
    );
  }
  assert.deepEqual(
    JSON.parse((await runCli("--help")).stdout).actions,
    index.actions,
  );
});

it("discovers all repository wrapper commands through help and exact lookup", () => {
  const invoke = (...arguments_: string[]) => {
    const result = spawnSync("bin/academic-os", arguments_, {
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const help: { actions: Capability[] } = JSON.parse(invoke("--help"));
  const schema: { expected_checks: string[] } = JSON.parse(invoke("schema"));
  assert.ok(schema.expected_checks.includes("fast"));
  for (const id of ["schema", "repo-verify", "repo-models", "repo-history"]) {
    const entry = help.actions.find((action) => action.id === id);
    assert.ok(entry, id);
    assert.match(
      entry.invocation,
      new RegExp(`^bin/academic-os ${id}( |$)`, "u"),
    );
    if (id === "repo-verify") {
      assert.ok(entry.options?.["--land"]);
      assert.ok(entry.riskFlags.includes("external-write"));
      assert.ok(
        entry.writes.some((effect) => effect.includes("--land --apply")),
      );
    }
    const focused = JSON.parse(
      invoke("capabilities", "index", "--action", id, "--json"),
    );
    assert.deepEqual(focused.actions, [entry]);
  }
  assert.match(invoke("repo-verify", "--help"), /--base/u);
  assert.match(invoke("repo-history", "--help"), /--fleet/u);
});

it("reports complete capability usage with executable workflow names", async () => {
  const index = await fullIndex();
  const operations = ["index", "health", "check", "verify"];
  const actions = index.actions.filter((action) =>
    action.id.startsWith("capabilities "),
  );
  assert.deepEqual(
    actions.map(({ id }) => id).sort(),
    operations.map((operation) => `capabilities ${operation}`).sort(),
  );
  for (const { usage } of actions) {
    assert.equal(usage.length, 1);
    const words = usage.join(" ").split(/[\s|[\]]+/u);
    for (const word of [
      ...operations,
      ...Object.keys(index.profiles),
      ...index.workflows,
      "--action",
      "--config",
      "--profile",
      "--workflow",
      "--log",
      "--json",
    ])
      assert.ok(words.includes(word), word);
  }
});

it("reports the actual parser usage for every Imports action", async () => {
  const index = await fullIndex();
  for (const operation of ["status", "file", "preflight"]) {
    const id = `imports ${operation}`;
    const action = index.actions.find(({ id: candidate }) => candidate === id);
    assert.ok(action, id);
    const missing = await runCli("imports", operation, "--json");
    assert.equal(missing.exitCode, 2, missing.stdout);
    const error = JSON.parse(missing.stdout).error;
    assert.equal(error.code, "invalid-arguments");
    assert.deepEqual(action.usage, [error.message]);
    assert.match(
      error.message,
      /^Usage: academic-os imports (status|file|preflight) --config <path>/u,
    );
    for (const flag of ["--site", "--preview", "--decisions"])
      assert.equal(error.message.includes(flag), operation === "file", flag);
    const preview = await runCli("imports", operation, "--preview", "--json");
    assert.equal(preview.exitCode, 2, preview.stdout);
    const previewError = JSON.parse(preview.stdout).error;
    assert.equal(previewError.code, "invalid-arguments");
    assert.equal(
      previewError.message,
      operation === "file" ? error.message : "Unexpected argument: --preview.",
    );
  }
});

it("selects each exact catalog ID without changing its metadata", () => {
  const { actions } = capabilityIndex();
  for (const action of actions)
    assert.deepEqual(capabilityIndex(action.id).actions, [action], action.id);
});

it("excludes unknown IDs and every non-action prefix", () => {
  const ids = new Set(capabilityIndex().actions.map(({ id }) => id));
  const unknown = new Set(["not-an-action"]);
  for (const id of ids) {
    for (let end = 0; end < id.length; end++) {
      const prefix = id.slice(0, end);
      if (!ids.has(prefix)) unknown.add(prefix);
    }
  }
  for (const id of unknown)
    assert.deepEqual(capabilityIndex(id).actions, [], id);
});

it("returns the same action entry through focused and full discovery", async () => {
  const index = await fullIndex();
  for (const actionId of [
    "module inspect",
    "module_read_records",
    "cheatsheet locate",
  ]) {
    const focused = await runCli(
      "capabilities",
      "index",
      "--action",
      actionId,
      "--json",
    );
    assert.equal(focused.exitCode, 0, focused.stdout);
    assert.deepEqual(JSON.parse(focused.stdout), {
      ...index,
      actions: index.actions.filter(({ id }) => id === actionId),
    });
  }
  for (const args of [
    ["index", "--action", "controls"],
    ["index", "--action", ""],
    ["index", "--action", "not-an-action"],
    ["health", "--action", "module inspect"],
  ]) {
    const refused = await runCli("capabilities", ...args, "--json");
    assert.equal(refused.exitCode, 2);
    assert.equal(JSON.parse(refused.stdout).error.code, "invalid-arguments");
  }
});

it("reports scheduler usage with the actual installer paths", async () => {
  const index = await fullIndex();
  const actions = index.actions.filter((action) =>
    action.id.startsWith("schedule "),
  );
  assert.deepEqual(actions.map(({ id }) => id).sort(), [
    "schedule morning-routine",
    "schedule operations-server",
    "schedule state-refresh",
  ]);
  for (const action of actions) {
    const installer = join(process.cwd(), action.implementation);
    const help = spawnSync(process.execPath, [installer, "--help"], {
      encoding: "utf8",
    });
    assert.equal(help.status, 0, help.stderr);
    const advertised = action.usage.join("\n");
    assert.ok(advertised.includes(installer), action.id);
    for (const flag of ["--config", "--dry-run", "--remove"]) {
      assert.ok(advertised.includes(flag), `${action.id}: ${flag}`);
      assert.ok(help.stdout.includes(flag), `${installer}: ${flag}`);
    }
  }
});

it("reports readiness of the selected Java executable for repo-models", async () => {
  const root = await mkdtemp(join(tmpdir(), "academic-formal-health-"));
  try {
    const java = join(root, "selected-java");
    await writeFile(
      java,
      "#!/bin/sh\nprintf 'version \"21.0.1\" private-java-marker\\n' >&2\n",
    );
    await chmod(java, 0o700);
    const observed = await runCliWithEnvironment(
      { JAVA: java },
      "capabilities",
      "health",
      "--json",
    );
    assert.equal(observed.exitCode, 0, observed.stdout);
    const health: { tools: { action: string; outcome: string }[] } = JSON.parse(
      observed.stdout,
    );
    assert.equal(
      health.tools.find(({ action }) => action === "java")?.outcome,
      "passed",
    );
    assert.ok(!observed.stdout.includes("private-java-marker"));
    assert.ok(!observed.stdout.includes(java));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("describes the registered Operations routes and their result envelopes", async (t) => {
  const index = await fullIndex();
  const actions = index.actions.filter((action) => action.surface === "mcp");
  const fixture = await morningFixture(t);
  await writeFile(
    fixture.configPath,
    JSON.stringify({
      ...fixture.config,
      tasks: {
        credentials: {
          scheduledRead: join(fixture.root, "unused-read.json"),
          interactiveWrite: join(fixture.root, "unused-write.json"),
        },
      },
    }),
  );
  const dispatch = createMcpDispatcher({
    serverInfo: OPERATIONS_SERVER_INFO,
    tools: await createConfiguredOperationsTools(fixture.configPath),
  });
  const request = (method: string, params?: object) =>
    dispatch({ jsonrpc: "2.0", id: 1, method, params });
  const listed = await request("tools/list");
  assert.ok(listed?.result);
  const { tools } = listed.result as {
    tools: {
      name: string;
      inputSchema: {
        required: string[];
        properties: Record<string, object>;
        additionalProperties: boolean;
      };
    }[];
  };
  assert.deepEqual(
    tools.map(({ name }) => name).sort(),
    actions.map(({ id }) => id).sort(),
  );

  for (const action of actions) {
    const tool = tools.find(({ name }) => name === action.id);
    assert.ok(tool, action.id);
    const { required, properties, additionalProperties } = tool.inputSchema;
    assert.equal(additionalProperties, false, action.id);
    assert.ok(required.length > 0, action.id);
    const values = Object.fromEntries(
      required.map((field) => [field, "fixture-missing-target"]),
    );
    for (const field of required) {
      assert.ok(Object.hasOwn(properties, field), `${action.id}: ${field}`);
      const missing = { ...values };
      delete missing[field];
      const reply = await request("tools/call", {
        name: action.id,
        arguments: missing,
      });
      assert.equal(reply?.error?.code, -32602, `${action.id}: ${field}`);
      assert.ok(reply.error.message.includes(field), reply.error.message);
    }
    const refusal = await request("tools/call", {
      name: action.id,
      arguments: values,
    });
    const failure = verifyEnvelope(action, refusal?.result, true);
    assert.ok(
      typeof failure === "object" && failure !== null && "failure" in failure,
      action.id,
    );
  }

  const moduleAction = actions.find(({ id }) => id === "module_read_records");
  assert.ok(moduleAction);
  const observed = await request("tools/call", {
    name: moduleAction.id,
    arguments: { semester: "Y2S1", module: "MH2100" },
  });
  const actual = verifyEnvelope(moduleAction, observed?.result, false);
  const local = await runCli(
    "module",
    "inspect",
    "--root",
    fixture.moduleRoot,
    "--json",
  );
  assert.equal(local.exitCode, 0, local.stdout);
  assert.deepEqual(actual, JSON.parse(local.stdout));

  function verifyEnvelope(
    action: Capability,
    result: unknown,
    failed: boolean,
  ): unknown {
    assert.ok(result !== null && typeof result === "object", action.id);
    const fields = action.result.match(
      /\b(?:structuredContent|content|isError)\b/gu,
    );
    assert.ok(fields !== null, `${action.id} describes no MCP result fields`);
    for (const field of fields)
      assert.ok(
        Object.hasOwn(result, field),
        `${action.id} advertises absent result field ${field}`,
      );
    const envelope = result as {
      isError: boolean;
      content: { type: string; text: string }[];
    };
    assert.equal(envelope.isError, failed, action.id);
    assert.equal(envelope.content.length, 1, action.id);
    assert.equal(envelope.content[0]?.type, "text", action.id);
    return JSON.parse(envelope.content[0].text);
  }
});

it("surfaces local write effects on diagnostic and cloud-read operations", () => {
  for (const id of [
    "audit",
    "tasks refresh",
    "calendar refresh",
    "textbooks catch-up",
    "imports file",
    "routine morning",
  ])
    assert.ok(
      cliCapabilities.find((action) => action.id === id)?.writes.length,
      id,
    );
  for (const id of [
    "imports status",
    "imports preflight",
    "learning materials",
    "offering readiness",
  ])
    assert.deepEqual(
      cliCapabilities.find((action) => action.id === id)?.writes,
      [],
    );
  for (const id of ["calendar propose", "calendar promote"]) {
    const action = cliCapabilities.find((item) => item.id === id);
    assert.ok(action);
    assert.ok(action.reads.includes("configured Google service"));
    assert.ok(action.prerequisites.some((item) => item.includes("read")));
  }
  const actions = (capabilityIndex() as { actions: typeof cliCapabilities })
    .actions;
  for (const id of ["cheatsheet verify", "cheatsheet package-review"]) {
    assert.ok(
      actions
        .find((action) => action.id === id)
        ?.prerequisites.includes("latexmk and Poppler executables"),
    );
    assert.ok(
      actions
        .find((action) => action.id === id)
        ?.prerequisites.some((item) => item.includes("kpsewhich")),
    );
  }
  const locate = actions.find((action) => action.id === "cheatsheet locate");
  assert.ok(locate);
  assert.ok(locate.invocation.includes("cheatsheet-tool.mjs locate"));
  assert.ok(locate.prerequisites.some((item) => item.includes("pdftotext")));
  assert.deepEqual(locate.tests, ["test/cheatsheet/locate.test.ts"]);
  for (const id of ["tasks_read_register", "research_tasks_read_register"]) {
    const action = actions.find((item) => item.id === id);
    assert.ok(action?.reads.includes("Google Tasks provider"));
    assert.ok(
      action?.writes.some((effect) => effect.includes("mounted task register")),
    );
    assert.ok(action?.riskFlags.includes("mounted-write"));
  }
  const morning = actions.find((action) => action.id === "routine morning");
  assert.ok(morning);
  assert.ok(!morning.riskFlags.includes("external-write"));
});

it("reports missing local tools separately from launchd state", async () => {
  const root = await mkdtemp(join(tmpdir(), "academic-health-"));
  try {
    const config = join(root, "private-config.json");
    await writeFile(
      config,
      JSON.stringify({
        activeSemester: "SYNTHETIC",
        driveMount: join(root, "mount"),
        stateRoot: join(root, "state"),
        semesters: {
          SYNTHETIC: { root: "Modules", status: "active", modules: [] },
        },
      }),
    );
    const result = await runCliWithEnvironment(
      {
        PATH: root,
        ACADEMIC_OS_TOOL_PATH: root,
        JAVA: join(root, "missing-java"),
        DEVELOPER_DIR: join(root, "missing-developer-directory"),
      },
      "capabilities",
      "health",
      "--config",
      config,
      "--json",
    );
    assert.equal(result.exitCode, 0);
    const health = JSON.parse(result.stdout);
    assert.deepEqual(
      Object.fromEntries(
        health.tools.map(
          ({ action, outcome }: { action: string; outcome: string }) => [
            action,
            outcome,
          ],
        ),
      ),
      {
        node: "unavailable",
        npm: "unavailable",
        java: "unavailable",
        codex: "unavailable",
        gh: "unavailable",
        latexmk: "unavailable",
        kpsewhich: "unavailable",
        pdfinfo: "unavailable",
        pdffonts: "unavailable",
        pdftotext: "unavailable",
        pdftoppm: "unavailable",
        pdftohtml: "unavailable",
      },
    );
    assert.equal(health.tools.length, 12);
    assert.ok(
      health.unverified.includes("scheduled host PATH and launchd state"),
    );
    assert.ok(!result.stdout.includes(root));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses unknown commands and unsafe log destinations before useful work", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "academic-refused-log-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const prohibited = join(process.cwd(), `${basename(root)}.json`);
  assert.equal(existsSync(prohibited), false);
  for (const arguments_ of [
    ["not-a-command", "--json"],
    ["capabilities", "check", "--profile", "untrusted", "--json"],
    ...["constructor", "toString", "__proto__"].map((profile) => [
      "capabilities",
      "check",
      "--profile",
      profile,
      "--json",
    ]),
    ["capabilities", "check", "--log", prohibited, "--json"],
    ["capabilities", "index", "--profile", "full", "--json"],
  ]) {
    const result = await runCli(...arguments_);
    assert.equal(result.exitCode, 2);
    assert.equal(JSON.parse(result.stdout).error.code, "invalid-arguments");
  }
  assert.equal(existsSync(prohibited), false);
});

it("records bounded failure and timeout evidence without raw child output", async () => {
  const failed = await observeProcess({
    action: "synthetic failure",
    executable: process.execPath,
    arguments: [
      "-e",
      "console.error('synthetic-private-evidence');process.exit(7)",
    ],
  });
  assert.equal(failed.exitCode, 7);
  assert.equal(failed.outcome, "failed");
  assert.ok(failed.outputBytes > 0);
  assert.equal(failed.outputSha256.length, 64);
  assert.ok(!JSON.stringify(failed).includes("synthetic-private-evidence"));
  assert.ok(
    JSON.stringify(privateProcessDiagnostics(failed)).includes(
      "synthetic-private-evidence",
    ),
  );
  const interrupted = await observeProcess({
    action: "synthetic interruption",
    executable: process.execPath,
    arguments: ["-e", "setInterval(()=>{},1000)"],
    timeoutMs: 50,
  });
  assert.equal(interrupted.outcome, "timed-out");
});

it("writes exclusive private result logs and refuses symlink containment bypass", async () => {
  const root = await mkdtemp(join(tmpdir(), "academic-capability-"));
  try {
    const log = join(root, "index.json");
    assert.equal(
      (await runCli("capabilities", "index", "--log", log, "--json")).exitCode,
      0,
    );
    const original = await readFile(log);
    assert.equal(JSON.parse(original.toString()).outcome, "indexed");
    assert.equal((await stat(log)).mode & 0o777, 0o600);
    assert.equal(
      (await runCli("capabilities", "index", "--log", log, "--json")).exitCode,
      2,
    );
    assert.deepEqual(await readFile(log), original);
    await symlink(process.cwd(), join(root, "alias"));
    const denied = join(root, "alias", `${basename(root)}-leak.json`);
    assert.equal(existsSync(denied), false);
    assert.equal(
      (await runCli("capabilities", "index", "--log", denied, "--json"))
        .exitCode,
      2,
    );
    assert.equal(existsSync(denied), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses logs through aliases into a configured academic mount", async () => {
  const root = await mkdtemp(join(tmpdir(), "academic-log-mount-"));
  try {
    const mount = join(root, "mount");
    const alias = join(root, "alias");
    await mkdir(mount);
    await symlink(mount, alias);
    const config = join(root, "private-config.json");
    for (const driveMount of [mount, alias]) {
      await writeFile(
        config,
        JSON.stringify({
          activeSemester: "SYNTHETIC",
          driveMount,
          stateRoot: join(root, "state"),
          semesters: {
            SYNTHETIC: { root: "Modules", status: "active", modules: [] },
          },
        }),
      );
      for (const destination of [
        join(mount, "log.json"),
        join(alias, "nested", "log.json"),
      ]) {
        const result = await runCliWithEnvironment(
          { PATH: root },
          "capabilities",
          "health",
          "--config",
          config,
          "--log",
          destination,
          "--json",
        );
        assert.equal(result.exitCode, 2, JSON.stringify(result));
        assert.equal(JSON.parse(result.stdout).error.code, "invalid-arguments");
        await assert.rejects(access(destination));
      }
    }
    await assert.rejects(access(join(mount, "nested")));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
