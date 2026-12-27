import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";

import { auditModule } from "../../src/conformance/index.js";
import {
  type DriveFile,
  type DriveFilePage,
  type DriveFilesClient,
  type DriveListRequest,
  inventoryDriveModule,
} from "../../src/drive/index.js";
import {
  inventoryMountedModule,
  type LocalConfig,
} from "../../src/mounted/index.js";
import { learningWorkspacePaths } from "../fixtures/learning-workspace.js";
import { testModuleContract } from "../fixtures/module-contract.js";
import { validModuleControls } from "../fixtures/module-controls.js";
import { universalPaths } from "../fixtures/universal-structure.js";

const temporaryRoots: string[] = [];
const fixtureContent = "synthetic\n";

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

class TreeDriveClient implements DriveFilesClient {
  constructor(private readonly children: Map<string, DriveFile[]>) {}

  async listFiles(request: DriveListRequest): Promise<DriveFilePage> {
    return { files: this.children.get(request.parentId) ?? [] };
  }
}

describe("inventory adapter contract", () => {
  it("mounted and Drive inventories yield equivalent conformance", async () => {
    const root = await mkdtemp(join(tmpdir(), "academic-os-contract-"));
    temporaryRoots.push(root);
    const moduleRoot = join(root, "Drive", "Modules", "Y2S1", "MH2100");
    const stateRoot = join(root, "State");
    await mkdir(moduleRoot, { recursive: true });
    await mkdir(stateRoot);
    const declaredTree = [
      ...universalPaths,
      ...learningWorkspacePaths,
      ["30 Assessments/10 Quizzes", "directory"],
    ] as const;
    for (const [path, kind] of declaredTree) {
      const target = join(moduleRoot, path);
      if (kind === "directory") await mkdir(target, { recursive: true });
      else {
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, fixtureContent);
      }
    }
    const config: LocalConfig = {
      driveMount: join(root, "Drive"),
      stateRoot,
      semester: "Y2S1",
      module: "MH2100",
      semesterRoots: { Y2S1: "Modules/Y2S1" },
    };
    const mounted = await inventoryMountedModule(config);
    const drive = await inventoryDriveModule(
      { moduleCode: "MH2100", moduleFolderId: "root-id" },
      new TreeDriveClient(toDriveTree(declaredTree)),
    );
    const controls = validModuleControls();

    const mountedResult = auditModule(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
        inventory: mounted.inventory,
      },
      testModuleContract,
    );
    const driveResult = auditModule(
      {
        moduleCode: "MH2100",
        semester: "Y2S1",
        controls,
        inventory: drive,
      },
      testModuleContract,
    );

    const expectedEntries = [...declaredTree].sort(([left], [right]) =>
      left.localeCompare(right),
    );
    for (const inventory of [mounted.inventory, drive]) {
      const entries = inventory.entries
        .map(({ path, kind }) => [path, kind] as const)
        .sort(([left], [right]) => left.localeCompare(right));
      assert.deepEqual(entries, expectedEntries, inventory.provenance?.source);
    }
    assert.equal(mountedResult.outcome, "conformant");
    assert.equal(driveResult.outcome, "conformant");
    assert.deepEqual(driveResult, mountedResult);
    assert.deepEqual(mounted.inventory.provenance, {
      source: "mounted",
      target: mounted.target.moduleRoot,
      completeness: "complete",
      diagnostics: [],
      excludedTrashedItems: 0,
    });
    assert.ok(
      mounted.inventory.entries.every(
        ({ providerMetadata }) => providerMetadata !== undefined,
      ),
    );
  });
});

function toDriveTree(
  entries: readonly (readonly [string, "directory" | "file"])[],
): Map<string, DriveFile[]> {
  const children = new Map<string, DriveFile[]>();
  for (const [path, kind] of entries) {
    const segments = path.split("/");
    const name = segments.pop() ?? "";
    const parentPath = segments.join("/");
    const parentId = parentPath === "" ? "root-id" : `id:${parentPath}`;
    const list = children.get(parentId) ?? [];
    list.push({
      id: `id:${path}`,
      name,
      mimeType:
        kind === "directory"
          ? "application/vnd.google-apps.folder"
          : "application/octet-stream",
      parents: [parentId],
      modifiedTime: "2026-08-12T00:00:00.000Z",
      ...(kind === "file"
        ? { size: String(Buffer.byteLength(fixtureContent)) }
        : {}),
      trashed: false,
    });
    children.set(parentId, list);
  }
  return children;
}
