import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import { test } from "node:test";
import { moduleControlPaths } from "../../src/conformance/control-paths.js";
import {
  moduleHeadPath,
  recordSelectorPath,
} from "../../src/controls/authority-paths.js";
import {
  createGoogleDriveRepairClient,
  createRepairPlan,
  DRIVE_REPAIR_SCOPE,
  executeRepairPlan,
  type RepairDriveHttpRequest,
  type RepairInventoryItem,
  type RepairJournalEvent,
  repairApprovalDigest,
  repairDecisionDigest,
} from "../../src/repair/index.js";
import { learningWorkspacePaths } from "../fixtures/learning-workspace.js";
import {
  moduleControlContents,
  validModuleControls,
} from "../fixtures/module-controls.js";
import { universalPaths } from "../fixtures/universal-structure.js";
import { memoryRepairJournal } from "../support/memory-repair-journal.js";
import { repairPlanDraft } from "./fixtures.js";

test("binds recovery folder ancestry and rechecks a retirement destination before PATCH", async () => {
  const folder = "application/vnd.google-apps.folder";
  const requests: RepairDriveHttpRequest[] = [];
  const items = new Map<
    string,
    { id: string; mimeType: string; parents?: string[]; driveId?: string }
  >([
    ["root", { id: "my-drive", mimeType: folder }],
    ["my-drive", { id: "my-drive", mimeType: folder }],
    ["anchor", { id: "anchor", mimeType: folder, parents: ["my-drive"] }],
    ["change-set", { id: "change-set", mimeType: folder, parents: ["anchor"] }],
    [
      "retirement",
      { id: "retirement", mimeType: folder, parents: ["change-set"] },
    ],
  ]);
  const liveSource = repairPlanDraft().inventory.items.find(
    ({ id }) => id === "source-id",
  );
  assert.ok(liveSource);
  let moveRetirementOnSourceRead = false;
  const drive = createGoogleDriveRepairClient({
    async request(request) {
      requests.push(request);
      assert.equal(request.method, "GET");
      const id = request.url.split("/").at(-1);
      if (id === "source-id") {
        if (moveRetirementOnSourceRead) {
          items.set("retirement", {
            id: "retirement",
            mimeType: folder,
            parents: ["module-id"],
          });
        }
        return { data: { ...liveSource, parents: liveSource.parentIds } };
      }
      const item = items.get(id ?? "");
      assert.ok(item, id ?? "Missing synthetic folder ID.");
      return { data: item };
    },
  });
  const destination = {
    moduleRootId: "module-id",
    anchorToParent: ["anchor", "change-set", "retirement"],
  };
  await drive.requireRecoveryDestination(destination);
  assert.ok(requests.at(-1)?.url.endsWith("/retirement"));

  items.set("shared-drive", {
    id: "shared-drive",
    mimeType: folder,
    driveId: "shared-drive",
  });
  items.set("anchor", {
    id: "anchor",
    mimeType: folder,
    parents: ["shared-drive"],
  });
  await drive.requireRecoveryDestination(destination);

  for (const parents of [["anchor"], ["module-id"], ["change-set", "other"]]) {
    items.set("retirement", { id: "retirement", mimeType: folder, parents });
    await assert.rejects(
      drive.requireRecoveryDestination(destination),
      /recovery destination is not at its recorded location/u,
    );
  }
  items.set("anchor", {
    id: "anchor",
    mimeType: folder,
    parents: ["module-id"],
  });
  await assert.rejects(
    drive.requireRecoveryDestination(destination),
    /outside the Module/u,
  );
  items.set("anchor", {
    id: "anchor",
    mimeType: folder,
    parents: ["my-drive"],
  });
  items.set("retirement", {
    id: "retirement",
    mimeType: "application/pdf",
    parents: ["change-set"],
  });
  await assert.rejects(
    drive.requireRecoveryDestination(destination),
    /ancestry is unavailable/u,
  );

  items.set("retirement", {
    id: "retirement",
    mimeType: folder,
    parents: ["change-set"],
  });
  await drive.requireRecoveryDestination(destination);
  requests.length = 0;
  moveRetirementOnSourceRead = true;
  await assert.rejects(
    drive.relocateItem(
      {
        operationId: "retire-source",
        sourceId: liveSource.id,
        parentId: "retirement",
        name: "retired-source",
        changeSetId: "change-set",
        expectedParentIds: liveSource.parentIds,
        expectedModifiedTime: liveSource.modifiedTime,
        expectedVersion: liveSource.version,
      },
      () => drive.requireRecoveryDestination(destination),
    ),
    /recovery destination is not at its recorded location/u,
  );
  assert.ok(requests[0]?.url.endsWith("/source-id"));
  assert.ok(requests.at(-1)?.url.endsWith("/retirement"));
  assert.deepEqual(
    requests.filter(({ method }) => method === "PATCH"),
    [],
  );
});

test("approved repair plans require legacy authority and cannot publish a selector", () => {
  for (const paths of [
    [recordSelectorPath],
    [moduleHeadPath],
    [recordSelectorPath, moduleHeadPath],
  ]) {
    const draft = repairPlanDraft();
    draft.inventory.items.push(...controlItems(paths));
    draft.approval.approvedPlanDigest = repairApprovalDigest(draft);
    assert.throws(
      () => createRepairPlan(draft),
      /Module control authority.*direct repair coverage is unavailable/u,
    );
  }

  const draft = repairPlanDraft();
  draft.operations.push({
    operationId: "create-selector",
    kind: "create-folder",
    parent: { kind: "planned", operationId: "create-admin" },
    name: recordSelectorPath.split("/")[1] ?? "",
  });
  draft.approval.approvedPlanDigest = repairApprovalDigest(draft);
  assert.throws(
    () => createRepairPlan(draft),
    /would publish Module control authority/u,
  );
});

test("repair's provider entry point refuses fresh or resumed nonlegacy authority without provider effects", async () => {
  const plan = createRepairPlan(repairPlanDraft());
  const events: RepairJournalEvent[] = [];
  const requests: RepairDriveHttpRequest[] = [];
  let current = [...plan.inventory.items, ...controlItems([moduleHeadPath])];
  const drive = createGoogleDriveRepairClient({
    request: async (request) => {
      requests.push(request);
      assert.equal(request.responseType, undefined);
      return inventoryResponse(request, current);
    },
  });
  let recoveryAttempts = 0;
  const input = {
    plan,
    mode: "apply" as const,
    resume: false,
    drive,
    journal: memoryRepairJournal(events),
    recovery: {
      recover: async () => {
        recoveryAttempts++;
        throw new Error("Synthetic interruption before recovery completes.");
      },
      verify: async () => assert.fail("Expected no retained recovery."),
    },
  };

  const fresh = await executeRepairPlan(input);
  assert.equal(fresh.outcome, "blocked");
  assert.match(fresh.evidence.join(" "), /Generated Module control authority/u);
  assert.deepEqual(events, []);
  assert.equal(recoveryAttempts, 0);

  current = plan.inventory.items;
  const interrupted = await executeRepairPlan(input);
  assert.equal(interrupted.outcome, "blocked");
  assert.match(interrupted.evidence.join(" "), /Synthetic interruption/u);
  assert.equal(recoveryAttempts, 1);

  const retained = structuredClone(events);
  current = [...plan.inventory.items, ...controlItems([recordSelectorPath])];
  const resumed = await executeRepairPlan({ ...input, resume: true });
  assert.equal(resumed.outcome, "blocked");
  assert.match(
    resumed.evidence.join(" "),
    /Selected-record Module control authority/u,
  );
  assert.equal(recoveryAttempts, 1);
  assert.deepEqual(events, retained);

  for (const paths of [[recordSelectorPath], [moduleHeadPath]]) {
    current = [...plan.inventory.items, ...controlItems(paths)];
    await assert.rejects(
      drive.verifyPostcondition(plan, events),
      /direct repair coverage is unavailable/u,
    );
  }
  assert.ok(requests.length > 0);
  assert.ok(
    requests.every(
      ({ method, responseType }) =>
        method === "GET" && responseType === undefined,
    ),
  );
});

test("final Drive conformance stays bound to the supplied inventory", async () => {
  const draft = repairPlanDraft();
  draft.module = { code: "MH2100", semester: "Y2S1", rootId: "module-id" };
  const contents = moduleControlContents(validModuleControls());
  const paths = new Map<string, "directory" | "file">([
    ...universalPaths,
    ...learningWorkspacePaths,
    ["30 Assessments/10 Quizzes", "directory"],
  ]);
  const [root] = draft.inventory.items;
  assert.ok(root);
  const allItems = [
    { ...root, name: "MH2100" },
    ...[...paths].map(
      ([path, kind]): RepairInventoryItem => ({
        id: path,
        name: posix.basename(path),
        parentIds: [
          posix.dirname(path) === "." ? root.id : posix.dirname(path),
        ],
        modifiedTime: root.modifiedTime,
        version: root.version,
        mimeType:
          kind === "directory"
            ? "application/vnd.google-apps.folder"
            : "application/octet-stream",
        capabilities:
          kind === "directory"
            ? { canListChildren: true, canAddChildren: true }
            : { canCopy: true, canDownload: true },
      }),
    ),
  ];
  const register = allItems.find(
    ({ id }) => id === moduleControlPaths.curationRegister,
  );
  assert.ok(register);
  draft.inventory.items = allItems.filter((item) => item !== register);
  draft.operations = [];
  draft.decisions = [];
  draft.curationRegisterParent = {
    kind: "existing",
    id: register.parentIds[0] ?? "",
  };
  draft.approval.decisionDigest = repairDecisionDigest(draft.decisions);
  draft.approval.approvedPlanDigest = repairApprovalDigest(draft);
  const plan = createRepairPlan(draft);
  const [operation] = plan.operations;
  assert.equal(operation?.kind, "create-file");
  register.mimeType = operation.mimeType;
  register.md5Checksum = createHash("md5")
    .update(operation.contents)
    .digest("hex");
  register.appProperties = {
    academicOsChangeSet: plan.changeSetId,
    academicOsOperation: operation.operationId,
  };
  const events: RepairJournalEvent[] = [
    {
      schemaVersion: 1,
      sequence: 0,
      recordedAt: draft.approval.approvedAt,
      changeSetId: plan.changeSetId,
      planDigest: plan.planDigest,
      type: "operation-completed",
      operationId: operation.operationId,
      result: {
        itemId: register.id,
        name: register.name,
        mimeType: register.mimeType,
        parentId: register.parentIds[0] ?? "",
        md5Checksum: register.md5Checksum,
      },
    },
  ];
  let current = allItems;
  let onDefinitionRead: (() => void) | undefined;
  const selector: RepairInventoryItem = {
    ...register,
    id: recordSelectorPath,
    name: posix.basename(recordSelectorPath),
    mimeType: "application/json",
  };
  const drive = createGoogleDriveRepairClient({
    request: async (request) => {
      assert.equal(request.method, "GET");
      if (request.responseType === "arraybuffer") {
        const path = decodeURIComponent(request.url.split("/").at(-1) ?? "");
        if (path === moduleControlPaths.definition) onDefinitionRead?.();
        const bytes = contents.get(path);
        assert.notEqual(bytes, undefined);
        return { data: Buffer.from(bytes ?? "") };
      }
      return inventoryResponse(request, current);
    },
  });

  assert.deepEqual(await drive.verifyPostcondition(plan, events), []);
  const observed = await drive.inventory(plan.module.rootId);
  onDefinitionRead = () => {
    current = allItems.map((item) =>
      item.id === moduleControlPaths.definition
        ? { ...item, version: "2" }
        : item,
    );
  };
  assert.deepEqual(await drive.verifyPostcondition(plan, events, observed), [
    "Final Drive inventory changed during repair conformance verification.",
  ]);

  current = allItems;
  onDefinitionRead = () => {
    current = [...allItems, selector];
  };
  await assert.rejects(
    drive.verifyPostcondition(plan, events, observed),
    /Selected-record Module control authority/u,
  );
  assert.ok(current.includes(selector));
});

function inventoryResponse(
  request: RepairDriveHttpRequest,
  items: RepairInventoryItem[],
) {
  assert.equal(request.method, "GET");
  const parent = String(request.params?.q ?? "").match(
    /^'([^']+)' in parents/u,
  )?.[1];
  if (parent !== undefined) {
    return {
      data: {
        files: items
          .filter(({ parentIds }) => parentIds.includes(parent))
          .map(rawItem),
      },
    };
  }
  const id = decodeURIComponent(request.url.split("/").at(-1) ?? "");
  const item = items.find((candidate) => candidate.id === id);
  assert.ok(item);
  return { data: rawItem(item) };
}

function rawItem({ parentIds, ...item }: RepairInventoryItem) {
  return { ...item, parents: parentIds };
}

function controlItems(paths: string[]): RepairInventoryItem[] {
  const folderMimeType = "application/vnd.google-apps.folder";
  const metadata = { modifiedTime: "2026-08-12T11:00:00.000Z", version: "1" };
  const capabilities = { canAddChildren: true, canListChildren: true };
  return [
    {
      ...metadata,
      id: "admin-id",
      name: "00 Module Admin",
      parentIds: ["module-id"],
      mimeType: folderMimeType,
      capabilities,
    },
    {
      ...metadata,
      id: "retained-definition",
      name: "10 Module Definition.yaml",
      parentIds: ["admin-id"],
      mimeType: "application/yaml",
      capabilities: { canCopy: true, canDownload: true },
    },
    ...paths.map((path, index) => ({
      ...metadata,
      id: `control-${index}`,
      name: path.split("/")[1] ?? "",
      parentIds: ["admin-id"],
      mimeType:
        path === recordSelectorPath ? "application/json" : folderMimeType,
      capabilities:
        path === recordSelectorPath
          ? { canCopy: true, canDownload: true }
          : capabilities,
    })),
  ];
}

test("uses paginated ID metadata and exposes copy, create, move, download and export without delete", async () => {
  const requests: RepairDriveHttpRequest[] = [];
  const client = createGoogleDriveRepairClient({
    request: async (request) => {
      requests.push(request);
      if (request.url.endsWith("/module-id")) {
        return {
          data: {
            id: "module-id",
            name: "ZZ9999",
            mimeType: "application/vnd.google-apps.folder",
            parents: ["semester-id"],
            modifiedTime: "2026-08-12T00:00:00.000Z",
            version: "1",
            capabilities: { canListChildren: true, canAddChildren: true },
          },
        };
      }
      if (request.url.endsWith("/item-id") && request.method === "GET") {
        return {
          data: {
            id: "item-id",
            name: "old.pdf",
            mimeType: "application/pdf",
            parents: ["old-parent"],
            modifiedTime: "2026-08-12T00:00:00.000Z",
            version: "3",
            capabilities: {
              canCopy: true,
              canDownload: true,
              canEdit: true,
              canMoveItemWithinDrive: true,
            },
          },
        };
      }
      if (request.method === "GET" && request.url.endsWith("/files")) {
        return {
          data: {
            files: [],
            ...(request.params?.pageToken === undefined
              ? { nextPageToken: "next" }
              : {}),
          },
        };
      }
      if (request.url.includes("/copy")) {
        return {
          data: {
            id: "backup-file",
            name: "notes.pdf",
            mimeType: "application/pdf",
            md5Checksum: "abc",
          },
        };
      }
      if (request.method === "PATCH") {
        return {
          data: {
            id: "item-id",
            name: "renamed.pdf",
            mimeType: "application/pdf",
            parents: ["new-parent"],
            modifiedTime: "2026-08-12T00:01:00.000Z",
            version: "4",
            capabilities: {
              canCopy: true,
              canDownload: true,
              canEdit: true,
              canMoveItemWithinDrive: true,
            },
          },
        };
      }
      if (request.responseType === "arraybuffer") {
        return { data: Buffer.from("bytes") };
      }
      return {
        data: {
          id: "created-folder",
          name: "Canonical",
          mimeType: "application/vnd.google-apps.folder",
        },
      };
    },
  });

  const inventory = await client.inventory("module-id");
  await client.copyFile({
    operationId: "recovery:file-id",
    sourceId: "file-id",
    parentId: "backup-parent",
    name: "notes.pdf",
    changeSetId: "change-set",
  });
  await client.createFolder({
    operationId: "recovery:folder-id",
    sourceId: "folder-id",
    parentId: "backup-parent",
    name: "Canonical",
    changeSetId: "change-set",
  });
  await client.relocateItem({
    operationId: "move-item",
    sourceId: "item-id",
    parentId: "new-parent",
    name: "renamed.pdf",
    changeSetId: "change-set",
    expectedParentIds: ["old-parent"],
    expectedModifiedTime: "2026-08-12T00:00:00.000Z",
    expectedVersion: "3",
  });
  const blob = await client.readBytes({
    id: "file-id",
    name: "notes.pdf",
    mimeType: "application/pdf",
    parentIds: ["module-id"],
    modifiedTime: "2026-08-12T00:00:00.000Z",
    version: "1",
    capabilities: { canCopy: true, canDownload: true },
  });

  assert.equal(DRIVE_REPAIR_SCOPE, "https://www.googleapis.com/auth/drive");
  assert.equal(inventory.complete, true);
  assert.equal(blob.bytes.toString(), Buffer.from("bytes").toString());
  assert.equal(
    requests.filter(
      ({ method, url }) => method === "GET" && url.endsWith("/files"),
    ).length,
    2,
  );
  assert.ok(
    requests.some(
      ({ method, url, params }) =>
        method === "PATCH" &&
        url.endsWith("/item-id") &&
        params?.addParents === "new-parent" &&
        params.removeParents === "old-parent",
    ),
  );
  assert.equal(Object.keys(client).includes("deleteFile"), false);
  assert.deepEqual([...new Set(requests.map(({ method }) => method))].sort(), [
    "GET",
    "PATCH",
    "POST",
  ]);
});

test("refuses incomplete recovery operation lookup with repeated or malformed pagination", async () => {
  for (const token of ["repeat", "", null, 42]) {
    let calls = 0;
    const client = createGoogleDriveRepairClient({
      request: async (request) => {
        assert.equal(request.method, "GET");
        calls += 1;
        if (calls > 3) throw new Error("fixture loop limit");
        return { data: { files: [], nextPageToken: token } };
      },
    });
    await assert.rejects(
      () =>
        client.findByOperation({
          parentId: "synthetic-parent",
          changeSetId: "synthetic-change",
          operationId: "synthetic-operation",
        }),
      /invalid or repeated pagination token/u,
    );
    assert.equal(calls, token === "repeat" ? 2 : 1);
  }
});
