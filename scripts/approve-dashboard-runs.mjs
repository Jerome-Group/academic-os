import { realpath, writeFile } from "node:fs/promises";
import { sha256 } from "../dist/src/checksum.js";
import {
  approvalPath,
  authorized,
  candidates,
} from "../dist/src/dashboard/selection.js";

const [flag, input, approve, expected, ...extra] = process.argv.slice(2);
if (
  flag !== "--config" ||
  !input ||
  extra.length ||
  (approve !== undefined && (approve !== "--approve" || !expected))
)
  throw new Error("Use --config <path> [--approve <preview digest>].");
const path = await realpath(input);
const plan = await candidates(path);
const digest = sha256(plan.approval);
if (expected !== undefined) {
  if (expected !== digest)
    throw new Error("Preview the current sites and launchers first.");
  await writeFile(approvalPath(path), plan.approval, {
    flag: "wx",
    mode: 0o600,
  });
  await authorized(path);
}
process.stdout.write(
  `${JSON.stringify({ schemaVersion: 1, status: expected ? "enabled" : "preview", digest, sites: plan.sites.map(({ name, role }) => ({ name, role })) })}\n`,
);
