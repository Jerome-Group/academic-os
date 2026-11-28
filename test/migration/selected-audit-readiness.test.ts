import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { readControlDocument } from "../../src/conformance/control-document.js";
import { moduleControlPaths } from "../../src/conformance/control-paths.js";
import { auditModuleControls } from "../../src/conformance/audit-module-controls.js";
import { planModuleConformance } from "../../src/conformance/plan-module-conformance.js";
import {
  encodeCanonicalJson,
  sha256,
} from "../../src/controls/canonical-json.js";
import { inspectMountedModule } from "../../src/mounted/inspect-mounted-module.js";
import { runOfferingReadiness } from "../../src/offering/readiness.js";
import { createCodexModuleSession } from "../../src/routine/codex-module-session.js";
import { validModuleControls } from "../fixtures/module-controls.js";
import { testModuleContract } from "../fixtures/module-contract.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

test("selected inspect, native audit/readiness and morning dispatch bind immutable records", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "selected-audit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const module = join(root, "Drive/Modules/Y2S1/MH2100");
  const admin = join(module, "00 Module Admin");
  const stateRoot = join(root, "state");
  await mkdir(admin, { recursive: true });
  await mkdir(stateRoot);
  await mkdir(join(module, "NTULearn"));
  const legacy = validModuleControls();
  for (const [name, text] of Object.entries(legacy)) {
    const path = moduleControlPaths[name as keyof typeof moduleControlPaths];
    await mkdir(dirname(join(module, path)), { recursive: true });
    await writeFile(join(module, path), text);
  }
  const selectedControls = { ...legacy };
  const record = async (kind: string, value: unknown) => {
    const bytes = Buffer.concat([
      encodeCanonicalJson({ kind, record: value, schemaVersion: 1 }),
      Buffer.from("\n"),
    ]);
    const digest = sha256(bytes);
    const path = join(
      module,
      ".academic-os/module-records",
      kind,
      `${digest}.json`,
    );
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return { digest, path, bytes };
  };
  const parse = (text: string | undefined) => {
    const value = readControlDocument(text ?? "");
    assert.ok("value" in value);
    return value.value;
  };
  const def = await record("definition", parse(legacy.definition));
  const map = await record("source-map", {
    units: ["10", "2"].map((unit) => ({
      unit,
      source: {
        topics: [`Selected ${unit}`],
        lectures: [`selected-${unit}.txt`],
        textbook: [],
        tutorials: [],
      },
    })),
  });
  const task = await record("task-register", parse(legacy.taskRegister));
  const textbook = await record(
    "textbook-register",
    parse(legacy.textbookRegister),
  );
  for (const unit of ["10", "2"])
    await writeFile(
      join(module, `selected-${unit}.txt`),
      "Synthetic selected evidence",
    );
  const selector = join(admin, "01 Module Records.json");
  const selectorBytes = (optional = true) =>
    Buffer.concat([
      encodeCanonicalJson({
        schemaVersion: 1,
        kind: "module-record-selector",
        identity: { code: "MH2100", academicYear: "2026-2027", semester: 1 },
        records: {
          definition: def.digest,
          "source-map": map.digest,
          "task-register": optional ? task.digest : null,
          "textbook-register": optional ? textbook.digest : null,
        },
      }),
      Buffer.from("\n"),
    ]);
  const config = {
    driveMount: join(root, "Drive"),
    stateRoot,
    semester: "Y2S1",
    module: "MH2100",
    semesterRoots: { Y2S1: "Modules/Y2S1" },
  };
  const academic = {
    driveMount: config.driveMount,
    stateRoot,
    activeSemester: "Y2S1",
    semesters: {
      Y2S1: {
        root: "Modules/Y2S1",
        status: "active" as const,
        modules: ["MH2100"],
      },
    },
  };
  const configPath = join(root, "config.json");
  await writeFile(configPath, JSON.stringify(academic));
  const inspect = () => runCli("module", "inspect", "--root", module, "--json");
  assert.equal(JSON.parse((await inspect()).stdout).kind, "legacy");
  await writeFile(selector, selectorBytes());
  for (const name of [
    "definition",
    "sourceMap",
    "taskRegister",
    "textbookRegister",
  ] as const)
    await writeFile(
      join(module, moduleControlPaths[name]),
      "deliberately stale: retained YAML\n",
    );
  const mounted = await inspectMountedModule(config, { controls: "any" });
  assert.equal(mounted.controlRead.kind, "selected");
  assert.equal(mounted.controls.curationRegister, legacy.curationRegister);
  assert.equal(mounted.controls.curationProcedure, legacy.curationProcedure);
  assert.ok(mounted.selectedControls);
  const portable = JSON.parse((await inspect()).stdout);
  const configured = JSON.parse(
    (
      await runCli(
        "module",
        "inspect",
        "--config",
        configPath,
        "--semester",
        "Y2S1",
        "--module",
        "MH2100",
        "--json",
      )
    ).stdout,
  );
  assert.deepEqual(portable, configured);
  assert.equal(portable.kind, "selected");
  assert.match(
    (await runCli("module", "inspect", "--root", module)).stdout,
    new RegExp(mounted.selectedControls.selectorSha256),
  );
  assert.deepEqual(portable.selectedControls.sourceMapUnitOrder, ["10", "2"]);
  assert.equal(portable.readiness.prompt, "morning-maintenance-only");
  assert.equal(portable.readiness.mutation, "not-implemented");
  assert.equal(
    portable.records.find(({ kind }: { kind: string }) => kind === "definition")
      .value.schema_version,
    2,
  );
  assert.equal(
    (await runCli("module", "validate", "--root", module, "--json")).exitCode,
    2,
  );
  const plan = planModuleConformance({
    contract: testModuleContract,
    target: { moduleCode: "MH2100", semester: "Y2S1", identity: module },
    controls: mounted.controls,
    inventory: mounted.inventory,
    selectedControls: mounted.selectedControls,
    observedAt: "2026-11-29T00:00:00Z",
  });
  assert.ok(
    plan.findings
      .filter(({ ruleId }) => ruleId === "MF-DEFINITION-001")
      .every(
        ({ status, path }) =>
          status === "pass" && path === relative(module, def.path),
      ),
  );
  assert.equal(
    plan.findings.some(({ path }) =>
      new Set<string>(
        Object.values(moduleControlPaths).filter((path) =>
          path.endsWith(".yaml"),
        ),
      ).has(path),
    ),
    false,
  );
  assert.equal(
    plan.proposedOperations.some(({ path }) => path.endsWith(".yaml")),
    false,
  );
  const readiness = await runOfferingReadiness({
    config: academic,
    observedAt: "2026-11-29T00:00:00Z",
    maxAgeHours: 36,
  });
  const ready = readiness.modules[0];
  assert.ok(ready);
  assert.deepEqual(ready.selectedControls, mounted.selectedControls);
  assert.equal(ready.checks.controls.kind, "observed");
  assert.equal(ready.checks.learningMaterials.kind, "observed");
  if (ready.checks.learningMaterials.kind === "observed")
    assert.deepEqual(
      ready.checks.learningMaterials.evidence.units.map(({ unit }) => unit),
      ["10", "2"],
    );
  let launched = false;
  const session = createCodexModuleSession({
    config: academic,
    codexPath: "unused",
    date: "2026-11-29",
    runner: async ({ arguments: argv }) => {
      launched = true;
      const assignment = argv.find((argument) =>
        argument.startsWith("developer_instructions="),
      );
      assert.ok(assignment);
      const prompt = JSON.parse(
        assignment.slice("developer_instructions=".length),
      );
      assert.match(prompt, /Selected Module records govern/u);
      assert.match(
        prompt,
        new RegExp(mounted.selectedControls?.selectorSha256 ?? "missing"),
      );
      assert.match(prompt, /smallest proposed change/u);
      assert.doesNotMatch(
        prompt,
        /enumerate all units in `00 Module Admin\/40 Source Map.yaml`/u,
      );
      assert.match(
        prompt,
        /Leave the Task register, live Tasks, and Calendar unchanged/u,
      );
      const resultPath = argv[argv.indexOf("--output-last-message") + 1];
      assert.ok(resultPath);
      await writeFile(
        resultPath,
        JSON.stringify({
          maintenance: [],
          curated: [],
          rederived: [],
          superseded: [],
          withdrawn: [],
          parked: [],
          docWrites: [],
          failures: [],
          noted: [],
        }),
      );
      return 0;
    },
  });
  const result = await session.run({ module: "MH2100", semester: "Y2S1" });
  assert.equal(launched, true);
  assert.ok(
    !result.failures.some(({ code }) => code === "session-result-unreadable"),
  );
  await readFile(join(result.artifacts, "validated-outcome.json"));
  assert.ok(result.artifacts);
  const workOrder = JSON.parse(
    await readFile(join(result.artifacts, "work-order.json"), "utf8"),
  );
  assert.deepEqual(workOrder.selectedControls, mounted.selectedControls);
  assert.deepEqual(
    workOrder.learningSources.units.map(({ unit }: { unit: string }) => unit),
    ["10", "2"],
  );
  assert.equal(workOrder.contractVersion, 8);
  await assert.rejects(inspectMountedModule(config), /read-only consumer/u);
  const audit = JSON.parse(
    (
      await runCli(
        "audit",
        "--config",
        configPath,
        "--semester",
        "Y2S1",
        "--module",
        "MH2100",
        "--json",
      )
    ).stdout,
  );
  assert.deepEqual(audit.selectedControls, mounted.selectedControls);
  assert.equal(audit.controlReadCoverage, "selected-record-controls");
  assert.match(
    (await runCli("offering", "readiness", "--config", configPath)).stdout,
    new RegExp(mounted.selectedControls.selectorSha256),
  );
  const cohort = JSON.parse(
    (await runCli("audit", "--config", configPath, "--json")).stdout,
  );
  assert.deepEqual(
    cohort.modules[0].selectedControls,
    mounted.selectedControls,
  );
  const hook = join(root, "change-authority.mjs");
  await writeFile(
    hook,
    `import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
const open = fs.open;
fs.open = async (path, ...options) => {
  if (path === ${JSON.stringify(join(module, moduleControlPaths.profile))})
    await fs.writeFile(${JSON.stringify(selector)}, ${JSON.stringify(selectorBytes(false).toString())});
  return open(path, ...options);
};
syncBuiltinESMExports();
`,
  );
  const changed = await runCliWithEnvironment(
    { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
    "module",
    "inspect",
    "--root",
    module,
    "--json",
  );
  assert.equal(changed.exitCode, 2, changed.stdout);
  assert.match(
    changed.stdout,
    /Module record authority changed during observation/u,
  );
  await writeFile(selector, selectorBytes());

  // Null optional records remain absent; compare native control outcomes to an
  // equivalent legacy archive with these roles absent, rather than stale YAML.
  await writeFile(selector, selectorBytes(false));
  await rm(join(module, moduleControlPaths.taskRegister));
  await rm(join(module, moduleControlPaths.textbookRegister));
  const absent = await inspectMountedModule(config, { controls: "any" });
  assert.equal(absent.controls.taskRegister, undefined);
  assert.equal(absent.controls.textbookRegister, undefined);
  const absentPlan = planModuleConformance({
    contract: testModuleContract,
    target: { moduleCode: "MH2100", semester: "Y2S1", identity: module },
    controls: absent.controls,
    inventory: absent.inventory,
    ...(absent.selectedControls === undefined
      ? {}
      : { selectedControls: absent.selectedControls }),
    observedAt: "2026-11-29T00:00:00Z",
  });
  assert.equal(
    absentPlan.proposedOperations.some(({ path }) => path.endsWith(".yaml")),
    false,
  );

  delete selectedControls.taskRegister;
  delete selectedControls.textbookRegister;
  const native = auditModuleControls(
    { moduleCode: "MH2100", semester: "Y2S1", controls: absent.controls },
    testModuleContract,
  );
  const legacyNative = auditModuleControls(
    {
      moduleCode: "MH2100",
      semester: "Y2S1",
      controls: {
        ...selectedControls,
        sourceMap: absent.controls.sourceMap ?? "",
      },
    },
    testModuleContract,
  );
  assert.deepEqual(
    native.findings.map(({ ruleId, status }) => [ruleId, status]),
    legacyNative.findings.map(({ ruleId, status }) => [ruleId, status]),
  );
  t.diagnostic(
    JSON.stringify({
      selectedControls: mounted.selectedControls,
      nativeChecks: plan.findings.length,
      morningWorkOrder: workOrder.selectedControls,
      writerLaunched: launched,
      nullOptionalNativeChecks: native.findings.length,
    }),
  );
  for (const defect of ["damaged", "competing", "missing"] as const) {
    if (defect === "damaged") await writeFile(def.path, "damaged\n");
    if (defect === "competing") {
      await writeFile(def.path, def.bytes);
      await writeFile(join(admin, "00 Module.json"), "{}\n");
    }
    if (defect === "missing") {
      await rm(join(admin, "00 Module.json"));
      await rm(def.path);
    }
    assert.equal((await inspect()).exitCode, 2, defect);
    await assert.rejects(inspectMountedModule(config, { controls: "any" }));
    const failed = await runOfferingReadiness({
      config: academic,
      observedAt: "2026-11-29T00:00:00Z",
      maxAgeHours: 36,
    });
    assert.equal(
      failed.modules[0]?.checks.controls.kind,
      "unavailable",
      defect,
    );
  }
  assert.equal(
    await readFile(join(module, moduleControlPaths.definition), "utf8"),
    "deliberately stale: retained YAML\n",
  );
});
