import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { moduleHeadPath } from "../../src/controls/authority-paths.js";
import {
  createFileRepairJournalStore,
  createRepairPlan,
  executeRepairPlan,
  type RepairExecutionDrive,
  type RepairExecutionRecovery,
  type RepairJournalEvent,
  repairApprovalDigest,
  repairDecisionDigest,
} from "../../src/repair/index.js";
import { memoryRepairJournal } from "../support/memory-repair-journal.js";
import {
  observedRepairFolder,
  repairPlanDraft,
  withObservedRepairFolders,
} from "./fixtures.js";

test("previews without effects, then settles ID-bound apply under freshly observed authority", async (t) => {
  const plan = createRepairPlan(repairPlanDraft());
  const calls: string[] = [];
  const stateRoot = await mkdtemp(
    join(tmpdir(), "academic-os-repair-settlement-"),
  );
  t.after(() => rm(stateRoot, { recursive: true }));
  const journal = createFileRepairJournalStore(stateRoot);
  const journalPath = join(
    stateRoot,
    "journals",
    "repairs",
    `${plan.changeSetId}.jsonl`,
  );
  let current = plan.inventory;
  let inventoryAfterVerification: typeof current | undefined;
  let inventoryAfterFirstOperation: typeof current | undefined;
  const mountedHead = {
    ...plan.inventory,
    localArtifacts: [
      {
        relativePath: moduleHeadPath,
        device: "1",
        inode: "1",
        size: "0",
        modifiedTime: "1",
        sha256: "a".repeat(64),
      },
    ],
  };
  const recovery: RepairExecutionRecovery = {
    recover: async () => {
      calls.push("recover");
      return {
        drive: {
          changeSetId: plan.changeSetId,
          planDigest: plan.planDigest,
          recoveryRootId: "recovery-root",
          retirementRootId: "retired-root",
          items: [],
          verified: true,
        },
        bytes: {
          changeSetId: plan.changeSetId,
          planDigest: plan.planDigest,
          path: "/separate/snapshot",
          items: [],
          localArtifacts: [],
          protection: "read-only-and-user-immutable",
          verified: true,
        },
      };
    },
    verify: async () => {
      calls.push("verify-recovery");
    },
  };
  const drive: RepairExecutionDrive = {
    inventory: async () => current,
    createFolder: async ({ operationId, parentId, name }) => {
      calls.push(`create:${operationId}:${parentId}:${name}`);
      const itemId =
        operationId === "create-admin" ? "new-admin-id" : "new-learning-id";
      const folder = {
        itemId,
        parentId,
        name,
        mimeType: "application/vnd.google-apps.folder",
      };
      current =
        operationId === "create-admin" &&
        inventoryAfterFirstOperation !== undefined
          ? inventoryAfterFirstOperation
          : {
              ...current,
              items: [...current.items, observedRepairFolder(folder)],
            };
      return folder;
    },
    createFile: async ({ operationId, parentId, name }) => {
      calls.push(`file:${operationId}:${parentId}:${name}`);
      return {
        itemId: "curation-register-id",
        parentId,
        name,
        mimeType: "application/jsonl",
      };
    },
    relocateItem: async ({ operationId, sourceId, parentId, name }) => {
      calls.push(`move:${operationId}:${sourceId}:${parentId}:${name}`);
      return { itemId: sourceId, parentId, name, mimeType: "application/pdf" };
    },
    verifyContinuation: async () => ({ blockers: [], recovered: [] }),
    verifyPostcondition: async (_plan, _events, inventory) => {
      calls.push("verify-postcondition");
      assert.equal(inventory, current);
      if (inventoryAfterVerification !== undefined)
        current = inventoryAfterVerification;
      return [];
    },
  };

  const input = { plan, drive, recovery, journal };
  const preview = await executeRepairPlan({
    ...input,
    mode: "preview",
    resume: false,
  });
  assert.equal(preview.outcome, "preview");
  assert.deepEqual(calls, []);
  assert.deepEqual(await journal.inspect(plan.changeSetId), []);

  const applied = await executeRepairPlan({
    ...input,
    mode: "apply",
    resume: false,
  });
  assert.equal(applied.outcome, "completed");
  assert.deepEqual(calls, [
    "recover",
    "verify-recovery",
    "create:create-admin:module-id:00 Module Admin",
    "create:create-materials:module-id:10 Learning Materials",
    "move:move-source:source-id:new-learning-id:ZZ9999_Source_A.pdf",
    "file:record-curation-decisions:new-admin-id:20 Curation Register.jsonl",
    "verify-recovery",
    "verify-postcondition",
  ]);
  assert.deepEqual(
    (await journal.inspect(plan.changeSetId)).map(({ type }) => type),
    [
      "started",
      "recovery-completed",
      "operation-started",
      "operation-completed",
      "operation-started",
      "operation-completed",
      "operation-started",
      "operation-completed",
      "operation-started",
      "operation-completed",
      "verification-completed",
      "outcome",
    ],
  );

  const completedJournal = await readFile(journalPath);
  const callsBeforeReplay = calls.length;
  inventoryAfterVerification = mountedHead;
  const stale = await executeRepairPlan({
    ...input,
    mode: "apply",
    resume: true,
  });
  assert.equal(stale.outcome, "blocked");
  assert.match(stale.evidence.join(" "), /Generated Module control authority/u);
  assert.deepEqual(stale.completedOperations, applied.completedOperations);
  assert.deepEqual(await readFile(journalPath), completedJournal);
  assert.deepEqual(calls.slice(callsBeforeReplay), [
    "verify-recovery",
    "verify-postcondition",
  ]);

  current = plan.inventory;
  inventoryAfterVerification = {
    ...plan.inventory,
    items: plan.inventory.items.map((item) =>
      item.id === "source-id" ? { ...item, version: "8" } : item,
    ),
  };
  const changedDrive = await executeRepairPlan({
    ...input,
    mode: "apply",
    resume: true,
  });
  assert.equal(changedDrive.outcome, "blocked");
  assert.match(
    changedDrive.evidence.join(" "),
    /Drive inventory changed before repair settlement/u,
  );
  assert.deepEqual(await readFile(journalPath), completedJournal);

  current = plan.inventory;
  inventoryAfterVerification = mountedHead;
  const unsettledEvents: RepairJournalEvent[] = [];
  const unsettled = await executeRepairPlan({
    ...input,
    mode: "apply",
    resume: false,
    journal: memoryRepairJournal(unsettledEvents),
  });
  assert.equal(unsettled.outcome, "partially-completed");
  assert.match(
    unsettled.evidence.join(" "),
    /Generated Module control authority/u,
  );
  assert.deepEqual(unsettled.completedOperations, applied.completedOperations);
  assert.equal(
    unsettledEvents.some(({ type }) => type === "verification-completed"),
    false,
  );

  current = plan.inventory;
  inventoryAfterVerification = undefined;
  inventoryAfterFirstOperation = mountedHead;
  const beforeAuthorityChange = calls.length;
  const staleBetweenOperations: RepairJournalEvent[] = [];
  const interrupted = await executeRepairPlan({
    ...input,
    mode: "apply",
    resume: false,
    journal: memoryRepairJournal(staleBetweenOperations),
  });
  assert.equal(interrupted.outcome, "partially-completed");
  assert.match(
    interrupted.evidence.join(" "),
    /Generated Module control authority/u,
  );
  assert.deepEqual(interrupted.completedOperations, ["create-admin"]);
  assert.deepEqual(calls.slice(beforeAuthorityChange), [
    "recover",
    "verify-recovery",
    "create:create-admin:module-id:00 Module Admin",
  ]);
  assert.deepEqual(
    staleBetweenOperations.flatMap((event) =>
      event.type === "operation-started" ? [event.operation.operationId] : [],
    ),
    ["create-admin"],
  );
});

for (const parentState of ["renamed", "outside"] as const) {
  test(`refuses an approved selector create when its journal-resolved parent moved ${parentState}`, async () => {
    const draft = repairPlanDraft();
    const [admin, materials, move] = draft.operations;
    assert.ok(admin && materials && move);
    draft.operations = [
      materials,
      {
        operationId: "create-selector-name",
        kind: "create-file",
        parent: { kind: "planned", operationId: "create-materials" },
        name: "01 Module Records.json",
        mimeType: "application/json",
        contents: "{}",
      },
      admin,
      move,
    ];
    draft.approval.approvedPlanDigest = repairApprovalDigest(draft);
    const plan = createRepairPlan(draft);
    const events: RepairJournalEvent[] = [];
    const calls: string[] = [];
    let observed = plan.inventory;
    const report = await executeRepairPlan({
      plan,
      mode: "apply",
      resume: false,
      journal: memoryRepairJournal(events),
      recovery: {
        recover: async () => ({
          drive: {
            changeSetId: plan.changeSetId,
            planDigest: plan.planDigest,
            recoveryRootId: "recovery-root",
            retirementRootId: "retired-root",
            items: [],
            verified: true,
          },
          bytes: {
            changeSetId: plan.changeSetId,
            planDigest: plan.planDigest,
            path: "/synthetic/snapshot",
            items: [],
            localArtifacts: [],
            protection: "read-only-and-user-immutable",
            verified: true,
          },
        }),
        verify: async () => {},
      },
      drive: {
        inventory: async () => observed,
        createFolder: async ({ operationId, name, parentId }) => {
          calls.push(operationId);
          const result = {
            itemId: "created-parent",
            name,
            parentId,
            mimeType: "application/vnd.google-apps.folder",
          };
          if (parentState === "renamed") {
            observed = {
              ...observed,
              items: [
                ...observed.items,
                observedRepairFolder({ ...result, name: "00 Module Admin" }),
              ],
            };
          }
          return result;
        },
        createFile: async () =>
          assert.fail("Authority destination must refuse before create."),
        relocateItem: async () =>
          assert.fail("Later operation must not start."),
        verifyContinuation: async () =>
          assert.fail("Fresh repair does not resume."),
        verifyPostcondition: async () => assert.fail("Refusal cannot settle."),
      },
    });
    assert.equal(report.outcome, "partially-completed");
    assert.match(
      report.evidence.join(" "),
      parentState === "renamed"
        ? /would publish Module control authority at 00 Module Admin\/01 Module Records\.json/u
        : /destination parent is absent from fresh inventory: created-parent/u,
    );
    assert.deepEqual(calls, ["create-materials"]);
    assert.deepEqual(
      events.flatMap((event) =>
        event.type === "operation-started" ? [event.operation.operationId] : [],
      ),
      ["create-materials"],
    );
  });
}

test("accepts only an equivalent regenerated Finder icon after completion", async () => {
  const emptySha256 =
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const approvedIcon = {
    relativePath: "docs/Icon\r",
    device: "10",
    inode: "20",
    size: "0",
    modifiedTime: "123456789",
    sha256: emptySha256,
  };
  const draft = repairPlanDraft();
  draft.inventory.localArtifacts.push(approvedIcon);
  draft.decisions.push({
    sourceId: "local:10:20",
    decision: "retained",
    evidence: ["Generated Finder icon remains outside the Drive inventory."],
  });
  draft.approval.decisionDigest = repairDecisionDigest(draft.decisions);
  draft.approval.approvedPlanDigest = repairApprovalDigest(draft);
  const plan = createRepairPlan(draft);
  const events: RepairJournalEvent[] = [];
  let currentIcons = [approvedIcon];
  const recoveryResult = {
    drive: {
      changeSetId: plan.changeSetId,
      planDigest: plan.planDigest,
      recoveryRootId: "recovery-root",
      retirementRootId: "retired-root",
      items: [],
      verified: true as const,
    },
    bytes: {
      changeSetId: plan.changeSetId,
      planDigest: plan.planDigest,
      path: "/separate/snapshot",
      items: [],
      localArtifacts: [approvedIcon],
      protection: "read-only-and-user-immutable" as const,
      verified: true as const,
    },
  };
  const drive: RepairExecutionDrive = {
    inventory: async () => ({
      ...plan.inventory,
      localArtifacts: currentIcons,
    }),
    createFolder: async ({ operationId, parentId, name }) => ({
      itemId: operationId,
      parentId,
      name,
      mimeType: "application/vnd.google-apps.folder",
    }),
    createFile: async ({ parentId, name }) => ({
      itemId: "register-id",
      parentId,
      name,
      mimeType: "application/jsonl",
    }),
    relocateItem: async ({ sourceId, parentId, name }) => ({
      itemId: sourceId,
      parentId,
      name,
      mimeType: "application/pdf",
    }),
    verifyContinuation: async () => ({ blockers: [], recovered: [] }),
    verifyPostcondition: async () => [],
  };
  const input = {
    plan,
    mode: "apply" as const,
    resume: false,
    drive: withObservedRepairFolders(drive),
    recovery: {
      recover: async () => recoveryResult,
      verify: async () => undefined,
    },
    journal: memoryRepairJournal(events),
  };

  assert.equal((await executeRepairPlan(input)).outcome, "completed");
  const regeneratedIcon = {
    ...approvedIcon,
    inode: "21",
    modifiedTime: "123456999",
  };
  const generatedRootIcon = {
    ...regeneratedIcon,
    relativePath: "Icon\r",
    inode: "22",
  };
  currentIcons = [regeneratedIcon, generatedRootIcon];
  assert.equal((await executeRepairPlan(input)).outcome, "completed");

  currentIcons = [
    regeneratedIcon,
    { ...generatedRootIcon, size: "1", sha256: "a".repeat(64) },
  ];
  const changed = await executeRepairPlan(input);
  assert.equal(changed.outcome, "blocked");
  assert.match(changed.evidence.join(" "), /local-only artifact/u);
});

test("fails closed when the target changes during recovery", async () => {
  const plan = createRepairPlan(repairPlanDraft());
  const events: RepairJournalEvent[] = [];
  let inventoryCalls = 0;
  let mutated = false;
  const drive: RepairExecutionDrive = {
    inventory: async () => {
      inventoryCalls += 1;
      if (inventoryCalls === 1) return plan.inventory;
      return {
        ...plan.inventory,
        items: plan.inventory.items.map((item) =>
          item.id === "source-id" ? { ...item, version: "8" } : item,
        ),
      };
    },
    createFolder: async () => {
      mutated = true;
      throw new Error("must not mutate");
    },
    createFile: async () => {
      mutated = true;
      throw new Error("must not mutate");
    },
    relocateItem: async () => {
      mutated = true;
      throw new Error("must not mutate");
    },
    verifyContinuation: async () => ({ blockers: [], recovered: [] }),
    verifyPostcondition: async () => [],
  };
  const recoveryResult = {
    drive: {
      changeSetId: plan.changeSetId,
      planDigest: plan.planDigest,
      recoveryRootId: "recovery-root",
      retirementRootId: "retired-root",
      items: [],
      verified: true as const,
    },
    bytes: {
      changeSetId: plan.changeSetId,
      planDigest: plan.planDigest,
      path: "/snapshot",
      items: [],
      localArtifacts: [],
      protection: "read-only-and-user-immutable" as const,
      verified: true as const,
    },
  };
  const report = await executeRepairPlan({
    plan,
    mode: "apply",
    resume: false,
    drive,
    recovery: {
      recover: async () => recoveryResult,
      verify: async () => undefined,
    },
    journal: memoryRepairJournal(events),
  });

  assert.equal(report.outcome, "blocked");
  assert.equal(mutated, false);
  assert.equal(
    events.some(({ type }) => type === "operation-started"),
    false,
  );
});

test("retires an approved local-only artifact only after verified recovery", async () => {
  const draft = repairPlanDraft();
  const artifact = {
    relativePath: ".DS_Store",
    device: "10",
    inode: "20",
    size: "8",
    modifiedTime: "123456789",
    sha256: "a".repeat(64),
  };
  draft.inventory.localArtifacts.push(artifact);
  draft.decisions.push({
    sourceId: "local:10:20",
    decision: "recovery-only",
    evidence: ["Approved Finder metadata retirement."],
  });
  draft.operations.push({
    operationId: "retire-finder-metadata",
    kind: "retire-local-artifact",
    sourceId: "local:10:20",
    relativePath: artifact.relativePath,
  });
  draft.approval.decisionDigest = repairDecisionDigest(draft.decisions);
  draft.approval.approvedPlanDigest = repairApprovalDigest(draft);
  const plan = createRepairPlan(draft);
  const events: RepairJournalEvent[] = [];
  let retired = false;
  let recoveryVerified = false;
  const recoveryResult = {
    drive: {
      changeSetId: plan.changeSetId,
      planDigest: plan.planDigest,
      recoveryRootId: "recovery-root",
      retirementRootId: "retired-root",
      items: [],
      verified: true as const,
    },
    bytes: {
      changeSetId: plan.changeSetId,
      planDigest: plan.planDigest,
      path: "/snapshot",
      items: [],
      localArtifacts: [artifact],
      protection: "read-only-and-user-immutable" as const,
      verified: true as const,
    },
  };
  const report = await executeRepairPlan({
    plan,
    mode: "apply",
    resume: false,
    drive: withObservedRepairFolders({
      inventory: async () =>
        retired ? { ...plan.inventory, localArtifacts: [] } : plan.inventory,
      createFolder: async ({ operationId, parentId, name }) => ({
        itemId: operationId,
        parentId,
        name,
        mimeType: "application/vnd.google-apps.folder",
      }),
      createFile: async ({ parentId, name }) => ({
        itemId: "register-id",
        parentId,
        name,
        mimeType: "application/jsonl",
      }),
      relocateItem: async ({ sourceId, parentId, name }) => ({
        itemId: sourceId,
        parentId,
        name,
        mimeType: "application/pdf",
      }),
      verifyContinuation: async () => ({ blockers: [], recovered: [] }),
      verifyPostcondition: async () => [],
    }),
    recovery: {
      recover: async () => recoveryResult,
      verify: async () => {
        recoveryVerified = true;
      },
    },
    local: {
      retireArtifact: async (approved) => {
        assert.equal(recoveryVerified, true);
        assert.deepEqual(approved, artifact);
        retired = true;
        return {
          itemId: "local:10:20",
          parentId: "/snapshot",
          name: artifact.relativePath,
          mimeType: "application/vnd.academic-os.retired-local-artifact",
        };
      },
      verifyRetired: async () => retired,
    },
    journal: memoryRepairJournal(events),
  });

  assert.equal(report.outcome, "completed");
  assert.equal(retired, true);
});
