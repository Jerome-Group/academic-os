import fs from "node:fs/promises";
import { once } from "node:events";
import { syncBuiltinESMExports } from "node:module";

const original = { ...fs };
const trace = process.env.AOS_JOURNAL_TRACE;
const point = process.env.AOS_JOURNAL_POINT;
const mount = process.env.AOS_JOURNAL_MOUNT;
let paused = false;

async function record(kind) {
  if (trace) await original.appendFile(trace, `${kind}\n`);
  if (point || process.env.AOS_JOURNAL_PROGRESS === "1")
    process.send?.({ kind: "progress" });
}

async function pause(candidate) {
  if (paused || candidate !== point) return;
  paused = true;
  process.send?.({ kind: "barrier", point });
  await once(process, "message");
}

fs.readFile = async (path, ...args) => {
  if (String(path).includes("/journals/") && String(path).endsWith(".jsonl")) {
    await record("journal-read");
    await pause("read");
  }
  return await original.readFile(path, ...args);
};
fs.chmod = async (path, ...args) => {
  if (String(path).endsWith(".sqlite")) await pause("bootstrap");
  return await original.chmod(path, ...args);
};
fs.mkdir = async (path, ...args) => {
  if (String(path).includes("/.academic-os-stage-")) {
    await record("staging-write");
    await pause("staging");
  } else if (mount && String(path).startsWith(`${mount}/`)) {
    await record("mounted-write");
    await pause("publication");
  }
  return await original.mkdir(path, ...args);
};
fs.open = async (path, ...args) => {
  const file = await original.open(path, ...args);
  if (!String(path).includes("/journals/") || !String(path).endsWith(".jsonl"))
    return file;
  const writeFile = file.writeFile.bind(file);
  file.writeFile = async (contents, ...options) => {
    await record("journal-write");
    return await writeFile(contents, ...options);
  };
  return file;
};
syncBuiltinESMExports();
