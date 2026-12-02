import { randomUUID } from "node:crypto";

import { GoogleAuth } from "google-auth-library";

import { checkedNextPageToken } from "../provider-page-token.js";

import type {
  RepairDriveOperationInput,
  RepairExecutionDrive,
  RepairJournalEvent,
  RepairOperationResult,
  RepairRelocateInput,
} from "./execute-repair.js";
import {
  inspectRepairContinuation,
  verifyRepairProjection,
} from "./inspect-repair-continuation.js";
import { RepairPlanError, repairDriveInventoryDigest } from "./plan-repair.js";
import {
  MAX_REPAIR_RECOVERY_ANCESTORS,
  type RepairRecoveryDrive,
} from "./recover-repair.js";
import {
  isRepairControlAuthorityDirectory,
  requireLegacyRepairAuthority,
  requireLegacyRepairAuthorityPaths,
} from "./repair-control-authority.js";
import type {
  CompleteRepairInventory,
  RepairInventoryItem,
  RepairPlan,
} from "./types.js";
import { verifyRepairConformance } from "./verify-repair-conformance.js";

export const DRIVE_REPAIR_SCOPE = "https://www.googleapis.com/auth/drive";
const driveFilesUrl = "https://www.googleapis.com/drive/v3/files";
const driveUploadUrl = "https://www.googleapis.com/upload/drive/v3/files";
const folderMimeType = "application/vnd.google-apps.folder";
const fileFields =
  "id,name,mimeType,parents,modifiedTime,size,md5Checksum,trashed,version,appProperties,capabilities(canAddChildren,canCopy,canDownload,canEdit,canListChildren,canMoveItemWithinDrive)";

export interface RepairDriveHttpRequest {
  url: string;
  method: "GET" | "POST" | "PATCH";
  params?: Record<string, string | number | boolean | undefined>;
  data?: unknown;
  headers?: Record<string, string>;
  responseType?: "json" | "arraybuffer";
}

export interface RepairDriveHttpRequester {
  request(request: RepairDriveHttpRequest): Promise<{ data: unknown }>;
}

interface RecoveryDestination {
  moduleRootId: string;
  anchorToParent: readonly string[];
}

interface RecoveryFolder {
  id: string;
  parentIds: string[];
  driveId: string | undefined;
}

export interface GoogleDriveRepairClient
  extends Omit<
      RepairExecutionDrive,
      "verifyContinuation" | "verifyPostcondition"
    >,
    RepairRecoveryDrive {
  requireLegacyAuthority(rootId: string): Promise<void>;
  requireRecoveryDestination(input: RecoveryDestination): Promise<void>;
  relocateItem(
    input: RepairRelocateInput,
    beforeSend?: () => Promise<void>,
  ): Promise<RepairOperationResult>;
  verifyContinuation(
    plan: RepairPlan,
    events: RepairJournalEvent[],
    inventory: CompleteRepairInventory,
  ): Promise<{
    blockers: string[];
    recovered: Array<{
      operationId: string;
      result: RepairOperationResult;
    }>;
  }>;
  verifyPostcondition(
    plan: RepairPlan,
    events: RepairJournalEvent[],
    inventory?: CompleteRepairInventory,
  ): Promise<string[]>;
}

export function createGoogleDriveRepairClient(
  requester: RepairDriveHttpRequester = defaultRequester(),
): GoogleDriveRepairClient {
  const getItem = async (id: string): Promise<RepairInventoryItem> =>
    normalizeItem(
      await requestData(requester, {
        url: `${driveFilesUrl}/${encodeURIComponent(id)}`,
        method: "GET",
        params: { fields: fileFields, supportsAllDrives: true },
      }),
    );
  const getRecoveryFolder = async (id: string): Promise<RecoveryFolder> => {
    const item = asRecord(
      await requestData(requester, {
        url: `${driveFilesUrl}/${encodeURIComponent(id)}`,
        method: "GET",
        params: {
          fields: "id,mimeType,parents,trashed,driveId",
          supportsAllDrives: true,
        },
      }),
    );
    if (
      typeof item.id !== "string" ||
      item.id.trim() === "" ||
      item.mimeType !== folderMimeType ||
      item.trashed === true ||
      (item.parents !== undefined &&
        !(
          Array.isArray(item.parents) &&
          item.parents.every(
            (parent) => typeof parent === "string" && parent.trim() !== "",
          )
        ))
    ) {
      throw new RepairPlanError(
        "Drive recovery destination ancestry is unavailable.",
      );
    }
    return {
      id: item.id,
      parentIds: item.parents ?? [],
      driveId: typeof item.driveId === "string" ? item.driveId : undefined,
    };
  };
  const readBytes = async (item: RepairInventoryItem) => {
    const exportMimeType = exportMimeTypeFor(item.mimeType);
    const data = await requestData(requester, {
      url:
        exportMimeType === undefined
          ? `${driveFilesUrl}/${encodeURIComponent(item.id)}`
          : `${driveFilesUrl}/${encodeURIComponent(item.id)}/export`,
      method: "GET",
      params:
        exportMimeType === undefined
          ? { alt: "media", supportsAllDrives: true }
          : { mimeType: exportMimeType },
      responseType: "arraybuffer",
    });
    return {
      bytes: bytesFromResponse(data),
      ...(exportMimeType === undefined ? {} : { exportMimeType }),
    };
  };
  return {
    inventory: async (rootId) =>
      await inventoryRepairTree(rootId, requester, getItem),
    requireLegacyAuthority: async (rootId) => {
      const root = await getItem(rootId);
      if (root.id !== rootId || root.mimeType !== folderMimeType) {
        throw new RepairPlanError(
          "Repair authority root is not the expected folder.",
        );
      }
      const children = await listRepairChildren(rootId, requester);
      const admin = children.filter(({ name }) =>
        isRepairControlAuthorityDirectory(name),
      );
      const [directory] = admin;
      if (directory === undefined) return;
      if (admin.length !== 1 || !directory.parentIds.includes(rootId)) {
        throw new RepairPlanError("Drive Module Admin location is ambiguous.");
      }
      if (directory.mimeType !== folderMimeType) return;
      const entries = await listRepairChildren(directory.id, requester);
      requireLegacyRepairAuthorityPaths(
        entries.map(({ name }) => `${directory.name}/${name}`),
      );
    },
    requireRecoveryDestination: async (input) =>
      await requireRecoveryDestination(input, getRecoveryFolder),
    createFolder: async (input) =>
      normalizeWriteResult(
        await requestData(requester, {
          url: driveFilesUrl,
          method: "POST",
          params: { fields: fileFields, supportsAllDrives: true },
          data: {
            name: input.name,
            mimeType: folderMimeType,
            parents: [input.parentId],
            appProperties: operationProperties(input),
          },
        }),
      ),
    copyFile: async (input) =>
      normalizeWriteResult(
        await requestData(requester, {
          url: `${driveFilesUrl}/${encodeURIComponent(requiredSourceId(input))}/copy`,
          method: "POST",
          params: { fields: fileFields, supportsAllDrives: true },
          data: {
            name: input.name,
            parents: [input.parentId],
            appProperties: operationProperties(input),
          },
        }),
      ),
    findByOperation: async ({ parentId, changeSetId, operationId }) => {
      const found: RepairOperationResult[] = [];
      let pageToken: string | undefined;
      const seenPageTokens = new Set<string>();
      do {
        const data = asRecord(
          await requestData(requester, {
            url: driveFilesUrl,
            method: "GET",
            params: {
              q: `'${escapeQuery(parentId)}' in parents and appProperties has { key='academicOsChangeSet' and value='${escapeQuery(changeSetId)}' } and appProperties has { key='academicOsOperation' and value='${escapeQuery(operationId)}' }`,
              pageSize: 1000,
              ...(pageToken === undefined ? {} : { pageToken }),
              spaces: "drive",
              supportsAllDrives: true,
              includeItemsFromAllDrives: true,
              fields: `nextPageToken,incompleteSearch,files(${fileFields})`,
            },
          }),
        );
        if (data.incompleteSearch === true || !Array.isArray(data.files)) {
          throw new RepairPlanError("Drive recovery lookup was incomplete.");
        }
        found.push(
          ...data.files.map((value) => {
            const item = normalizeItem(value);
            return {
              itemId: item.id,
              parentId: requiredSingleParent(item),
              name: item.name,
              mimeType: item.mimeType,
              ...(item.md5Checksum === undefined
                ? {}
                : { md5Checksum: item.md5Checksum }),
            };
          }),
        );
        pageToken = checkedNextPageToken(data.nextPageToken, seenPageTokens);
      } while (pageToken !== undefined);
      return found;
    },
    createFile: async (input) => {
      const boundary = `academic-os-${randomUUID()}`;
      const metadata = {
        name: input.name,
        parents: [input.parentId],
        appProperties: operationProperties(input),
      };
      const body = [
        `--${boundary}`,
        "Content-Type: application/json; charset=UTF-8",
        "",
        JSON.stringify(metadata),
        `--${boundary}`,
        `Content-Type: ${input.mimeType}`,
        "",
        input.contents,
        `--${boundary}--`,
        "",
      ].join("\r\n");
      const created = normalizeItem(
        await requestData(requester, {
          url: driveUploadUrl,
          method: "POST",
          params: {
            uploadType: "multipart",
            fields: fileFields,
            supportsAllDrives: true,
          },
          headers: {
            "Content-Type": `multipart/related; boundary=${boundary}`,
          },
          data: body,
        }),
      );
      return {
        itemId: created.id,
        parentId: requiredSingleParent(created),
        name: created.name,
        mimeType: created.mimeType,
        ...(created.md5Checksum === undefined
          ? {}
          : { md5Checksum: created.md5Checksum }),
      };
    },
    relocateItem: async (input, beforeSend) => {
      const current = await getItem(input.sourceId);
      verifyRelocationPreconditions(current, input);
      if (beforeSend !== undefined) await beforeSend();
      const moved = normalizeItem(
        await requestData(requester, {
          url: `${driveFilesUrl}/${encodeURIComponent(input.sourceId)}`,
          method: "PATCH",
          params: {
            addParents: input.parentId,
            removeParents: input.expectedParentIds.join(","),
            fields: fileFields,
            supportsAllDrives: true,
          },
          data: {
            name: input.name,
            appProperties: operationProperties(input),
          },
        }),
      );
      return {
        itemId: moved.id,
        parentId: requiredSingleParent(moved),
        name: moved.name,
        mimeType: moved.mimeType,
        ...(moved.md5Checksum === undefined
          ? {}
          : { md5Checksum: moved.md5Checksum }),
      };
    },
    readBytes,
    verifyContinuation: async (plan, events, inventory) =>
      await inspectRepairContinuation(plan, events, inventory, getItem),
    verifyPostcondition: async (plan, events, observed) => {
      const inventory =
        observed ??
        (await inventoryRepairTree(plan.module.rootId, requester, getItem));
      const blockers = [
        ...(await verifyRepairProjection(plan, events, inventory, getItem)),
        ...(await verifyRepairConformance(plan, inventory, readBytes)),
      ];
      if (blockers.length > 0) return blockers;

      const settled = await inventoryRepairTree(
        plan.module.rootId,
        requester,
        getItem,
      );
      requireLegacyRepairAuthority(settled);
      return repairDriveInventoryDigest(settled) ===
        repairDriveInventoryDigest(inventory)
        ? []
        : [
            "Final Drive inventory changed during repair conformance verification.",
          ];
    },
  };
}

async function requireRecoveryDestination(
  { moduleRootId, anchorToParent }: RecoveryDestination,
  getFolder: (id: string) => Promise<RecoveryFolder>,
): Promise<void> {
  const refuse = () =>
    new RepairPlanError(
      "Drive recovery destination is not at its recorded location outside the Module.",
    );
  const [anchor] = anchorToParent;
  const seen = new Set<string>();
  if (
    anchor === undefined ||
    anchorToParent.length > MAX_REPAIR_RECOVERY_ANCESTORS ||
    new Set(anchorToParent).size !== anchorToParent.length ||
    anchorToParent.includes(moduleRootId)
  )
    throw refuse();

  const observe = async (id: string): Promise<RecoveryFolder> => {
    if (
      id === moduleRootId ||
      seen.has(id) ||
      seen.size >= MAX_REPAIR_RECOVERY_ANCESTORS
    )
      throw refuse();
    seen.add(id);
    const folder = await getFolder(id);
    if (folder.id !== id || folder.parentIds.length > 1) throw refuse();
    return folder;
  };

  let current = await observe(anchor);
  while (current.parentIds.length !== 0) {
    const [parent] = current.parentIds;
    if (parent === undefined) throw refuse();
    current = await observe(parent);
  }
  if (
    current.driveId !== current.id &&
    (await getFolder("root")).id !== current.id
  ) {
    throw refuse();
  }

  let expectedParent = anchor;
  for (const id of anchorToParent.slice(1)) {
    const folder = await observe(id);
    if (folder.parentIds[0] !== expectedParent) throw refuse();
    expectedParent = id;
  }
}

async function inventoryRepairTree(
  rootId: string,
  requester: RepairDriveHttpRequester,
  getItem: (id: string) => Promise<RepairInventoryItem>,
): Promise<CompleteRepairInventory> {
  const root = await getItem(rootId);
  if (root.mimeType !== folderMimeType) {
    throw new RepairPlanError("Repair inventory root is not a folder.");
  }
  const items = [root];
  const folders = [root];
  for (let index = 0; index < folders.length; index += 1) {
    const folder = folders[index];
    if (folder === undefined) continue;
    for (const child of await listRepairChildren(folder.id, requester)) {
      items.push(child);
      if (child.mimeType === folderMimeType) folders.push(child);
    }
  }
  rejectDuplicateIdsAndNames(items);
  return {
    complete: true,
    observedAt: new Date().toISOString(),
    rootId,
    items,
    localArtifacts: [],
  };
}

async function listRepairChildren(
  parentId: string,
  requester: RepairDriveHttpRequester,
): Promise<RepairInventoryItem[]> {
  const children: RepairInventoryItem[] = [];
  const pageTokens = new Set<string>();
  let pageToken: string | undefined;
  do {
    const data = asRecord(
      await requestData(requester, {
        url: driveFilesUrl,
        method: "GET",
        params: {
          q: `'${escapeQuery(parentId)}' in parents`,
          pageSize: 1000,
          ...(pageToken === undefined ? {} : { pageToken }),
          spaces: "drive",
          supportsAllDrives: true,
          includeItemsFromAllDrives: true,
          fields: `nextPageToken,incompleteSearch,files(${fileFields})`,
        },
      }),
    );
    if (data.incompleteSearch === true || !Array.isArray(data.files)) {
      throw new RepairPlanError("Drive returned a partial repair inventory.");
    }
    for (const value of data.files) {
      const item = normalizeItem(value);
      if (asRecord(value).trashed === true) continue;
      children.push(item);
    }
    pageToken = checkedNextPageToken(data.nextPageToken, pageTokens);
  } while (pageToken !== undefined);
  return children;
}

function normalizeItem(value: unknown): RepairInventoryItem {
  const item = asRecord(value);
  const capabilities = asRecord(item.capabilities);
  if (
    typeof item.id !== "string" ||
    typeof item.name !== "string" ||
    typeof item.mimeType !== "string" ||
    !Array.isArray(item.parents) ||
    !item.parents.every((parent) => typeof parent === "string") ||
    typeof item.modifiedTime !== "string" ||
    (typeof item.version !== "string" && typeof item.version !== "number")
  ) {
    throw new RepairPlanError("Drive repair metadata is incomplete.");
  }
  return {
    id: item.id,
    name: item.name,
    mimeType: item.mimeType,
    parentIds: item.parents,
    modifiedTime: item.modifiedTime,
    version: String(item.version),
    ...(typeof item.size === "string" ? { size: item.size } : {}),
    ...(typeof item.md5Checksum === "string"
      ? { md5Checksum: item.md5Checksum }
      : {}),
    capabilities: {
      ...(capabilities.canAddChildren === true ? { canAddChildren: true } : {}),
      ...(capabilities.canCopy === true ? { canCopy: true } : {}),
      ...(capabilities.canDownload === true ? { canDownload: true } : {}),
      ...(capabilities.canEdit === true ? { canEdit: true } : {}),
      ...(capabilities.canListChildren === true
        ? { canListChildren: true }
        : {}),
      ...(capabilities.canMoveItemWithinDrive === true
        ? { canMoveItemWithinDrive: true }
        : {}),
    },
    ...(isStringRecord(item.appProperties)
      ? { appProperties: item.appProperties }
      : {}),
  };
}

function normalizeWriteResult(value: unknown): RepairOperationResult {
  const item = asRecord(value);
  if (
    typeof item.id !== "string" ||
    typeof item.name !== "string" ||
    typeof item.mimeType !== "string"
  ) {
    throw new RepairPlanError(
      "Drive repair write returned incomplete metadata.",
    );
  }
  return {
    itemId: item.id,
    parentId:
      Array.isArray(item.parents) && typeof item.parents[0] === "string"
        ? item.parents[0]
        : "unavailable-during-recovery-copy",
    name: item.name,
    mimeType: item.mimeType,
    ...(typeof item.md5Checksum === "string"
      ? { md5Checksum: item.md5Checksum }
      : {}),
  };
}

function verifyRelocationPreconditions(
  item: RepairInventoryItem,
  input: RepairRelocateInput,
): void {
  if (
    item.modifiedTime !== input.expectedModifiedTime ||
    item.version !== input.expectedVersion ||
    [...item.parentIds].sort().join("\0") !==
      [...input.expectedParentIds].sort().join("\0") ||
    item.capabilities.canEdit !== true ||
    item.capabilities.canMoveItemWithinDrive !== true
  ) {
    throw new RepairPlanError(
      `Drive item ${item.id} changed or cannot be moved safely.`,
    );
  }
}

function operationProperties(
  input: RepairDriveOperationInput,
): Record<string, string> {
  return {
    academicOsChangeSet: input.changeSetId,
    academicOsOperation: input.operationId,
    ...(input.sourceId === undefined
      ? {}
      : { academicOsSource: input.sourceId }),
  };
}

function exportMimeTypeFor(mimeType: string): string | undefined {
  const exports: Record<string, string> = {
    "application/vnd.google-apps.document":
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.google-apps.spreadsheet":
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.google-apps.presentation":
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.google-apps.drawing": "image/png",
  };
  if (
    mimeType.startsWith("application/vnd.google-apps.") &&
    mimeType !== folderMimeType
  ) {
    const exportMimeType = exports[mimeType];
    if (exportMimeType === undefined) {
      throw new RepairPlanError(
        `Unsupported Google-native recovery type: ${mimeType}.`,
      );
    }
    return exportMimeType;
  }
  return undefined;
}

function rejectDuplicateIdsAndNames(items: RepairInventoryItem[]): void {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id))
      throw new RepairPlanError("Drive returned a duplicate item ID.");
    ids.add(item.id);
    const key = `${[...item.parentIds].sort().join(",")}\0${item.name.normalize("NFC").toLocaleLowerCase("en-US")}`;
    if (names.has(key)) {
      throw new RepairPlanError(
        "Drive returned duplicate or case-variant names under one parent.",
      );
    }
    names.add(key);
  }
}

function requiredSingleParent(item: RepairInventoryItem): string {
  if (item.parentIds.length !== 1) {
    throw new RepairPlanError(
      `Drive item ${item.id} lacks one parent after repair.`,
    );
  }
  return item.parentIds[0] as string;
}

function requiredSourceId(input: RepairDriveOperationInput): string {
  if (input.sourceId === undefined || input.sourceId.trim() === "") {
    throw new RepairPlanError("Drive recovery copy requires a source item ID.");
  }
  return input.sourceId;
}

function bytesFromResponse(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new RepairPlanError("Drive byte response was not binary.");
}

function escapeQuery(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

async function requestData(
  requester: RepairDriveHttpRequester,
  request: RepairDriveHttpRequest,
): Promise<unknown> {
  try {
    return (await requester.request(request)).data;
  } catch {
    throw new RepairPlanError(
      "Drive repair request failed without exposing private response data.",
    );
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new RepairPlanError("Drive repair response is not an object.");
  }
  return value as Record<string, unknown>;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((child) => typeof child === "string")
  );
}

function defaultRequester(): RepairDriveHttpRequester {
  const auth = new GoogleAuth({ scopes: [DRIVE_REPAIR_SCOPE] });
  return {
    request: async (request) => {
      const response = await auth.request(
        request as Parameters<typeof auth.request>[0],
      );
      return { data: response.data };
    },
  };
}
