import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type {
  seedMountedModule,
  seedMountedResearchProject,
} from "../../src/mounted/index.js";

type SeedInput =
  | {
      kind: "module";
      config: Parameters<typeof seedMountedModule>[0];
      plan: Parameters<typeof seedMountedModule>[1];
    }
  | {
      kind: "research-project";
      config: Parameters<typeof seedMountedResearchProject>[0];
      plan: Parameters<typeof seedMountedResearchProject>[1];
    };

export async function assertSeedPartialRootIdentity(
  input: SeedInput & { targetRoot: string },
): Promise<void> {
  const execution = promisify(execFile)(process.execPath, [
    "--input-type=module",
    "--eval",
    `
import assert from "node:assert/strict";
import filesystem from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { seedMountedModule, seedMountedResearchProject } from ${JSON.stringify(new URL("../../src/mounted/index.js", import.meta.url).href)};

const { kind, config, plan, targetRoot } = JSON.parse(await text(process.stdin));
await filesystem.mkdir(targetRoot);
const canonicalTarget = await filesystem.realpath(targetRoot);
const originalLstat = filesystem.lstat;
const inode = 9007199254740993n;
filesystem.lstat = async (path, options) => {
  const metadata = await originalLstat(path, options);
  if (String(path) === canonicalTarget) {
    metadata.ino = typeof metadata.ino === "bigint" ? inode : Number(inode);
  }
  return metadata;
};
syncBuiltinESMExports();
try {
  const seed = kind === "module" ? seedMountedModule : seedMountedResearchProject;
  const report = await seed(config, plan, "apply");
  assert.equal(report.outcome, "completed", report.evidence.join("\\n"));
  const journalRoot = join(config.stateRoot, "journals", "seeds");
  const receipts = (await filesystem.readdir(journalRoot)).filter((name) => name.endsWith(".jsonl"));
  assert.equal(receipts.length, 1);
  const receiptPath = join(journalRoot, receipts[0]);
  const receipt = await filesystem.readFile(receiptPath, "utf8");
  const started = JSON.parse(receipt.split("\\n")[0]);
  assert.equal(started.type, "started");
  const rootClaim = started.ownership.publicationDirectories.find(({ path }) => path === "");
  assert.equal(rootClaim?.identity.inode, String(inode));
  const file = plan.operations.find(({ kind }) => kind === "file");
  assert.ok(file);
  const publishedPath = join(targetRoot, file.path);
  const published = await filesystem.readFile(publishedPath);
  assert.deepEqual(published, file.contentsBase64 === undefined
    ? Buffer.from(file.contents ?? "", "utf8")
    : Buffer.from(file.contentsBase64, "base64"));
  const repeated = await seed(config, plan, "apply", { resume: true });
  assert.equal(repeated.outcome, "completed", repeated.evidence.join("\\n"));
  assert.deepEqual(repeated.operations, []);
  assert.deepEqual(await filesystem.readFile(publishedPath), published);
  assert.equal(await filesystem.readFile(receiptPath, "utf8"), receipt);
} finally {
  filesystem.lstat = originalLstat;
  syncBuiltinESMExports();
}
`,
  ]);
  execution.child.stdin?.end(JSON.stringify(input));
  await execution;
}
