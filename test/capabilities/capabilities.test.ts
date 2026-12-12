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
import { join } from "node:path";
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
import { createModuleActivityTools } from "../../src/module-activity/actions.js";
import { moduleVerificationCompileTool } from "../../src/module-verification/compile-tool.js";
import { moduleVerificationRunTool } from "../../src/module-verification/run-tool.js";
import { createMcpDispatcher } from "../../src/operations/index.js";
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

it("discovers commands, prerequisites, effects and feature verification without config", async () => {
  const result = await runCli("capabilities", "index", "--json");
  assert.equal(result.exitCode, 0, result.stdout);
  const index = JSON.parse(result.stdout) as {
    actions: typeof cliCapabilities;
  };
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
    /from "\.\/commands\/([a-z-]+)-command\.js"/g,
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
  for (const id of ["schema", "repo-verify", "repo-models"]) {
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
});

it("reports complete capability usage with executable workflow names", async () => {
  const result = await runCli("capabilities", "index", "--json");
  assert.equal(result.exitCode, 0, result.stdout);
  const index: { actions: { id: string; usage: string[] }[] } = JSON.parse(
    result.stdout,
  );
  const actions = index.actions.filter((action) =>
    action.id.startsWith("capabilities "),
  );
  assert.equal(actions.length, 4);
  for (const action of actions)
    assert.deepEqual(action.usage, [
      "Usage: academic-os capabilities index|health|check|verify [index: --action <exact-id>] [health: --config <private-config>] [--profile fast|tests|privacy|templates|coverage|formal|publication|module-activity|publication-formal|full] [--workflow module-activity|module-verification|discovery|imports|recovery|services|teaching|maintenance] [--log <private-new-file>] [--json]",
    ]);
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
  const full = await runCli("capabilities", "index", "--json");
  assert.equal(full.exitCode, 0, full.stdout);
  const index: { actions: { id: string }[] } = JSON.parse(full.stdout);
  for (const actionId of [
    "controls inspect-candidate",
    "module_activity_prepare",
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
    ["health", "--action", "controls inspect-candidate"],
  ]) {
    const refused = await runCli("capabilities", ...args, "--json");
    assert.equal(refused.exitCode, 2);
    assert.equal(JSON.parse(refused.stdout).error.code, "invalid-arguments");
  }
});

it("advertises usable activity and publication arguments and the retired Tasks refusal", async () => {
  const result = await runCli("capabilities", "index", "--json");
  assert.equal(result.exitCode, 0, result.stdout);
  const index: {
    actions: {
      id: string;
      surface: string;
      invocation: string;
      usage: string[];
      result: string;
    }[];
  } = JSON.parse(result.stdout);
  for (const action of index.actions.filter(({ surface }) => surface === "cli"))
    assert.ok(action.usage.length > 0, `${action.id} has no usage`);

  const action = (id: string) => {
    const entry = index.actions.find((value) => value.id === id);
    assert.ok(entry, `Missing ${id}`);
    return entry;
  };
  for (const operation of ["prepare", "submit", "close"]) {
    const entry = action(`module activity ${operation}`);
    assert.match(entry.usage[0] ?? "", /--input <packet\.json\|->/u);
    const response = await runCli("module", "activity", operation, "--json");
    assert.equal(response.exitCode, 2);
    assert.match(response.stdout, /Supply --input/u);
  }
  assert.match(
    action("controls create-generated-candidate").invocation,
    /--request <request-id> --identity <identity\.json>/u,
  );
  assert.match(
    action("controls publish-generation").invocation,
    /--request <request-id> --candidate <candidate-id> --bundle <bundle> \(--expect-absent \| --expected-head <sha256>\)/u,
  );
  assert.match(
    action("controls inspect-candidate").invocation,
    /--candidate <candidate-id>/u,
  );
  for (const operation of ["create", "change", "complete", "cancel"]) {
    const entry = action(`tasks ${operation}`);
    assert.doesNotMatch(entry.invocation, /--config/u);
    const refused = await runCli("tasks", operation, "--json");
    assert.equal(refused.exitCode, 2);
    const response = JSON.parse(refused.stdout);
    assert.equal(response.code, "exact-plan-required");
    assert.equal(entry.result, response.message);
  }
});

it("reports module usage matching each public argument refusal", async () => {
  const result = await runCli("capabilities", "index", "--json");
  assert.equal(result.exitCode, 0, result.stdout);
  const index: { actions: { id: string; usage: string[] }[] } = JSON.parse(
    result.stdout,
  );
  for (const operation of ["inspect", "validate"]) {
    const refused = await runCli("module", operation, "--json");
    assert.equal(refused.exitCode, 2, refused.stdout);
    const report: { error: { code: string; message: string } } = JSON.parse(
      refused.stdout,
    );
    assert.equal(report.error.code, "invalid-arguments");
    assert.deepEqual(
      index.actions.find(({ id }) => id === `module ${operation}`)?.usage,
      [report.error.message],
    );
    assert.ok(
      report.error.message.startsWith(
        `Usage: academic-os module ${operation} `,
      ),
    );
  }
  for (const operation of ["compile", "run"]) {
    const refused = await runCli("module", "verification", operation);
    assert.equal(refused.exitCode, 2, refused.stdout);
    const report = JSON.parse(refused.stdout);
    const available = index.actions.find(
      ({ id }) => id === `module verification ${operation}`,
    );
    assert.deepEqual(report.refusal.diagnostics, available?.usage);
  }
});

it("reports scheduler usage with the actual installer paths", async () => {
  const result = await runCli("capabilities", "index", "--json");
  assert.equal(result.exitCode, 0, result.stdout);
  const index: {
    actions: { id: string; implementation: string; usage: string[] }[];
  } = JSON.parse(result.stdout);
  const actions = index.actions.filter((action) =>
    action.id.startsWith("schedule "),
  );
  assert.equal(actions.length, 4);
  for (const action of actions) {
    const installer = join(process.cwd(), action.implementation);
    assert.deepEqual(action.usage, [
      `Usage: node ${installer} --config <absolute-path> [--dry-run]\n       node ${installer} --remove`,
    ]);
  }
});

it("discovers formal verification prerequisites and observes the selected Java executable", async () => {
  const discovered = await runCli("capabilities", "index", "--json");
  assert.equal(discovered.exitCode, 0, discovered.stdout);
  const index: { actions: typeof cliCapabilities } = JSON.parse(
    discovered.stdout,
  );
  const formal = index.actions.find(({ id }) => id === "quality formal");
  assert.ok(formal);
  assert.match(formal.invocation, /--profile formal --json/u);
  assert.ok(formal.prerequisites.some((item) => item.includes("Java 21")));
  assert.match(formal.result, /source-bound guarded seed/iu);
  assert.match(
    formal.result,
    /bounded models require expected counterexamples/iu,
  );
  assert.match(formal.result, /refusal and exact readback/iu);
  const publisher = index.actions.find(
    ({ id }) => id === "quality publication-formal",
  );
  assert.ok(publisher);
  assert.match(publisher.invocation, /--profile publication-formal --json/u);
  assert.ok(
    publisher.prerequisites.includes(
      "follow .agents/skills/control-publication/SKILL.md",
    ),
  );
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

it("describes MCP result fields returned by Operations", async () => {
  const discovered = await runCli("capabilities", "index", "--json");
  assert.equal(discovered.exitCode, 0, discovered.stdout);
  const index: { actions: typeof cliCapabilities } = JSON.parse(
    discovered.stdout,
  );
  const actions = index.actions.filter((action) => action.surface === "mcp");
  assert.ok(actions.length > 0);
  const verificationTools = [
    moduleVerificationCompileTool(),
    moduleVerificationRunTool(),
  ];
  const dispatch = createMcpDispatcher({
    serverInfo: { name: "fixture", title: "Fixture", version: "1" },
    tools: [
      ...createModuleActivityTools(),
      ...verificationTools,
      {
        name: "observe",
        title: "Observe",
        description: "Return a report.",
        fields: [],
        call: async () => ({ report: { outcome: "observed" }, failed: false }),
      },
    ],
  });
  const response = await dispatch({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "observe" },
  });
  assert.ok(response?.result !== null && typeof response?.result === "object");
  const schemaResponse = await dispatch({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "module_activity_submit", arguments: {} },
  });
  assert.ok(
    schemaResponse?.result && typeof schemaResponse.result === "object",
  );
  const verificationResults = new Map<string, object>();
  for (const { name } of verificationTools) {
    const refusal = await dispatch({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name, arguments: {} },
    });
    assert.ok(refusal?.result && typeof refusal.result === "object");
    assert.equal(Reflect.get(refusal.result, "isError"), true);
    assert.equal(
      Reflect.get(refusal.result, "structuredContent")?.kind,
      "refused",
    );
    verificationResults.set(name, refusal.result);
  }
  for (const action of actions) {
    const actual: object =
      verificationResults.get(action.id) ??
      (action.id.startsWith("module_activity_")
        ? schemaResponse.result
        : response.result);
    const fields = action.result.match(
      /\b(?:structuredContent|content|isError)\b/gu,
    );
    assert.ok(fields !== null, `${action.id} describes no MCP result fields`);
    for (const field of fields)
      assert.ok(
        Object.hasOwn(actual, field),
        `${action.id} advertises absent result field ${field}`,
      );
  }
});

it("surfaces local write effects on diagnostic and cloud-read operations", () => {
  for (const id of [
    "audit",
    "tasks refresh",
    "calendar refresh",
    "textbooks sweep",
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
  assert.ok(
    JSON.stringify(capabilityIndex()).includes(
      "does not prove scheduled maintenance recovery",
    ),
  );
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
  assert.ok(morning.writes.some((effect) => effect.includes("GitHub repair")));
  assert.ok(morning.riskFlags.includes("external-write"));
  assert.deepEqual(
    morning.riskFlags.filter(
      (flag) => flag === "requires-target-authorization",
    ),
    ["requires-target-authorization"],
  );
  assert.deepEqual(Object.keys(morning?.options ?? {}).sort(), [
    "--model",
    "--modules-only",
    "--reasoning-effort",
    "--retain-artifacts",
  ]);
  assert.ok(morning?.writes.some((effect) => effect.includes("removed")));
  assert.ok(morning?.riskFlags.includes("retention-purge"));
  assert.ok(morning?.tests.includes("test/routine/cohort-prelude.test.ts"));
});

it("declares both curation register writes and private apply journals", async () => {
  const result = await runCli("capabilities", "index", "--json");
  assert.equal(result.exitCode, 0, result.stdout);
  const index: { actions: typeof cliCapabilities } = JSON.parse(result.stdout);
  for (const id of ["curation migrate", "curation rederive"])
    assert.deepEqual(index.actions.find((action) => action.id === id)?.writes, [
      "private curation journal with --apply",
      "mounted register content with --apply",
    ]);
});

it("distinguishes configured executable readiness from PATH presence and maintenance recovery", async () => {
  const root = await mkdtemp(join(tmpdir(), "academic-health-"));
  try {
    const executable = join(root, "synthetic-codex");
    await writeFile(executable, "must never execute this synthetic file");
    await chmod(executable, 0o700);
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
        routine: { codexPath: executable, ghPath: join(root, "missing-gh") },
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
    assert.deepEqual(health.configuredExecutables.tools, [
      { tool: "codex", status: "ready" },
      { tool: "gh", status: "missing" },
    ]);
    assert.ok(
      health.tools.every(
        (tool: { action: string; outcome: string }) =>
          tool.outcome ===
          (tool.action === "native-inventory-compiler"
            ? "failed"
            : "unavailable"),
      ),
    );
    assert.ok(health.unverified.includes("maintenance recovery"));
    assert.ok(!result.stdout.includes(root));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses unknown commands and unsafe log destinations before useful work", async () => {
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
    [
      "capabilities",
      "check",
      "--log",
      join(process.cwd(), "should-not-exist.log"),
      "--json",
    ],
    ["capabilities", "index", "--profile", "full", "--json"],
  ]) {
    const result = await runCli(...arguments_);
    assert.equal(result.exitCode, 2);
    assert.equal(JSON.parse(result.stdout).error.code, "invalid-arguments");
  }
});

it("records bounded failure, timeout and retry evidence without raw child output", async () => {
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
  const retry = await observeProcess({
    action: "synthetic retry",
    executable: process.execPath,
    arguments: ["-e", "process.exit(0)"],
  });
  assert.equal(retry.outcome, "passed");
});

it("writes exclusive private result logs and refuses symlink containment bypass", async () => {
  const root = await mkdtemp(join(tmpdir(), "academic-capability-"));
  try {
    const log = join(root, "index.json");
    assert.equal(
      (await runCli("capabilities", "index", "--log", log, "--json")).exitCode,
      0,
    );
    assert.equal(JSON.parse(await readFile(log, "utf8")).outcome, "indexed");
    assert.equal((await stat(log)).mode & 0o777, 0o600);
    assert.equal(
      (await runCli("capabilities", "index", "--log", log, "--json")).exitCode,
      2,
    );
    await symlink(process.cwd(), join(root, "alias"));
    assert.equal(
      (
        await runCli(
          "capabilities",
          "index",
          "--log",
          join(root, "alias", "leak.json"),
          "--json",
        )
      ).exitCode,
      2,
    );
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
          routine: {
            codexPath: join(root, "missing-codex"),
            ghPath: join(root, "missing-gh"),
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

it("observes native inventory compiler readiness only for rebuilding", async () => {
  const result = await runCli("capabilities", "health", "--json");
  assert.equal(result.exitCode, 0, result.stdout);
  const health: {
    tools: { action: string; outcome: string }[];
    nativeInventory: { rebuild: string };
  } = JSON.parse(result.stdout);
  const compiler = health.tools.find(
    ({ action }) => action === "native-inventory-compiler",
  );
  if (process.platform !== "darwin") {
    assert.equal(compiler, undefined);
    assert.equal(health.nativeInventory.rebuild, "unsupported-platform");
    return;
  }
  assert.equal(compiler?.outcome, "passed");
  assert.equal(health.nativeInventory.rebuild, "compiler-observed");
  const unavailable = await runCliWithEnvironment(
    { DEVELOPER_DIR: join(process.cwd(), "missing-native-toolchain") },
    "capabilities",
    "health",
    "--json",
  );
  assert.equal(unavailable.exitCode, 0, unavailable.stdout);
  const missing: typeof health = JSON.parse(unavailable.stdout);
  assert.notEqual(
    missing.tools.find(({ action }) => action === "native-inventory-compiler")
      ?.outcome,
    "passed",
  );
  assert.equal(missing.nativeInventory.rebuild, "compiler-unavailable");
});
