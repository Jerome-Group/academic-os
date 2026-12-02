import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { moduleHeadPath } from "../../src/controls/authority-paths.js";
import {
  createRepairPlan,
  inventoryLocalRepairArtifacts,
  repairApprovalDigest,
  repairDecisionDigest,
} from "../../src/repair/index.js";
import { repairAuthorityCarrierIds } from "../../src/repair/repair-control-authority.js";
import { repairPlanDraft } from "./fixtures.js";

const temporaryRoots: string[] = [];
afterEach(async () => {
  await Promise.all(
    temporaryRoots
      .splice(0)
      .map((root) => rm(root, { recursive: true, force: true })),
  );
});

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-local-inventory-"));
  temporaryRoots.push(root);
  return root;
}

test("discovers the complete local-only artifact set independently", async () => {
  const root = await temporaryRoot();
  const draft = repairPlanDraft();
  await mkdir(join(root, "001 Source Material"), { recursive: true });
  await writeFile(
    join(root, "001 Source Material", "ZZ9999 Source A.pdf"),
    "Drive-backed placeholder",
  );
  await writeFile(join(root, ".DS_Store"), "finder metadata");
  await writeFile(join(root, "Icon\r"), "");

  const artifacts = await inventoryLocalRepairArtifacts(root, draft.inventory);

  assert.deepEqual(
    artifacts.map(({ relativePath }) => relativePath),
    [".DS_Store", "Icon\r"],
  );
  assert.equal(
    artifacts.every(({ sha256 }) => /^[0-9a-f]{64}$/u.test(sha256)),
    true,
  );
});

test("hashes binary local artifacts without text decoding", async () => {
  const root = await temporaryRoot();
  const bytes = Buffer.from([0, 255, 128, 195, 40, 10]);
  await writeFile(join(root, "binary.pdf"), bytes);

  const [artifact] = await inventoryLocalRepairArtifacts(
    root,
    repairPlanDraft().inventory,
  );

  assert.equal(
    artifact?.sha256,
    createHash("sha256").update(bytes).digest("hex"),
  );
  assert.equal(artifact?.size, String(bytes.length));
});

test("fingerprints a large local artifact with bounded memory", async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    fileURLToPath(
      new URL("./local-inventory-memory-fixture.js", import.meta.url),
    ),
  ]);
  const measurements: { fileSize: number; peakExternalGrowth: number } =
    JSON.parse(stdout);
  assert.ok(measurements.peakExternalGrowth < 2 * 1024 * 1024);
});

test("refuses a local artifact symlink", async () => {
  const root = await temporaryRoot();
  await writeFile(join(root, "book.pdf"), "synthetic book");
  await symlink(join(root, "book.pdf"), join(root, "linked.pdf"));

  await assert.rejects(
    inventoryLocalRepairArtifacts(root, repairPlanDraft().inventory),
    /contains a symlink/u,
  );
});

test("Module Admin relocation inspects the exact mounted source directory", async () => {
  const root = await temporaryRoot();
  const draft = repairPlanDraft();
  const source = draft.inventory.items.find(
    ({ id }) => id === "legacy-materials-id",
  );
  assert.ok(source);
  source.capabilities.canEdit = true;
  const formerControl = {
    id: "former-control-copy",
    name: moduleHeadPath.split("/").at(-1) ?? "",
    parentIds: [source.id],
    mimeType: "application/json",
    modifiedTime: source.modifiedTime,
    version: source.version,
    capabilities: {
      canCopy: true,
      canDownload: true,
      canEdit: true,
      canMoveItemWithinDrive: true,
    },
  };
  draft.inventory.items.push(formerControl);
  const destination = {
    parent: { kind: "existing" as const, id: draft.inventory.rootId },
    name: "00 Module Admin",
  };
  draft.operations = draft.operations.filter(
    ({ operationId }) => operationId !== "create-admin",
  );
  draft.operations.push({
    kind: "retire-item",
    operationId: "retire-former-control-copy",
    sourceId: formerControl.id,
  });
  draft.decisions.push({
    sourceId: formerControl.id,
    decision: "recovery-only",
    evidence: ["Approved retirement of a synthetic historical copy."],
  });
  draft.operations.push({
    kind: "relocate-item",
    operationId: "relocate-admin",
    sourceId: source.id,
    destination,
  });
  draft.decisions.push({
    sourceId: source.id,
    decision: "curated",
    destination,
    evidence: ["Synthetic existing Admin directory."],
  });
  draft.curationRegisterParent = { kind: "existing", id: source.id };
  draft.approval.decisionDigest = repairDecisionDigest(draft.decisions);
  draft.approval.approvedPlanDigest = repairApprovalDigest(draft);
  const plan = createRepairPlan(draft);
  const carriers = repairAuthorityCarrierIds(plan.inventory, plan.operations);
  assert.deepEqual(carriers, [source.id]);

  const observe = () =>
    inventoryLocalRepairArtifacts(root, plan.inventory, {
      authorityCarrierIds: carriers,
    });
  await assert.rejects(
    observe(),
    /Cannot verify the mounted Module Admin relocation source/u,
  );
  const mountedSource = join(root, source.name);
  await mkdir(mountedSource);
  const mountedCopy = join(mountedSource, formerControl.name);
  await writeFile(mountedCopy, "{}\n");
  assert.deepEqual(await observe(), []);

  const relocationOptions = {
    authorityCarrierIds: carriers,
    relocatingCarrierId: source.id,
  };
  await assert.rejects(
    inventoryLocalRepairArtifacts(root, plan.inventory, relocationOptions),
    /Module Admin relocation would carry a Drive control authority entry/u,
  );

  const retired = {
    ...plan.inventory,
    items: plan.inventory.items.filter(({ id }) => id !== formerControl.id),
  };
  const observeBeforeMove = () =>
    inventoryLocalRepairArtifacts(root, retired, relocationOptions);
  await assert.rejects(
    observeBeforeMove(),
    /Module Admin relocation would carry a mounted control authority entry/u,
  );
  await rm(mountedCopy);
  assert.deepEqual(await observeBeforeMove(), []);

  const unexpected = join(
    mountedSource,
    formerControl.name.toLocaleLowerCase("en-US"),
  );
  await mkdir(unexpected);
  await assert.rejects(
    observe(),
    /Module Admin relocation would carry a mounted control authority entry/u,
  );
  assert.deepEqual(
    await inventoryLocalRepairArtifacts(root, plan.inventory),
    [],
  );
  await rm(unexpected, { recursive: true });
  await rename(mountedSource, join(root, destination.name));
  const afterMove = {
    ...retired,
    items: retired.items.map((item) =>
      item.id === source.id ? { ...item, name: destination.name } : item,
    ),
  };
  assert.deepEqual(
    await inventoryLocalRepairArtifacts(root, afterMove, {
      authorityCarrierIds: carriers,
    }),
    [],
  );
});
