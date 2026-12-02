import { appendFile } from "node:fs/promises";
import { GoogleAuth } from "google-auth-library";

interface RequestOptions {
  url?: string;
  method?: string;
  params?: Record<string, unknown>;
}

const prototype = GoogleAuth.prototype as unknown as {
  request(options: RequestOptions): Promise<{ data: unknown }>;
};

const recoveryAuthorityName = process.env.AOS_REPAIR_AUTHORITY_AFTER_LOOKUP;
const recoveryParentMoves = process.env.AOS_REPAIR_MOVE_BACKUP_PARENT === "1";
const changeSet = "11111111-1111-4111-8111-111111111111";
let backupParentMoved = false;

function folder(id: string, name: string, parents: string[]) {
  return {
    id,
    name,
    parents,
    mimeType: "application/vnd.google-apps.folder",
    modifiedTime: "2026-08-12T11:00:00.000Z",
    version: "1",
    capabilities: {},
  };
}

function backupMaterials() {
  return backupParentMoved
    ? folder("backup-materials", "00 Module Admin", ["module-id"])
    : folder("backup-materials", "001 Source Material", ["backup-module"]);
}

let authorityPublished = false;
prototype.request = async ({ url, method, params }) => {
  if (process.env.AOS_REPAIR_RECOVERY_TRACE) {
    await appendFile(
      process.env.AOS_REPAIR_RECOVERY_TRACE,
      `${JSON.stringify({ method, query: params?.q, url })}\n`,
    );
  }
  if (process.env.AOS_REPAIR_REQUEST_TRACE)
    await appendFile(process.env.AOS_REPAIR_REQUEST_TRACE, `${url}\n`);
  if (url?.endsWith("/module-id")) {
    return {
      data: {
        id: "module-id",
        name: "ZZ9999",
        mimeType: "application/vnd.google-apps.folder",
        parents: ["semester-id"],
        modifiedTime: "2026-08-12T11:00:00.000Z",
        version: "1",
        capabilities: {
          canAddChildren: true,
          canListChildren: true,
          canMoveItemWithinDrive: true,
        },
      },
    };
  }
  const query = String(params?.q ?? "");
  if (recoveryParentMoves) {
    if (url?.endsWith("/root") || url?.endsWith("/my-drive-root"))
      return { data: folder("my-drive-root", "My Drive", []) };
    if (url?.endsWith("/recovery-root"))
      return { data: folder("recovery-root", "Recovery", ["my-drive-root"]) };
    if (url?.endsWith("/recovery-change-set"))
      return {
        data: folder("recovery-change-set", changeSet, ["recovery-root"]),
      };
    if (url?.endsWith("/backup-module"))
      return {
        data: folder("backup-module", "ZZ9999", ["recovery-change-set"]),
      };
    if (url?.endsWith("/backup-materials")) return { data: backupMaterials() };

    if (query.includes("create-recovery-change-set"))
      return {
        data: {
          files: [folder("recovery-change-set", changeSet, ["recovery-root"])],
        },
      };
    if (query.includes("value='recovery:module-id'"))
      return {
        data: {
          files: [folder("backup-module", "ZZ9999", ["recovery-change-set"])],
        },
      };
    if (query.includes("value='recovery:legacy-materials-id'"))
      return { data: { files: [backupMaterials()] } };
    if (query.includes("value='recovery:source-id'")) {
      backupParentMoved = true;
      return { data: { files: [] } };
    }
    if (query.includes("'backup-materials' in parents") && backupParentMoved)
      return { data: { files: [] } };
  }
  if (
    query.includes("academicOsOperation") &&
    recoveryAuthorityName !== undefined
  ) {
    authorityPublished = true;
    return { data: { files: [] } };
  }
  if (query.includes("'authority-admin-id' in parents") && authorityPublished) {
    return {
      data: {
        files: [
          {
            id: "authority-id",
            name: recoveryAuthorityName,
            mimeType: "application/json",
            parents: ["authority-admin-id"],
            modifiedTime: "2026-08-12T11:00:00.000Z",
            version: "1",
            capabilities: {},
          },
        ],
      },
    };
  }
  if (query.includes("'module-id' in parents")) {
    return {
      data: {
        files: [
          ...(backupParentMoved ? [backupMaterials()] : []),
          ...(authorityPublished
            ? [
                {
                  id: "authority-admin-id",
                  name: "00 Module Admin",
                  mimeType: "application/vnd.google-apps.folder",
                  parents: ["module-id"],
                  modifiedTime: "2026-08-12T11:00:00.000Z",
                  version: "1",
                  capabilities: {},
                },
              ]
            : []),
          {
            id: "legacy-materials-id",
            name: "001 Source Material",
            mimeType: "application/vnd.google-apps.folder",
            parents: ["module-id"],
            modifiedTime: "2026-08-12T11:00:00.000Z",
            version: "2",
            capabilities: {
              canAddChildren: true,
              canListChildren: true,
              canMoveItemWithinDrive: true,
            },
          },
        ],
      },
    };
  }
  if (query.includes("'legacy-materials-id' in parents")) {
    return {
      data: {
        files: [
          {
            id: "source-id",
            name: recoveryParentMoves
              ? "01 Module Records.json"
              : "ZZ9999 Source A.pdf",
            mimeType: "application/pdf",
            parents: ["legacy-materials-id"],
            modifiedTime: "2025-08-14T08:00:00.000Z",
            version: "7",
            size: "42",
            md5Checksum: "0123456789abcdef0123456789abcdef",
            capabilities: {
              canCopy: true,
              canDownload: true,
              canEdit: true,
              canMoveItemWithinDrive: true,
            },
          },
        ],
      },
    };
  }
  throw new Error(`Unexpected synthetic Drive request: ${url}.`);
};
