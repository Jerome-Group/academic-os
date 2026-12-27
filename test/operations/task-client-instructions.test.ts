import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { planResearchProjectConformance } from "../../src/conformance/index.js";
import { renderResearchProjectTemplate } from "../../src/conformance/research-project-control-paths.js";
import { validateAgents } from "../../src/conformance/validate-agents.js";
import { loadModuleContract } from "../../src/contract/load-module-contract.js";
import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";
import { interpolateModuleCode } from "../../src/contract/pinned-documents.js";
import {
  createMcpDispatcher,
  createTaskTools,
} from "../../src/operations/index.js";
import type { ToolInputSchema } from "../../src/operations/tool-arguments.js";
import type {
  TaskOperationWriter,
  TaskTargetIdentity,
} from "../../src/tasks/index.js";
import { directTaskFixture } from "../support/direct-task-fixture.js";
import {
  createFakeTaskList,
  createInMemoryTaskRegisterStore,
} from "../support/fake-task-list.js";

test("shipped routers name discoverable direct Task tools with their exact scope", async (t) => {
  const [module, research] = await Promise.all([
    loadModuleContract(),
    loadResearchProjectContract(),
  ]);
  const moduleRouter = validateAgents(
    interpolateModuleCode(module.pinnedDocuments.agents, "MH2100"),
    "MH2100",
  );
  assert.equal(moduleRouter.status, "pass", moduleRouter.evidence);
  const folder = "Fixture project";
  const researchAgents = renderResearchProjectTemplate(
    research.seedFiles["AGENTS.md"] ?? "",
    folder,
  );
  const researchRouter = planResearchProjectConformance({
    contract: research,
    target: {
      key: "fixture-project",
      root: "Modules/Research",
      folder,
      status: "active",
    },
    inventory: { projectKey: "fixture-project", entries: [] },
    controls: { agents: researchAgents },
  }).findings.find((finding) => finding.ruleId === "RP-AGENTS-001");
  assert.equal(
    researchRouter?.status,
    "pass",
    researchRouter?.evidence ?? "Missing Research router finding",
  );
  const fixture = taskClientFixture(t, false);
  const response = await fixture.dispatch({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
  });
  assert.ok(response);
  assert.equal(response.error, undefined);
  const { tools } = response.result as {
    tools: { name: string; inputSchema: ToolInputSchema }[];
  };
  const schemas = new Map(
    tools.map(({ name, inputSchema }) => [name, inputSchema]),
  );
  for (const [router, prefix, scope] of [
    [module.pinnedDocuments.agents, "tasks", ["semester", "module"]],
    [researchAgents, "research_tasks", ["research_project"]],
  ] as const) {
    const references = new Set(
      [...router.matchAll(/\b(?:tasks|research_tasks)_[a-z_]+\b/gu)].map(
        ([name]) => name,
      ),
    );
    for (const name of references)
      assert.ok(schemas.has(name), `Router names an unserved tool: ${name}`);
    for (const operation of ["read_register", "create", "change", "complete"]) {
      const name = `${prefix}_${operation}`;
      assert.ok(references.has(name), `Router does not name ${name}`);
      const schema = schemas.get(name);
      assert.ok(schema);
      for (const argument of scope)
        assert.ok(schema.required.includes(argument));
      assert.equal(schema.properties.plan_json, undefined);
      if (operation !== "read_register")
        assert.equal(schema.properties.timing_json?.type, "string");
    }
  }
});

for (const research of [false, true]) {
  test(`routine ${research ? "research" : "module"} MCP calls verify exact Task changes and reject caller-authored plans`, async (t) => {
    const fixture = taskClientFixture(t, research);
    const prefix = research ? "research_tasks" : "tasks";
    const read = await fixture.call(
      `${prefix}_read_register`,
      fixture.identityArguments,
    );
    assert.match(read.report.register.providerSnapshot, /^[a-f0-9]{64}$/u);
    const incompatible = await fixture.dispatch({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: `${prefix}_create`,
        arguments: {
          ...fixture.identityArguments,
          title: "Ignored",
          plan_json: "{}",
        },
      },
    });
    assert.equal(incompatible?.error?.code, -32602);
    const timedDate = await fixture.call(`${prefix}_create`, {
      ...fixture.identityArguments,
      title: "Read the next section",
      source_occurrence_id: "section-2/read-1",
      do_date: "2030-01-02T09:00:00+08:00",
    });
    assert.equal(timedDate.isError, true);
    assert.equal(timedDate.report.failure.code, "invalid-arguments");
    assert.equal(fixture.mutationCalls(), 0);
    const created = await fixture.call(`${prefix}_create`, {
      ...fixture.identityArguments,
      title: "Read the next section",
      source_occurrence_id: "section-2/read-1",
      do_date: "2030-01-02",
      notes: "Requested reading scope",
    });
    assert.equal(created.isError, false, JSON.stringify(created.report));
    assert.equal(created.report.outcome, "applied");
    assert.equal(created.report.register.freshness, "fresh");
    const taskId = created.report.taskId;
    assert.equal(typeof taskId, "string");
    const changed = await fixture.call(`${prefix}_change`, {
      ...fixture.identityArguments,
      task_id: taskId,
      title: "Read the revised section",
      do_date: "2030-01-03",
      notes: "Revised reading scope",
    });
    assert.equal(changed.isError, false, JSON.stringify(changed.report));
    const completed = await fixture.call(`${prefix}_complete`, {
      ...fixture.identityArguments,
      task_id: taskId,
    });
    assert.equal(completed.isError, false, JSON.stringify(completed.report));
    const live = fixture.list.tasks().find((task) => task.id === taskId);
    assert.ok(live);
    assert.equal(live.title, "Read the revised section");
    assert.equal(live.notes, "Revised reading scope");
    assert.match(live.due ?? "", /^2030-01-03T/);
    assert.equal(live.status, "completed");
    assert.equal(fixture.mutationCalls(), 3);
  });
}

function taskClientFixture(t: TestContext, research: boolean) {
  const identity: TaskTargetIdentity = research
    ? {
        kind: "research-project",
        key: "fixture-project",
        title: "Fixture project",
      }
    : { kind: "module", key: "FIXTURE/MOD1", title: "MOD1" };
  const identityArguments: Record<string, string> = research
    ? { research_project: "fixture-project" }
    : { semester: "FIXTURE", module: "MOD1" };
  const list = createFakeTaskList({
    listId: "fixture-list",
    tasks: [
      {
        id: "existing",
        title: "Fixture source",
        status: "needsAction",
        due: "2030-01-01T00:00:00.000Z",
      },
    ],
  });
  let mutationCalls = 0;
  const writer: TaskOperationWriter = {
    ...list.writer,
    createTask: async (input) => {
      mutationCalls++;
      return list.writer.createTask(input);
    },
    patchTask: async (input) => {
      mutationCalls++;
      return list.writer.patchTask(input);
    },
    deleteTask: async (input) => {
      mutationCalls++;
      return list.writer.deleteTask(input);
    },
  };
  const registerStore = createInMemoryTaskRegisterStore({
    listId: "fixture-list",
    tasks: [],
  });
  const target = { identity, registerStore };
  const tools = createTaskTools({
    target: () => ({ semester: "FIXTURE", module: "MOD1", registerStore }),
    researchProjectTarget: () => target,
    reader: list.reader,
    apply: directTaskFixture(t, { writer, reader: list.reader }, target),
  });
  const dispatch = createMcpDispatcher({
    tools,
    serverInfo: { name: "fixture", title: "Fixture", version: "2.0.0" },
  });
  return {
    dispatch,
    list,
    identityArguments,
    mutationCalls: () => mutationCalls,
    call: async (name: string, arguments_: Record<string, string>) => {
      const response = await dispatch({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: arguments_ },
      });
      assert.ok(response);
      assert.equal(response.error, undefined);
      const result = response.result as {
        isError: boolean;
        content: { text: string }[];
      };
      return {
        isError: result.isError,
        report: JSON.parse(result.content[0]?.text ?? ""),
      };
    },
  };
}
