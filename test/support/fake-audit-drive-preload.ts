import childProcess from "node:child_process";
import { realpath } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { promisify } from "node:util";
import { GoogleAuth } from "google-auth-library";

const originalExec = promisify(childProcess.execFile);
const configuredPlaceholder = process.env.ACADEMIC_OS_FAKE_AUDIT_PLACEHOLDER;
const placeholder =
  configuredPlaceholder === undefined
    ? undefined
    : await realpath(configuredPlaceholder);
const execFile = childProcess.execFile.bind(childProcess);
Object.defineProperty(execFile, promisify.custom, {
  value: async (file: string, arguments_: string[]) => {
    if (file === "/usr/bin/find" && placeholder !== undefined) {
      const [, root] = arguments_;
      if (
        root === placeholder ||
        (root !== undefined &&
          !arguments_.includes("-prune") &&
          placeholder.startsWith(`${root}/`))
      )
        return { stdout: `${placeholder}\n`, stderr: "" };
    }
    return originalExec(file, arguments_);
  },
});
Object.defineProperty(childProcess, "execFile", { value: execFile });
syncBuiltinESMExports();

const folders = JSON.parse(
  process.env.ACADEMIC_OS_FAKE_AUDIT_DRIVE_FOLDERS ?? "{}",
) as Record<string, Array<{ id: string; name: string; mimeType: string }>>;
Object.defineProperty(GoogleAuth.prototype, "request", {
  value: async (request: { params: { q: string } }) => {
    const parent = /^'([a-z-]+)' in parents$/u.exec(request.params.q)?.[1];
    if (parent === undefined || !Object.hasOwn(folders, parent)) {
      throw new Error("Unexpected Drive metadata target.");
    }
    return {
      data: {
        files: folders[parent]?.map((entry) => ({
          ...entry,
          parents: [parent],
          trashed: false,
        })),
      },
    };
  },
});
