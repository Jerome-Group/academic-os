import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GoogleAuth } from "google-auth-library";

import {
  createGoogleDriveFilesClient,
  type DriveFile,
  type DriveFilePage,
  type DriveFilesClient,
  type DriveListRequest,
  type DriveMetadataHttpRequest,
  inventoryDriveModule,
} from "../../src/drive/index.js";
import {
  createAuditObservation,
  isAuditObservation,
} from "../../src/observation/index.js";

class SyntheticDriveClient implements DriveFilesClient {
  readonly requests: DriveListRequest[] = [];

  constructor(private readonly pages: Map<string, DriveFilePage | Error>) {}

  async listFiles(request: DriveListRequest): Promise<DriveFilePage> {
    this.requests.push(request);
    const key = `${request.parentId}:${request.pageToken ?? "first"}`;
    const result = this.pages.get(key) ?? { files: [] };
    if (result instanceof Error) throw result;
    return result;
  }
}

const folder = (id: string, name: string): DriveFile => ({
  id,
  name,
  mimeType: "application/vnd.google-apps.folder",
});

const shortcut = (id: string, name: string, targetId: string): DriveFile => ({
  id,
  name,
  mimeType: "application/vnd.google-apps.shortcut",
  shortcutDetails: { targetId },
});

describe("Drive API inventory", () => {
  it("exposes a GET-only metadata client", async () => {
    const requests: DriveMetadataHttpRequest[] = [];
    const client = createGoogleDriveFilesClient({
      request: async (request) => {
        requests.push(request);
        return { data: { files: [] } };
      },
    });

    await client.listFiles({ parentId: "folder'id", pageToken: "next" });

    assert.equal(requests.length, 1);
    const [request] = requests;
    assert.ok(request);
    const { fields, ...params } = request.params;
    assert.deepEqual(
      { ...request, params },
      {
        url: "https://www.googleapis.com/drive/v3/files",
        method: "GET",
        params: {
          q: "'folder\\'id' in parents",
          pageToken: "next",
          pageSize: 1000,
          spaces: "drive",
          supportsAllDrives: true,
          includeItemsFromAllDrives: true,
        },
      },
    );
    const shortcutFields = /shortcutDetails\(([^()]*)\)/u.exec(fields)?.[1];
    assert.ok(shortcutFields, fields);
    const withoutShortcut = fields.replace(
      `shortcutDetails(${shortcutFields})`,
      "shortcutDetails",
    );
    const fileFields = /files\(([^()]*)\)/u.exec(withoutShortcut)?.[1];
    assert.ok(fileFields, fields);
    assert.deepEqual(
      withoutShortcut
        .replace(`files(${fileFields})`, "files")
        .split(",")
        .sort(),
      ["files", "incompleteSearch", "nextPageToken"],
    );
    assert.deepEqual(fileFields.split(",").sort(), [
      "id",
      "md5Checksum",
      "mimeType",
      "modifiedTime",
      "name",
      "parents",
      "shortcutDetails",
      "size",
      "trashed",
    ]);
    assert.deepEqual(shortcutFields.split(",").sort(), [
      "targetId",
      "targetMimeType",
    ]);
    assert.deepEqual(Object.keys(client), ["listFiles"]);
  });

  it("redacts private API responses from failures", async () => {
    const client = createGoogleDriveFilesClient({
      request: async () => {
        throw {
          response: {
            status: 403,
            data: {
              privateName: "do-not-leak",
              error: { errors: [{ reason: "rateLimitExceeded" }] },
            },
          },
        };
      },
    });

    await assert.rejects(
      client.listFiles({ parentId: "module-root" }),
      (error) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message, "Drive metadata request failed.");
        assert.equal("status" in error ? error.status : undefined, 403);
        assert.equal(
          "reason" in error ? error.reason : undefined,
          "rateLimitExceeded",
        );
        assert.doesNotMatch(String(error), /do-not-leak/u);
        return true;
      },
    );
  });

  it("uses metadata-only authorization on the default request boundary", async (t) => {
    let authorizationScopes: unknown;
    const request = t.mock.method(
      GoogleAuth.prototype,
      "request",
      async function (this: GoogleAuth) {
        authorizationScopes = Reflect.get(this, "scopes");
        return { data: { files: [] } };
      },
    );
    assert.deepEqual(
      await createGoogleDriveFilesClient().listFiles({ parentId: "root" }),
      { files: [] },
    );
    assert.equal(request.mock.callCount(), 1);
    assert.deepEqual(authorizationScopes, [
      "https://www.googleapis.com/auth/drive.metadata.readonly",
    ]);
  });

  it("normalizes every listing page", async () => {
    const client = new SyntheticDriveClient(
      new Map<string, DriveFilePage | Error>([
        [
          "module-root:first",
          {
            files: [
              {
                id: "admin-id",
                name: "00 Module Admin",
                mimeType: "application/vnd.google-apps.folder",
                parents: ["module-root"],
                modifiedTime: "2026-08-12T01:00:00.000Z",
                trashed: false,
              },
            ],
            nextPageToken: "page-2",
          },
        ],
        [
          "module-root:page-2",
          {
            files: [
              {
                id: "notes-id",
                name: "notes.pdf",
                mimeType: "application/pdf",
                parents: ["module-root"],
                modifiedTime: "2026-08-12T02:00:00.000Z",
                size: "42",
                md5Checksum: "abc123",
                trashed: true,
              },
              {
                id: "shortcut-id",
                name: "Admin shortcut",
                mimeType: "application/vnd.google-apps.shortcut",
                parents: ["module-root"],
                shortcutDetails: {
                  targetId: "admin-id",
                  targetMimeType: "application/vnd.google-apps.folder",
                },
                trashed: false,
              },
            ],
          },
        ],
        ["admin-id:first", { files: [] }],
      ]),
    );

    const inventory = await inventoryDriveModule(
      { moduleCode: "MH2100", moduleFolderId: "module-root" },
      client,
    );

    assert.deepEqual(
      client.requests.map(({ parentId, pageToken }) => [parentId, pageToken]),
      [
        ["module-root", undefined],
        ["module-root", "page-2"],
        ["admin-id", undefined],
      ],
    );
    assert.equal(inventory.provenance.source, "drive-api");
    assert.equal(inventory.provenance.completeness, "complete");
    assert.deepEqual(inventory.provenance.diagnostics, []);
    assert.deepEqual(
      inventory.entries.map(({ path, kind }) => [path, kind]),
      [
        ["00 Module Admin", "directory"],
        ["Admin shortcut", "symlink"],
      ],
    );
    assert.equal(inventory.provenance.excludedTrashedItems, 1);
    const file = inventory.excludedEntries?.find(
      ({ path }) => path === "notes.pdf",
    );
    assert.deepEqual(file?.providerMetadata, {
      itemId: { availability: "observed", value: "notes-id" },
      parentIds: { availability: "observed", value: ["module-root"] },
      checksum: {
        availability: "observed",
        value: { algorithm: "md5", value: "abc123" },
      },
      shortcutTarget: { availability: "not-applicable" },
      trashed: { availability: "observed", value: true },
      modifiedAt: {
        availability: "observed",
        value: "2026-08-12T02:00:00.000Z",
      },
      size: { availability: "observed", value: 42 },
    });
    const shortcut = inventory.entries.find(
      ({ path }) => path === "Admin shortcut",
    );
    assert.deepEqual(shortcut?.providerMetadata?.shortcutTarget, {
      availability: "observed",
      value: {
        itemId: "admin-id",
        mimeType: {
          availability: "observed",
          value: "application/vnd.google-apps.folder",
        },
      },
    });
  });

  it("bounds duplicate names, shortcut cycles, and unavailable metadata", async () => {
    const client = new SyntheticDriveClient(
      new Map<string, DriveFilePage | Error>([
        [
          "module-root:first",
          {
            files: [
              {
                id: "shortcut-a",
                name: "Same name",
                mimeType: "application/vnd.google-apps.shortcut",
                parents: ["module-root"],
                shortcutDetails: { targetId: "shortcut-b" },
                trashed: false,
              },
              {
                id: "shortcut-b",
                name: "Same name",
                mimeType: "application/vnd.google-apps.shortcut",
                parents: ["module-root"],
                shortcutDetails: { targetId: "shortcut-a" },
              },
            ],
          },
        ],
      ]),
    );

    const inventory = await inventoryDriveModule(
      { moduleCode: "MH2100", moduleFolderId: "module-root" },
      client,
    );

    assert.equal(inventory.provenance.completeness, "partial");
    assert.deepEqual(
      inventory.provenance.diagnostics.map(({ kind }) => kind),
      ["duplicate-visible-name", "shortcut-cycle"],
    );
    assert.match(
      inventory.provenance.diagnostics[0]?.evidence ?? "",
      /2 items/u,
    );
    const missing = inventory.entries.find(
      ({ providerMetadata }) =>
        providerMetadata?.itemId.availability === "observed" &&
        providerMetadata.itemId.value === "shortcut-b",
    );
    assert.deepEqual(missing?.providerMetadata?.modifiedAt, {
      availability: "unavailable",
      reason: "Drive did not return modifiedTime.",
    });
    assert.deepEqual(missing?.providerMetadata?.trashed, {
      availability: "unavailable",
      reason: "Drive did not return trashed state.",
    });
    assert.deepEqual(missing?.providerMetadata?.shortcutTarget, {
      availability: "observed",
      value: {
        itemId: "shortcut-a",
        mimeType: {
          availability: "unavailable",
          reason: "Drive did not return shortcutDetails.targetMimeType.",
        },
      },
    });
    const observation = createAuditObservation({
      target: {
        moduleCode: "MH2100",
        semester: "Y2S1",
        identity: "module-root",
      },
      inventory,
      findings: [],
      observedAt: "2026-08-12T00:00:00.000Z",
      contractVersion: 5,
    });
    assert.equal(isAuditObservation(observation), true);
    assert.deepEqual(observation.metadataAvailability, {
      contentChecksums: "entry-specific",
      reason:
        "Each Drive inventory entry records whether a provider checksum was observed.",
    });
  });

  it("stops a repeated ancestor while retaining both valid paths and trash evidence", async () => {
    const pages = new Map<string, DriveFilePage>([
      [
        "module-root",
        { files: [folder("left", "Left"), folder("right", "Right")] },
      ],
      ["left", { files: [folder("shared", "Shared")] }],
      ["right", { files: [folder("shared", "Shared")] }],
      [
        "shared",
        {
          files: [
            folder("module-root", "Back"),
            { id: "notes", name: "Notes.pdf", mimeType: "application/pdf" },
            {
              id: "trash",
              name: "Trash.pdf",
              mimeType: "application/pdf",
              trashed: true,
            },
          ],
        },
      ],
    ]);
    const requests: string[] = [];
    const inventory = await inventoryDriveModule(
      { moduleCode: "MH2100", moduleFolderId: "module-root" },
      {
        async listFiles({ parentId }) {
          requests.push(parentId);
          return requests.length <= pages.size + 1
            ? (pages.get(parentId) ?? {})
            : {};
        },
      },
    );

    assert.equal(inventory.provenance.completeness, "partial");
    assert.deepEqual(requests, ["module-root", "left", "right", "shared"]);
    assert.deepEqual(
      inventory.provenance.diagnostics,
      ["Left", "Right"].map((side) => ({
        kind: "folder-cycle",
        severity: "error",
        evidence: `Drive folder ${side}/Shared/Back repeats ancestor module-root. Skipped its children.`,
      })),
    );
    assert.deepEqual(
      inventory.entries.map(({ path }) => path),
      [
        "Left",
        "Left/Shared",
        "Left/Shared/Back",
        "Left/Shared/Notes.pdf",
        "Right",
        "Right/Shared",
        "Right/Shared/Back",
        "Right/Shared/Notes.pdf",
      ],
    );
    assert.deepEqual(
      inventory.excludedEntries?.map(({ path }) => path),
      ["Left/Shared/Trash.pdf", "Right/Shared/Trash.pdf"],
    );
    assert.equal(inventory.provenance.excludedTrashedItems, 2);
    assert.equal(
      isAuditObservation(
        createAuditObservation({
          target: {
            moduleCode: "MH2100",
            semester: "Y2S1",
            identity: "module-root",
          },
          inventory,
          findings: [],
          observedAt: "2026-08-12T00:00:00.000Z",
          contractVersion: 10,
        }),
      ),
      true,
    );
  });

  it("refetches partial pagination and reuses complete listings only within one inventory", async () => {
    const target = { moduleCode: "MH2100", moduleFolderId: "module-root" };
    const requests: DriveListRequest[] = [];
    const waits: number[] = [];
    let remainingFailures = 2;
    let secondPageName = "Notes.pdf";
    const client: DriveFilesClient = {
      async listFiles(request) {
        requests.push(request);
        if (request.parentId === target.moduleFolderId) {
          return {
            files: ["First", "Second", "Third"].map((name) =>
              folder("shared", name),
            ),
          };
        }
        if (request.pageToken === undefined) {
          return {
            files: [{ id: "intro", name: "Intro.pdf" }],
            nextPageToken: "next",
          };
        }
        if (remainingFailures > 0) {
          remainingFailures -= 1;
          throw Object.assign(new Error("Busy"), { status: 429 });
        }
        return { files: [{ id: "notes", name: secondPageName }] };
      },
    };
    const firstPage = { parentId: "shared" };
    const nextPage = { parentId: "shared", pageToken: "next" };
    const options = {
      maximumAttempts: 2,
      async wait(milliseconds: number) {
        waits.push(milliseconds);
      },
    };

    const firstInventory = await inventoryDriveModule(target, client, options);
    assert.deepEqual(requests, [
      { parentId: "module-root" },
      firstPage,
      nextPage,
      nextPage,
      firstPage,
      nextPage,
    ]);
    assert.deepEqual(waits, [100]);
    assert.equal(firstInventory.provenance.completeness, "partial");
    assert.deepEqual(
      firstInventory.provenance.diagnostics.map(({ kind }) => kind),
      ["rate-limit"],
    );
    assert.deepEqual(
      firstInventory.entries.map(({ path }) => path),
      [
        "First",
        "First/Intro.pdf",
        "Second",
        "Second/Intro.pdf",
        "Second/Notes.pdf",
        "Third",
        "Third/Intro.pdf",
        "Third/Notes.pdf",
      ],
    );

    requests.length = 0;
    secondPageName = "Updated.pdf";
    const newInventory = await inventoryDriveModule(target, client, options);
    assert.deepEqual(requests, [
      { parentId: "module-root" },
      firstPage,
      nextPage,
    ]);
    assert.equal(newInventory.provenance.completeness, "complete");
    assert.deepEqual(newInventory.provenance.diagnostics, []);
    assert.deepEqual(
      newInventory.entries.map(({ path }) => path),
      [
        "First",
        "First/Intro.pdf",
        "First/Updated.pdf",
        "Second",
        "Second/Intro.pdf",
        "Second/Updated.pdf",
        "Third",
        "Third/Intro.pdf",
        "Third/Updated.pdf",
      ],
    );
  });

  it("reports each shortcut loop once at a stable member and retains per-path ancestor diagnostics", async () => {
    const files = [
      shortcut("entry-1", "A lead-in", "entry-2"),
      shortcut("entry-2", "B lead-in", "loop-z"),
      shortcut("entry-3", "C lead-in", "loop-a"),
      shortcut("loop-z", "Loop Z", "loop-a"),
      shortcut("loop-a", "Loop A", "loop-z"),
      shortcut("self", "Self loop", "self"),
      shortcut("external", "External target", "unlisted-id"),
      shortcut("ancestor", "Root shortcut", "module-root"),
      {
        id: "nested",
        name: "Nested",
        mimeType: "application/vnd.google-apps.folder",
      },
    ];
    for (const rootFiles of [files, [...files].reverse()]) {
      const client = new SyntheticDriveClient(
        new Map([
          ["module-root:first", { files: rootFiles }],
          [
            "nested:first",
            { files: [shortcut("ancestor", "Root shortcut", "module-root")] },
          ],
        ]),
      );
      const inventory = await inventoryDriveModule(
        { moduleCode: "MH2100", moduleFolderId: "module-root" },
        client,
      );

      assert.equal(inventory.provenance.completeness, "partial");
      assert.deepEqual(
        inventory.provenance.diagnostics,
        ["Loop A", "Nested/Root shortcut", "Root shortcut", "Self loop"].map(
          (path) => ({
            kind: "shortcut-cycle",
            severity: "error",
            evidence: `Drive shortcut relationships form a cycle reachable from ${path}.`,
          }),
        ),
      );
    }
  });

  it("rejects conflicting targets for one shortcut in either listing order", async () => {
    const visible = [
      shortcut("a", "First", "b"),
      shortcut("a", "Alias", "external"),
      shortcut("b", "Second", "a"),
    ];
    for (const files of [visible, [...visible].reverse()]) {
      const result = await inventoryDriveModule(
        { moduleCode: "MH2100", moduleFolderId: "root" },
        new SyntheticDriveClient(new Map([["root:first", { files }]])),
      );
      assert.equal(result.provenance.completeness, "partial");
      assert.deepEqual(result.provenance.diagnostics, [
        {
          kind: "unavailable-metadata",
          severity: "error",
          evidence: "Drive returned conflicting targets for shortcut Alias.",
        },
      ]);
      assert.equal(result.entries.length, 3);
    }
  });

  it("retains trashed evidence without treating it as visible", async () => {
    const client = new SyntheticDriveClient(
      new Map<string, DriveFilePage | Error>([
        [
          "module-root:first",
          {
            files: [
              {
                id: "live-id",
                name: "same.pdf",
                mimeType: "application/pdf",
                parents: ["module-root"],
                trashed: false,
              },
              {
                id: "trashed-id",
                name: "same.pdf",
                mimeType: "application/pdf",
                parents: ["module-root"],
                trashed: true,
              },
            ],
          },
        ],
      ]),
    );

    const inventory = await inventoryDriveModule(
      { moduleCode: "MH2100", moduleFolderId: "module-root" },
      client,
    );

    assert.equal(inventory.provenance.completeness, "complete");
    assert.equal(inventory.entries.length, 1);
    assert.equal(inventory.excludedEntries?.length, 1);
    assert.equal(inventory.provenance.excludedTrashedItems, 1);
  });

  it("returns bounded evidence after a paginated rate limit", async () => {
    const rateLimit = Object.assign(new Error("private response omitted"), {
      status: 429,
      reason: "rateLimitExceeded",
    });
    const client = new SyntheticDriveClient(
      new Map<string, DriveFilePage | Error>([
        ["module-root:first", { files: [], nextPageToken: "page-2" }],
        ["module-root:page-2", rateLimit],
      ]),
    );

    const inventory = await inventoryDriveModule(
      { moduleCode: "MH2100", moduleFolderId: "module-root" },
      client,
      { maximumAttempts: 2, wait: async () => undefined },
    );

    assert.equal(client.requests.length, 3);
    assert.equal(inventory.provenance.completeness, "partial");
    assert.deepEqual(inventory.provenance.diagnostics, [
      {
        kind: "rate-limit",
        severity: "error",
        evidence:
          "Drive listing stopped at parent module-root after page 1; status 429, reason rateLimitExceeded, 2 attempts.",
      },
    ]);
  });

  it("retries user rate limits as rate-limit evidence", async () => {
    const userRateLimit = Object.assign(new Error("private response omitted"), {
      status: 403,
      reason: "userRateLimitExceeded",
    });
    const client = new SyntheticDriveClient(
      new Map<string, DriveFilePage | Error>([
        ["module-root:first", userRateLimit],
      ]),
    );

    const inventory = await inventoryDriveModule(
      { moduleCode: "MH2100", moduleFolderId: "module-root" },
      client,
      { maximumAttempts: 2, wait: async () => undefined },
    );

    assert.equal(client.requests.length, 2);
    assert.equal(inventory.provenance.diagnostics[0]?.kind, "rate-limit");
  });

  it("stops incomplete and malformed Drive pages without exposing the cursor", async () => {
    for (const page of [
      { incompleteSearch: true, nextPageToken: "private-cursor" },
      { nextPageToken: "" },
      JSON.parse('{"nextPageToken":42}') as DriveFilePage,
      JSON.parse('{"nextPageToken":null}') as DriveFilePage,
    ]) {
      const client = new SyntheticDriveClient(new Map([["root:first", page]]));
      const { provenance } = await inventoryDriveModule(
        { moduleCode: "MH2100", moduleFolderId: "root" },
        client,
      );
      assert.equal(provenance.completeness, "partial");
      assert.equal(provenance.diagnostics[0]?.kind, "pagination-failure");
      assert.equal(client.requests.length, 1);
      assert.doesNotMatch(JSON.stringify(provenance), /private-cursor/u);
    }
  });

  it("stops a repeated pagination token", async () => {
    const client = new SyntheticDriveClient(
      new Map<string, DriveFilePage | Error>([
        ["module-root:first", { files: [], nextPageToken: "repeat" }],
        ["module-root:repeat", { files: [], nextPageToken: "repeat" }],
      ]),
    );

    const inventory = await inventoryDriveModule(
      { moduleCode: "MH2100", moduleFolderId: "module-root" },
      client,
    );

    assert.equal(client.requests.length, 2);
    assert.deepEqual(inventory.provenance.diagnostics, [
      {
        kind: "pagination-failure",
        severity: "error",
        evidence:
          "Drive returned an invalid or repeated pagination token for parent module-root after page 2.",
      },
    ]);
  });
});
