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
            name: "ZZ9999 Source A.pdf",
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
