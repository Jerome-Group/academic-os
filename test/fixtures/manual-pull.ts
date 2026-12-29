import { randomUUID } from "node:crypto";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { sha256 } from "../../src/checksum.js";
import { runCli } from "../support/run-cli.js";

const root = homedir(),
  directory = join(root, "State");
const read = (path: string) => readFile(path, "utf8");
const [command, key] = process.argv.slice(2);
const source = await read(join(directory, "courses.json"));
const courses = JSON.parse(source).courses as {
  key: string;
  destination: string;
  enabled: boolean;
}[];
const course = courses.find((c) => c.key === key);
if (command !== "pull" || !key || key === "all" || !course?.enabled)
  throw new Error("Unexpected scope.");
await appendFile(join(root, "calls"), `${key}\n`);
const mode = await read(join(root, "mode"));
if (mode === "busy") process.exit(75);
const syncFile = join(course.destination, "Sync status.json");
const manifestFile = join(course.destination, "Source manifest.json");
const sync = JSON.parse(await read(syncFile));
const attemptId = randomUUID();
const stamp = new Date().toISOString();
const manifest = JSON.parse(await read(manifestFile));
const updated = JSON.stringify({ ...manifest, attemptId });
await writeFile(manifestFile, updated);
const empty = sync.status === "partial";
await writeFile(
  syncFile,
  JSON.stringify({
    ...sync,
    ...(empty ? { unread: [], counts: { ...sync.counts, failures: 1 } } : {}),
    attemptId,
    startedAt: stamp,
    finishedAt: stamp,
    lastSuccessfulAt: empty ? null : stamp,
    manifestSha256: sha256(updated),
  }),
);
const report = join(directory, `Last filing ${sync.siteId}.json`);
const result = await runCli(
  "imports",
  "file",
  "--config",
  join(root, "config.json"),
  "--site",
  key,
  "--json",
);
if (result.exitCode !== 0 && result.exitCode !== 2)
  throw new Error(result.stderr);
const filed = JSON.parse(result.stdout);
if (
  (mode === "lesson-edit" || mode === "attachment-edit") &&
  filed.galleries[0]?.changed
) {
  const lesson = filed.galleries[0].files[0];
  const file =
    mode === "lesson-edit"
      ? lesson
      : lesson.replace(/\/([^/]+)\.md$/u, "/assets/$1.txt");
  await writeFile(
    join(root, "Drive/Modules/Y2S1/MH2100", file),
    "Local revision",
  );
}
const ok = result.exitCode === 0;
if (mode === "tamper" && filed.modules[0]?.placed[0])
  await writeFile(
    join(root, "Drive/Modules/Y2S1/MH2100", filed.modules[0].placed[0]),
    "Edited copy",
  );
if (mode === "mismatch") filed.imports.sites[0].siteId = sha256("another");
if (mode === "preview") filed.preview = true;
await writeFile(report, JSON.stringify(filed));
const response = {
  ok,
  status: ok ? "complete" : "partial",
  attemptId,
  acquisition: sync.status,
  results: [
    {
      key,
      status: sync.status,
      access: mode === "login" ? "login" : empty ? "empty" : "open",
    },
  ],
  elapsedMs: { acquisition: 20, filing: 30, index: 10 },
  filing: { status: ok ? "complete" : "gaps", report },
};
const save = {
  ...response,
  config: sha256(source),
  key,
  current: null,
  finishedAt: stamp,
};
if (mode === "stale") save.finishedAt = "2020-01-01T00:00:00.000Z";
await writeFile(join(directory, "Manual import.json"), JSON.stringify(save));
process.stdout.write(JSON.stringify(response));
process.exitCode = ok ? 0 : 1;
