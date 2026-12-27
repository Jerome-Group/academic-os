import type { InventoryDiagnostic } from "../conformance/index.js";
import {
  folderMimeType,
  type ListedDriveItem,
} from "./drive-inventory-state.js";
import { listDriveFolder } from "./list-drive-folder.js";
import type {
  DriveFile,
  DriveFilesClient,
  DriveInventoryOptions,
} from "./types.js";

interface FolderToList {
  id: string;
  path: string;
  ancestorIds: string[];
}

export async function listDriveTree(
  rootId: string,
  client: DriveFilesClient,
  options: DriveInventoryOptions,
): Promise<{
  items: ListedDriveItem[];
  diagnostics: InventoryDiagnostic[];
}> {
  const diagnostics: InventoryDiagnostic[] = [];
  const items: ListedDriveItem[] = [];
  const completeListings = new Map<string, readonly DriveFile[]>();
  const folders: FolderToList[] = [{ id: rootId, path: "", ancestorIds: [] }];

  for (let index = 0; index < folders.length; index += 1) {
    const folder = folders[index];
    if (folder === undefined) continue;
    let files = completeListings.get(folder.id);
    if (files === undefined) {
      const diagnosticCount = diagnostics.length;
      files = await listDriveFolder(folder.id, client, options, diagnostics);
      if (diagnostics.length === diagnosticCount) {
        completeListings.set(folder.id, files);
      }
    }
    const ancestorIds = [...folder.ancestorIds, folder.id];
    for (const file of files) {
      if (file.name === undefined || file.id === undefined) {
        diagnostics.push({
          kind: "unavailable-metadata",
          severity: "error",
          evidence: `Drive returned an item under parent ${folder.id} without both id and name.`,
        });
        continue;
      }
      const path =
        folder.path === "" ? file.name : `${folder.path}/${file.name}`;
      items.push({ file, path, ancestorIds });
      if (file.mimeType !== folderMimeType) continue;
      if (ancestorIds.includes(file.id)) {
        diagnostics.push({
          kind: "folder-cycle",
          severity: "error",
          evidence: `Drive folder ${path} repeats ancestor ${file.id}. Skipped its children.`,
        });
        continue;
      }
      folders.push({ id: file.id, path, ancestorIds });
    }
  }
  return { items, diagnostics };
}
