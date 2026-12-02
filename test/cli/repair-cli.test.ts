import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  moduleHeadPath,
  recordSelectorPath,
} from "../../src/controls/authority-paths.js";
import { withModuleRecordOwner } from "../../src/mounted/module-record-owner.js";
import {
  createFileRepairJournalStore,
  createRepairPlan,
  repairApprovalDigest,
} from "../../src/repair/index.js";
import { repairPlanDraft } from "../repair/fixtures.js";
import {
  nestedRepairPlanDraft,
  repairChildKinds,
  repairFileParentFixture,
} from "../repair/parent-fixtures.js";
import { runCliWithEnvironment } from "../support/run-cli.js";

test("compiled repair CLI previews equivalent versioned JSON and human reports", async () => {
  const { configPath, planPath, stateRoot, environment } =
    await repairCliFixture();
  await writeFile(
    planPath,
    JSON.stringify(createRepairPlan(repairPlanDraft())),
  );

  const json = await runCliWithEnvironment(
    environment,
    "repair",
    "--config",
    configPath,
    "--plan",
    planPath,
    "--json",
  );
  const human = await runCliWithEnvironment(
    environment,
    "repair",
    "--config",
    configPath,
    "--plan",
    planPath,
  );

  assert.equal(json.exitCode, 0, `${json.stdout}\n${json.stderr}`);
  assert.equal(human.exitCode, 0, `${human.stdout}\n${human.stderr}`);
  const report = JSON.parse(json.stdout);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.outcome, "preview");
  for (const operationId of report.remainingOperations) {
    assert.match(human.stdout, new RegExp(operationId, "u"));
  }
  assert.match(human.stdout, /Outcome: preview/u);
  assert.deepEqual(await readdir(stateRoot), []);
});

for (const kind of ["ordinary", "two-dot", "alias", "outside"] as const) {
  test(`compiled repair snapshot containment checks ${kind} before provider reads`, async () => {
    const root = await mkdtemp(join(tmpdir(), "academic-repair-snapshot-"));
    const driveMount = join(root, "Drive");
    const stateRoot = join(root, "State");
    const moduleRoot = join(driveMount, "Modules", "Y9S9", "ZZ9999");
    await mkdir(join(moduleRoot, "001 Source Material"), { recursive: true });
    await mkdir(stateRoot);
    await writeFile(
      join(moduleRoot, "001 Source Material", "ZZ9999 Source A.pdf"),
      "Drive-backed placeholder",
    );
    const inside = join(
      driveMount,
      kind === "ordinary" ? "Snapshot" : "..snapshot",
    );
    const outside = join(root, "Snapshot");
    await mkdir(inside);
    await mkdir(outside);
    const alias = join(root, "snapshot-alias");
    await symlink(inside, alias);
    const snapshotRoot =
      kind === "outside" ? outside : kind === "alias" ? alias : inside;
    const configPath = join(root, "config.json");
    const planPath = join(root, "plan.json");
    await writeFile(
      configPath,
      JSON.stringify({
        driveMount,
        stateRoot,
        activeSemester: "Y9S9",
        semesters: {
          Y9S9: { root: "Modules/Y9S9", status: "active", modules: ["ZZ9999"] },
        },
        driveApi: { moduleFolderIds: { Y9S9: { ZZ9999: "module-id" } } },
        repair: { driveRecoveryRootId: "recovery-root", snapshotRoot },
      }),
    );
    await writeFile(
      planPath,
      JSON.stringify(createRepairPlan(repairPlanDraft())),
    );
    const calls = join(root, "provider-calls.jsonl");
    await writeFile(calls, "");
    const preload = join(root, "count-provider.mjs");
    await writeFile(
      preload,
      `
      import { appendFile } from "node:fs/promises";
      await import(${JSON.stringify(new URL("../support/fake-repair-drive-preload.js", import.meta.url).href)});
      const { GoogleAuth } = await import(${JSON.stringify(import.meta.resolve("google-auth-library"))});
      const request = GoogleAuth.prototype.request;
      GoogleAuth.prototype.request = async function(options) {
        await appendFile(${JSON.stringify(calls)}, JSON.stringify(options) + "\\n");
        return request.call(this, options);
      };
    `,
    );
    const result = await runCliWithEnvironment(
      { NODE_OPTIONS: `--import=${preload}` },
      "repair",
      "--config",
      configPath,
      "--plan",
      planPath,
      "--json",
    );
    const report = JSON.parse(result.stdout);
    const requests = (await readFile(calls, "utf8")).trim();
    if (kind === "outside") {
      assert.equal(result.exitCode, 0, result.stderr);
      assert.equal(report.outcome, "preview");
      assert.notEqual(requests, "");
    } else {
      assert.equal(result.exitCode, 2, `${result.stdout}\n${result.stderr}`);
      assert.equal(report.error.code, "out-of-root");
      assert.equal(requests, "");
    }
    assert.deepEqual(await readdir(stateRoot), []);
    assert.deepEqual(await readdir(inside), []);
    assert.deepEqual(await readdir(outside), []);
  });
}

for (const childKind of repairChildKinds) {
  test(`compiled repair preview refuses ${childKind} beneath a planned file before provider or journal access`, async () => {
    const fixture = await repairCliFixture();
    const { plan } = repairFileParentFixture(childKind);
    await writeFile(fixture.planPath, JSON.stringify(plan));
    const result = await runCliWithEnvironment(
      fixture.environment,
      "repair",
      "--config",
      fixture.configPath,
      "--plan",
      fixture.planPath,
      "--json",
    );
    assert.equal(result.exitCode, 2, `${result.stdout}\n${result.stderr}`);
    const report = JSON.parse(result.stdout);
    assert.equal(report.error.code, "invalid-config");
    assert.match(
      report.error.message,
      /planned parent must be an earlier create-folder operation/u,
    );
    assert.equal(await readFile(fixture.requestTrace, "utf8"), "");
    assert.deepEqual(await readdir(fixture.stateRoot), []);
    assert.deepEqual(await readdir(fixture.snapshotRoot), []);
    assert.equal(
      await readFile(fixture.sourcePath, "utf8"),
      "Drive-backed placeholder",
    );
  });
}

test("compiled repair preview accepts nested folders and files without writing state", async () => {
  const fixture = await repairCliFixture();
  await writeFile(
    fixture.planPath,
    JSON.stringify(createRepairPlan(nestedRepairPlanDraft())),
  );
  const result = await runCliWithEnvironment(
    fixture.environment,
    "repair",
    "--config",
    fixture.configPath,
    "--plan",
    fixture.planPath,
    "--json",
  );
  assert.equal(result.exitCode, 0, `${result.stdout}\n${result.stderr}`);
  const report = JSON.parse(result.stdout);
  assert.equal(report.outcome, "preview");
  assert.ok(report.remainingOperations.includes("create-nested-folder"));
  assert.ok(report.remainingOperations.includes("create-nested-file"));
  assert.notEqual(await readFile(fixture.requestTrace, "utf8"), "");
  assert.deepEqual(await readdir(fixture.stateRoot), []);
  assert.deepEqual(await readdir(fixture.snapshotRoot), []);
  assert.equal(
    await readFile(fixture.sourcePath, "utf8"),
    "Drive-backed placeholder",
  );
});

test("compiled repair rejects a saved plan with inconsistent curation evidence", async () => {
  const fixture = await repairCliFixture();
  const plan = createRepairPlan(repairPlanDraft());
  const [event] = plan.curationEvents;
  assert.ok(event);
  event.evidence = "Different synthetic evidence text.";
  await writeFile(fixture.planPath, JSON.stringify(plan));
  const result = await runCliWithEnvironment(
    fixture.environment,
    "repair",
    "--config",
    fixture.configPath,
    "--plan",
    fixture.planPath,
    "--json",
  );

  assert.equal(result.exitCode, 2, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).error, {
    code: "invalid-config",
    message: "Repair plan digest does not match its contents.",
  });
  assert.equal(await readFile(fixture.requestTrace, "utf8"), "");
  assert.deepEqual(await readdir(fixture.stateRoot), []);
  assert.deepEqual(await readdir(fixture.snapshotRoot), []);
});

test("compiled repair apply rejects a Module target that is not a directory before provider or journal access", async () => {
  const fixture = await repairCliFixture();
  const detached = `${fixture.moduleRoot}.detached`;
  await rename(fixture.moduleRoot, detached);
  await writeFile(fixture.moduleRoot, "Synthetic invalid Module target.");
  await writeFile(
    fixture.planPath,
    JSON.stringify(createRepairPlan(repairPlanDraft())),
  );
  const result = await runCliWithEnvironment(
    fixture.environment,
    "repair",
    "--config",
    fixture.configPath,
    "--plan",
    fixture.planPath,
    "--apply",
    "--json",
  );
  assert.equal(result.exitCode, 2, result.stderr);
  assert.equal(JSON.parse(result.stdout).error.code, "invalid-target");
  assert.equal(await readFile(fixture.requestTrace, "utf8"), "");
  assert.deepEqual(await readdir(fixture.stateRoot), []);
  assert.deepEqual(await readdir(fixture.snapshotRoot), []);
  assert.equal(
    await readFile(
      join(detached, "001 Source Material", "ZZ9999 Source A.pdf"),
      "utf8",
    ),
    "Drive-backed placeholder",
  );
});

test("compiled repair resume respects the shared Module record owner", async () => {
  const fixture = await repairCliFixture();
  await writeFile(
    fixture.planPath,
    JSON.stringify(createRepairPlan(repairPlanDraft())),
  );
  const result = await withModuleRecordOwner(
    {
      moduleRoot: await realpath(fixture.moduleRoot),
      stateRoot: await realpath(fixture.stateRoot),
    },
    () =>
      runCliWithEnvironment(
        fixture.environment,
        "repair",
        "--config",
        fixture.configPath,
        "--plan",
        fixture.planPath,
        "--apply",
        "--resume",
        "--json",
      ),
  );
  assert.equal(result.exitCode, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.outcome, "blocked");
  assert.match(
    report.evidence.join(" "),
    /Another invocation owns this journal/u,
  );
  assert.equal(await readFile(fixture.requestTrace, "utf8"), "");
  assert.deepEqual(await readdir(fixture.stateRoot), ["journal-ownership"]);
  assert.deepEqual(await readdir(fixture.snapshotRoot), []);
});

for (const authorityPath of [recordSelectorPath, moduleHeadPath]) {
  test(`compiled repair refuses a mounted-only directory at ${authorityPath}`, async () => {
    const fixture = await repairCliFixture();
    const path = join(fixture.moduleRoot, authorityPath);
    await mkdir(path, { recursive: true });
    await writeFile(
      fixture.planPath,
      JSON.stringify(createRepairPlan(repairPlanDraft())),
    );
    const result = await runCliWithEnvironment(
      fixture.environment,
      "repair",
      "--config",
      fixture.configPath,
      "--plan",
      fixture.planPath,
      "--json",
    );
    assert.equal(result.exitCode, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "blocked");
    assert.match(
      report.evidence.join(" "),
      /Mounted-only Module control authority path is occupied/u,
    );
    assert.ok(report.evidence.join(" ").includes(authorityPath));
    assert.deepEqual(await readdir(fixture.stateRoot), []);
    assert.deepEqual(await readdir(fixture.snapshotRoot), []);
    assert.deepEqual(await readdir(path), []);
  });
}

const recoverySnapshotTemp =
  process.env.ACADEMIC_OS_REPAIR_FIXTURE_SNAPSHOT_TMPDIR;

for (const authorityPath of [recordSelectorPath, moduleHeadPath]) {
  test(`compiled repair checks ${authorityPath} after a recovery lookup and before create`, {
    skip:
      recoverySnapshotTemp === undefined
        ? "Set ACADEMIC_OS_REPAIR_FIXTURE_SNAPSHOT_TMPDIR to private temporary storage on a separate volume."
        : false,
  }, async (t) => {
    assert.ok(recoverySnapshotTemp);
    const fixture = await repairCliFixture(recoverySnapshotTemp);
    t.after(() => rm(fixture.root, { recursive: true }));
    t.after(() => rm(fixture.snapshotRoot, { recursive: true }));
    assert.notEqual(
      (await stat(fixture.moduleRoot)).dev,
      (await stat(fixture.snapshotRoot)).dev,
    );
    const plan = createRepairPlan(repairPlanDraft());
    await writeFile(fixture.planPath, JSON.stringify(plan));
    const trace = join(fixture.root, "recovery-requests.jsonl");
    const result = await runCliWithEnvironment(
      {
        ...fixture.environment,
        AOS_REPAIR_AUTHORITY_AFTER_LOOKUP: authorityPath.split("/")[1],
        AOS_REPAIR_RECOVERY_TRACE: trace,
      },
      "repair",
      "--config",
      fixture.configPath,
      "--plan",
      fixture.planPath,
      "--apply",
      "--json",
    );
    assert.equal(result.exitCode, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.outcome, "blocked");
    assert.match(
      report.evidence.join(" "),
      /Module control authority path is occupied/u,
    );
    assert.ok(report.evidence.join(" ").includes(authorityPath));
    const requests = (await readFile(trace, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const lookup = requests.findIndex(({ query }) =>
      query?.includes("create-recovery-change-set"),
    );
    assert.notEqual(lookup, -1);
    assert.ok(
      requests
        .slice(lookup + 1)
        .some(({ query }) =>
          query?.includes("'authority-admin-id' in parents"),
        ),
    );
    assert.equal(
      requests
        .slice(lookup + 1)
        .some(({ query }) =>
          query?.includes("'legacy-materials-id' in parents"),
        ),
      false,
    );
    assert.deepEqual(
      requests.filter(({ method }) => method !== "GET"),
      [],
    );
    const events = await createFileRepairJournalStore(
      fixture.stateRoot,
    ).inspect(plan.changeSetId);
    assert.deepEqual(
      events.map(({ type }) => type),
      ["started", "failure", "outcome"],
    );
    assert.equal(events[1]?.type === "failure" && events[1].phase, "recovery");
    assert.deepEqual(await readdir(fixture.snapshotRoot), []);
    assert.equal(
      await readFile(fixture.sourcePath, "utf8"),
      "Drive-backed placeholder",
    );
  });
}

test("compiled repair refuses a reused backup parent moved into live Module Admin before copy", {
  skip:
    recoverySnapshotTemp === undefined
      ? "Set ACADEMIC_OS_REPAIR_FIXTURE_SNAPSHOT_TMPDIR to private temporary storage on a separate volume."
      : false,
}, async (t) => {
  assert.ok(recoverySnapshotTemp);
  const fixture = await repairCliFixture(recoverySnapshotTemp);
  t.after(() => rm(fixture.root, { recursive: true }));
  t.after(() => rm(fixture.snapshotRoot, { recursive: true }));
  assert.notEqual(
    (await stat(fixture.moduleRoot)).dev,
    (await stat(fixture.snapshotRoot)).dev,
  );
  const draft = repairPlanDraft();
  const original = draft.inventory.items.find(({ id }) => id === "source-id");
  assert.ok(original);
  original.name = "01 Module Records.json";
  const sourcePath = join(
    fixture.moduleRoot,
    "001 Source Material",
    original.name,
  );
  await rename(fixture.sourcePath, sourcePath);
  draft.approval.approvedPlanDigest = repairApprovalDigest(draft);
  const plan = createRepairPlan(draft);
  await writeFile(fixture.planPath, JSON.stringify(plan));
  const trace = join(fixture.root, "recovery-requests.jsonl");
  const result = await runCliWithEnvironment(
    {
      ...fixture.environment,
      AOS_REPAIR_MOVE_BACKUP_PARENT: "1",
      AOS_REPAIR_RECOVERY_TRACE: trace,
    },
    "repair",
    "--config",
    fixture.configPath,
    "--plan",
    fixture.planPath,
    "--apply",
    "--json",
  );
  assert.equal(result.exitCode, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.outcome, "blocked");
  assert.match(
    report.evidence.join(" "),
    /recovery destination is not at its recorded location outside the Module/u,
  );
  const requests = (await readFile(trace, "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const lookup = requests.findIndex(({ query }) =>
    query?.includes("value='recovery:source-id'"),
  );
  assert.notEqual(lookup, -1);
  const afterLookup = requests.slice(lookup + 1);
  assert.ok(
    afterLookup.some(({ query }) =>
      query?.includes("'backup-materials' in parents"),
    ),
  );
  assert.ok(afterLookup.some(({ url }) => url?.endsWith("/backup-materials")));
  assert.deepEqual(
    requests.filter(({ method }) => method !== "GET"),
    [],
  );
  const events = await createFileRepairJournalStore(fixture.stateRoot).inspect(
    plan.changeSetId,
  );
  assert.deepEqual(
    events.map(({ type }) => type),
    ["started", "failure", "outcome"],
  );
  assert.deepEqual(await readdir(fixture.snapshotRoot), []);
  assert.equal(await readFile(sourcePath, "utf8"), "Drive-backed placeholder");
});

async function repairCliFixture(snapshotTempRoot?: string) {
  const root = await mkdtemp(join(tmpdir(), "academic-os-repair-cli-"));
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const snapshotRoot =
    snapshotTempRoot === undefined
      ? join(root, "Snapshot")
      : await mkdtemp(join(snapshotTempRoot, "academic-os-repair-snapshot-"));
  const moduleRoot = join(driveMount, "Modules", "Y9S9", "ZZ9999");
  await mkdir(join(moduleRoot, "001 Source Material"), { recursive: true });
  await Promise.all([
    mkdir(stateRoot),
    mkdir(snapshotRoot, { recursive: true }),
  ]);
  const sourcePath = join(
    moduleRoot,
    "001 Source Material",
    "ZZ9999 Source A.pdf",
  );
  await writeFile(sourcePath, "Drive-backed placeholder");
  const configPath = join(root, "academic-os.config.json");
  await writeFile(
    configPath,
    JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y9S9",
      semesters: {
        Y9S9: { root: "Modules/Y9S9", status: "active", modules: ["ZZ9999"] },
      },
      driveApi: { moduleFolderIds: { Y9S9: { ZZ9999: "module-id" } } },
      repair: { driveRecoveryRootId: "recovery-root", snapshotRoot },
    }),
  );
  const planPath = join(root, "approved.repair-plan.json");
  const requestTrace = join(root, "requests.log");
  await writeFile(requestTrace, "");
  const preload = new URL(
    "../support/fake-repair-drive-preload.js",
    import.meta.url,
  ).href;
  return {
    root,
    configPath,
    planPath,
    stateRoot,
    snapshotRoot,
    moduleRoot,
    sourcePath,
    requestTrace,
    environment: {
      NODE_OPTIONS: `--import=${preload}`,
      AOS_REPAIR_REQUEST_TRACE: requestTrace,
    },
  };
}
