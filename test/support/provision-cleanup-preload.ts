import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

const originalUnlink = fs.unlink;
fs.unlink = async (path) => {
  if (path === process.env.ACADEMIC_OS_FIXTURE_PROVISION_CLEANUP_PATH) {
    throw new Error(
      "Synthetic interruption before removing the create intent.",
    );
  }
  await originalUnlink(path);
};
syncBuiltinESMExports();
