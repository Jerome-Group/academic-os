import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  link,
  lstat,
  mkdtemp,
  open,
  opendir,
  realpath,
  rename,
  unlink,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, join, normalize } from "node:path";

const mac = process.platform === "darwin";
const readFlags =
  constants.O_RDONLY |
  constants.O_NONBLOCK |
  (mac ? 0x20000000 : constants.O_NOFOLLOW); // Darwin O_NOFOLLOW_ANY
const ordinaryLimit = 128 * 1024 * 1024;
const controlLimit = 8 * 1024 * 1024;
const requestLimit = 64 * 1024;
const quietMs = 2_000;
const maxEntries = 4096;
const maxCandidates = 64;
const moduleAreas = [
  "10 Lectures",
  "20 Tutorials",
  "30 Revision",
  "40 Past Papers",
];
const researchAreas = ["10 Learning", "20 Exercises"];
const downloading = /\.(?:crdownload|download|part|partial|tmp|icloud)$/iu;
const digest = /^[a-f\d]{64}$/u;
const identity = /^\d+:\d+:-?\d+$/u;
const textTypes = new Set([".txt", ".md", ".tex"]);
const headerChecks = new Map([
  [".pdf", (b) => b.subarray(0, 5).toString("latin1") === "%PDF-"],
  [
    ".png",
    (b) => b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
  ],
  [".gif", (b) => /^GIF8[79]a$/u.test(b.subarray(0, 6).toString("latin1"))],
  [".jpeg", (b) => b.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))],
  [
    ".webp",
    (b) =>
      b.subarray(0, 4).toString("latin1") === "RIFF" &&
      b.subarray(8, 12).toString("latin1") === "WEBP",
  ],
  [
    ".tiff",
    (b) => ["49492a00", "4d4d002a"].includes(b.subarray(0, 4).toString("hex")),
  ],
  [
    ".heic",
    (b) =>
      b.subarray(4, 8).toString("latin1") === "ftyp" &&
      /^(?:heic|heix|hevc|hevx|mif1)$/u.test(
        b.subarray(8, 12).toString("latin1"),
      ),
  ],
]);
const extensions = new Map([
  [".jpg", ".jpeg"],
  [".tif", ".tiff"],
]);

class Pending extends Error {
  constructor(code, message, recoveryPath) {
    super(message);
    this.code = code;
    this.recoveryPath = recoveryPath;
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function fields(value, required, optional = []) {
  expect(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      required.every((key) => Object.hasOwn(value, key)) &&
      Object.keys(value).every(
        (key) => required.includes(key) || optional.includes(key),
      ),
    "Unexpected attempt request fields.",
  );
}

function matches(value, pattern) {
  return typeof value === "string" && pattern.test(value);
}

function name(value) {
  expect(
    typeof value === "string" &&
      value === value.trim() &&
      /^[^.!/\\:\p{Cc}][^/\\:\p{Cc}]*$/u.test(value) &&
      Buffer.byteLength(value) <= 255,
    "Use a plain, visible direct name.",
  );
  return value;
}

function absolute(value) {
  expect(
    typeof value === "string" &&
      !/[\\\p{Cc}]/u.test(value) &&
      value.length <= 4096 &&
      value !== "/" &&
      isAbsolute(value) &&
      normalize(value) === value &&
      !value.endsWith("/"),
    "Use an exact, normalized absolute directory.",
  );
  return value;
}

function validDate(value) {
  if (!matches(value, /^\d{4}-\d{2}-\d{2}$/u)) return false;
  const day = new Date(value);
  return (
    Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value
  );
}

function targetDirectory(target) {
  const { kind } = target;
  if (kind === "research") {
    fields(target, [
      "kind",
      "root",
      "definitionSha256",
      "meeting",
      "area",
      "unit",
    ]);
    expect(
      researchAreas.includes(target.area) &&
        name(target.meeting)[10] === " " &&
        validDate(target.meeting.slice(0, 10)) &&
        /^\d{2} \S/u.test(name(target.unit)),
      "Use an exact Research meeting, area and unit.",
    );
    expect(
      matches(target.definitionSha256, digest),
      "Use the inspected Project Definition digest.",
    );
    return join(
      absolute(target.root),
      "20 Supervisor Meetings",
      target.meeting,
      target.area,
      target.unit,
    );
  }
  expect(
    kind === "module" || kind === "personal",
    "Use a Module, Research or explicit personal workspace.",
  );
  fields(
    target,
    kind === "module"
      ? ["kind", "root", "area", "definitionSha256"]
      : ["kind", "root", "area"],
    ["folder"],
  );
  expect(moduleAreas.includes(target.area), "Use an exact Teaching area.");
  if (kind === "module")
    expect(
      matches(target.definitionSha256, digest),
      "Use the inspected Module Definition digest.",
    );
  const folder = Object.hasOwn(target, "folder") ? name(target.folder) : "";
  expect(
    !/^(?:records|build|templates|support|assets)$/iu.test(folder),
    "Use the exact work folder.",
  );
  return join(
    absolute(target.root),
    kind === "module" ? "70 Learning" : "",
    target.area,
    folder,
  );
}

function format(fileName) {
  const suffix = extname(fileName).toLowerCase();
  const type = extensions.get(suffix) ?? suffix;
  return headerChecks.has(type) || textTypes.has(type)
    ? { suffix, type }
    : undefined;
}

function attemptNames(stem, fileName, date) {
  expect(
    !/_Attempt(?:[ _-]\d{4}-\d{2}-\d{2})?$/iu.test(name(stem)),
    "Use the selected work's stem.",
  );
  const { suffix } = format(fileName) ?? {};
  expect(suffix, "Use a supported materialized document or image.");
  expect(validDate(date), "Use the session's exact calendar date.");
  return [
    name(`${stem}_Attempt${suffix}`),
    name(`${stem}_Attempt ${date}${suffix}`),
  ];
}

function fileKey(info) {
  return `${info.dev}:${info.ino}:${info.birthtimeNs}`;
}

function fileStamp(info) {
  return `${fileKey(info)}:${info.size}:${info.mtimeNs}:${info.ctimeNs}:${info.mode}:${info.nlink}`;
}

function candidateShape(candidate) {
  fields(candidate, [
    "origin",
    "directory",
    "directoryId",
    "name",
    "stamp",
    "bytes",
    "modifiedAt",
  ]);
  expect(
    ["inbox", "preserved"].includes(candidate.origin),
    "Unknown attempt candidate origin.",
  );
  absolute(candidate.directory);
  name(candidate.name);
  expect(
    matches(candidate.directoryId, identity) &&
      matches(candidate.stamp, /^\d+:\d+(?::-?\d+){4}:\d+:\d+$/u) &&
      Number.isSafeInteger(candidate.bytes) &&
      candidate.bytes > 0 &&
      candidate.bytes <= ordinaryLimit &&
      typeof candidate.modifiedAt === "string",
    "Use the exact metadata returned by discovery.",
  );
}

async function optional(path) {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

function materialized(path, info) {
  if (!mac) return;
  const result = execFileSync(
    "/usr/bin/stat",
    ["-f", "%d %i %f", systemPath(path)],
    {
      encoding: "utf8",
      timeout: 3_000,
      maxBuffer: 4096,
    },
  )
    .trim()
    .split(" ");
  expect(
    result.length === 3 &&
      result[0] === String(info.dev) &&
      result[1] === String(info.ino) &&
      /^\d+$/u.test(result[2]),
    "Entry changed during materialization check.",
  );
  if (BigInt(result[2]) & 0x40000000n)
    throw new Pending(
      "dataless",
      "Entry needs explicit local materialization.",
    );
}

function systemPath(path) {
  return isAbsolute(path) ? path : `./${path}`;
}

function rejectAlias(path) {
  if (!mac) return;
  const options = { encoding: "utf8", timeout: 3_000, maxBuffer: 16 * 1024 };
  const finder = "com.apple.FinderInfo";
  const attributes = execFileSync(
    "/usr/bin/xattr",
    ["-s", systemPath(path)],
    options,
  );
  if (!attributes.split("\n").includes(finder)) return;
  const encoded = execFileSync(
    "/usr/bin/xattr",
    ["-s", "-p", "-x", finder, systemPath(path)],
    options,
  );
  const flags = encoded.replace(/\s/gu, "");
  expect(
    /^[a-f\d]{64}$/iu.test(flags),
    "Finder attributes could not be verified.",
  );
  if (Number.parseInt(flags.slice(16, 20), 16) & 0x8000)
    throw new Pending(
      "finder-alias",
      "Finder aliases are unsuitable attempts.",
    );
}

function ordinaryDocument(
  path,
  info,
  { links = 1, limit = ordinaryLimit } = {},
) {
  if (
    !info?.isFile() ||
    Number(info.nlink) !== links ||
    info.mode & 0o7111n ||
    info.size <= 0n ||
    info.size > BigInt(limit)
  )
    throw new Pending(
      "unsafe-file",
      "Entry is linked, non-regular, executable, empty or too large.",
    );
  materialized(path, info);
  rejectAlias(path);
}

async function directoryId(path) {
  let current = "";
  let info;
  for (const component of path.slice(1).split("/")) {
    current += `/${component}`;
    info = await optional(current);
    if (!info?.isDirectory())
      throw new Pending(
        "unsafe-directory",
        "Use an existing resolved ordinary directory.",
      );
    materialized(current, info);
  }
  if ((await realpath(path)) !== path)
    throw new Pending(
      "unsafe-directory",
      "Use an existing resolved ordinary directory.",
    );
  return fileKey(info);
}

async function directoryUnchanged(path, expected) {
  if ((await directoryId(path)) !== expected)
    throw new Pending(
      "directory-changed",
      "Directory identity changed. Refresh the selection.",
    );
}

function inDirectory(path, expected) {
  return async () => {
    await directoryUnchanged(path, expected);
    if (fileKey(await lstat(".", { bigint: true })) !== expected)
      throw new Pending(
        "directory-changed",
        "The anchored directory has moved.",
      );
  };
}

async function anchor(path, expected) {
  await directoryUnchanged(path, expected);
  process.chdir(path);
  return inDirectory(path, expected);
}

async function fileSnapshot(path, options) {
  const info = await optional(path);
  ordinaryDocument(path, info, options);
  return info;
}

async function verifySource(candidate) {
  await directoryUnchanged(candidate.directory, candidate.directoryId);
  const path = join(candidate.directory, candidate.name);
  const info = await fileSnapshot(path);
  if (
    fileStamp(info) !== candidate.stamp ||
    Number(info.size) !== candidate.bytes
  )
    throw new Pending(
      "source-changed",
      "The selected attempt changed. Inspect it again.",
    );
  if (candidate.origin === "inbox" && !settled(info))
    throw new Pending(
      "download-active",
      "The attempt may still be downloading.",
    );
  return { path, info };
}

function settled(info) {
  return (
    Date.now() - Math.max(Number(info.mtimeMs), Number(info.ctimeMs)) >= quietMs
  );
}

function checkContent(type, chunk) {
  if (textTypes.has(type)) {
    expect(
      chunk.subarray(0, 2).toString("latin1") !== "#!",
      "Executable scripts are unsuitable attempts.",
    );
    return;
  }
  expect(
    headerChecks.get(type)(chunk),
    "The file signature does not match its document type.",
  );
}

async function readExact(path, info, { type, destination, checkAfter } = {}) {
  const f = await open(path, readFlags);
  const hash = createHash("sha256");
  const decoder = textTypes.has(type)
    ? new TextDecoder("utf-8", { fatal: true })
    : undefined;
  let bytes = 0;
  try {
    const before = await f.stat({ bigint: true });
    expect(
      fileStamp(before) === fileStamp(info) && before.isFile(),
      "Entry changed before its read.",
    );
    materialized(path, before);
    for await (const chunk of f.createReadStream({
      autoClose: false,
      end: Number(info.size),
    })) {
      if (bytes === 0 && type) checkContent(type, chunk);
      if (decoder)
        expect(
          !/[\p{Cc}--[\t\n\r]]/v.test(decoder.decode(chunk, { stream: true })),
          "Binary content is unsuitable as a text attempt.",
        );
      bytes += chunk.length;
      expect(bytes <= Number(info.size), "Entry grew during read.");
      hash.update(chunk);
      if (destination) {
        let offset = 0;
        while (offset < chunk.length) {
          const { bytesWritten } = await destination.write(chunk, offset);
          expect(bytesWritten > 0, "The write made no progress.");
          offset += bytesWritten;
        }
      }
    }
    decoder?.decode();
    const after = await fileSnapshot(path, { links: Number(info.nlink) });
    expect(
      bytes === Number(info.size) &&
        fileStamp(info) === fileStamp(after) &&
        fileStamp(info) === fileStamp(await f.stat({ bigint: true })),
      "Entry changed during read.",
    );
    if (checkAfter) await checkAfter();
    return hash.digest("hex");
  } finally {
    await f.close();
  }
}

async function authority(target) {
  if (target.kind === "personal") return;
  const section = target.kind === "module" ? "Module" : "Project";
  const parent = join(target.root, `00 ${section} Admin`);
  const parentId = await directoryId(parent);
  const path = join(parent, `10 ${section} Definition.json`);
  const info = await fileSnapshot(path, { limit: controlLimit });
  const hash = await readExact(path, info, {
    checkAfter: () => directoryUnchanged(parent, parentId),
  });
  if (hash !== target.definitionSha256)
    throw new Pending(
      "authority-changed",
      "The inspected Definition changed. Resolve the academic target again.",
    );
}

async function observe(path, origin, report, stem, inboxName) {
  let id;
  try {
    id = await directoryId(path);
  } catch (error) {
    if (!(error instanceof Pending)) throw error;
    report.pending.push({ directory: path, code: error.code });
    return;
  }
  const candidates = [];
  const pending = [];
  let count = 0;
  const entries = inboxName ? [{ name: inboxName }] : await opendir(path);
  for await (const { name: fileName } of entries) {
    if (
      ++count > maxEntries ||
      candidates.length + pending.length >= maxCandidates
    ) {
      pending.push({ directory: path, code: "scan-limited" });
      break;
    }
    try {
      name(fileName);
    } catch {
      continue;
    }
    if (origin === "preserved" && !attemptForStem(stem, fileName)) continue;
    if (downloading.test(fileName)) {
      pending.push({
        directory: path,
        name: fileName,
        code: "download-active",
      });
      continue;
    }
    if (!format(fileName)) continue;
    try {
      const fullPath = join(path, fileName);
      const info = await optional(fullPath);
      if (inboxName && !info) continue;
      ordinaryDocument(fullPath, info);
      if (origin === "inbox" && !settled(info))
        throw new Pending("download-active", "The entry recently changed.");
      candidates.push({
        origin,
        directory: path,
        directoryId: id,
        name: fileName,
        stamp: fileStamp(info),
        bytes: Number(info.size),
        modifiedAt: new Date(Number(info.mtimeMs)).toISOString(),
      });
    } catch (error) {
      if (!(error instanceof Pending)) throw error;
      pending.push({ directory: path, name: fileName, code: error.code });
    }
  }
  await directoryUnchanged(path, id);
  report.candidates.push(...candidates);
  report.pending.push(...pending);
}

function attemptForStem(stem, fileName) {
  const prefix = `${stem}_Attempt`;
  const base = basename(fileName, extname(fileName));
  return (
    base === prefix ||
    (base.startsWith(prefix) &&
      /[ _-]/u.test(base[prefix.length] ?? "") &&
      validDate(base.slice(prefix.length + 1)))
  );
}

async function discover(request) {
  fields(request, ["action"], ["inboxes", "inboxName", "target", "stem"]);
  const inboxName = Object.hasOwn(request, "inboxName")
    ? name(request.inboxName)
    : undefined;
  expect(
    Object.hasOwn(request, "target") === Object.hasOwn(request, "stem"),
    "Use an exact target and stem together.",
  );
  const inboxes = Object.hasOwn(request, "inboxes")
    ? request.inboxes
    : [join(homedir(), "Desktop"), join(homedir(), "Downloads")];
  expect(
    Array.isArray(inboxes) && inboxes.length <= 8,
    "Specify at most eight exact inboxes.",
  );
  const report = { status: "discovered", candidates: [], pending: [] };
  const roots = new Set(inboxes.map(absolute));
  if (Object.hasOwn(request, "target")) {
    const destination = targetDirectory(request.target);
    await authority(request.target);
    await observe(destination, "preserved", report, name(request.stem));
    roots.delete(destination);
  }
  for (const root of roots)
    await observe(root, "inbox", report, undefined, inboxName);
  report.candidates.sort(
    (a, b) =>
      b.modifiedAt.localeCompare(a.modifiedAt) || a.name.localeCompare(b.name),
  );
  return report;
}

async function existingDigest(path, type, info, options) {
  ordinaryDocument(path, info, options);
  return readExact(path, info, { type });
}

async function prepare(request) {
  fields(request, ["action", "candidate", "target", "stem", "date"]);
  const { candidate, target, stem, date } = request;
  candidateShape(candidate);
  const directory = targetDirectory(target);
  const [base, dated] = attemptNames(stem, candidate.name, date);
  const parentId = await directoryId(directory);
  await authority(target);
  const { path, info } = await verifySource(candidate);
  const { type } = format(candidate.name);
  const sha256 = await readExact(path, info, {
    type,
    checkAfter: () =>
      directoryUnchanged(candidate.directory, candidate.directoryId),
  });
  let destinationName;
  if (candidate.origin === "preserved") {
    expect(
      candidate.directory === directory && attemptForStem(stem, candidate.name),
      "Preserved candidate must belong to the exact selected work.",
    );
    destinationName = candidate.name;
  } else {
    destinationName = await chooseDestination({
      directory,
      stem,
      type,
      bytes: info.size,
      sha256,
      base,
      dated,
    });
  }
  await directoryUnchanged(directory, parentId);
  await authority(target);
  return {
    status: "prepared",
    plan: { candidate, target, stem, date, destinationName, parentId, sha256 },
  };
}

async function chooseDestination({
  directory,
  stem,
  type,
  bytes,
  sha256,
  base,
  dated,
}) {
  let revision = false;
  let count = 0;
  for await (const entry of await opendir(directory)) {
    if (++count > maxEntries)
      throw new Pending(
        "scan-limited",
        "Review the existing attempts before retrying.",
      );
    if (!attemptForStem(stem, entry.name) || format(entry.name)?.type !== type)
      continue;
    revision = true;
    const path = join(directory, entry.name);
    const info = await optional(path);
    if (info?.size !== bytes) continue;
    const staged =
      info.nlink === 2n &&
      (await matchingStage(
        directory,
        stagePrefixFor(entry.name, sha256),
        info,
      ));
    if (
      (await existingDigest(
        path,
        type,
        info,
        staged ? { links: 2 } : undefined,
      )) === sha256
    )
      return entry.name;
  }
  const selected = revision ? dated : base;
  if (await optional(join(directory, selected)))
    throw new Pending(
      "attempt-conflict",
      "The selected attempt name already holds different bytes.",
    );
  return selected;
}

function inspectPlan(plan) {
  fields(plan, [
    "candidate",
    "target",
    "stem",
    "date",
    "destinationName",
    "parentId",
    "sha256",
  ]);
  const { candidate, stem, date, target, destinationName } = plan;
  candidateShape(candidate);
  const directory = targetDirectory(target);
  const names = attemptNames(stem, candidate.name, date);
  expect(
    attemptForStem(stem, name(destinationName)) &&
      format(destinationName)?.type === format(candidate.name).type &&
      (candidate.origin === "inbox" ||
        (candidate.directory === directory &&
          destinationName === candidate.name)) &&
      matches(plan.parentId, identity) &&
      matches(plan.sha256, digest),
    "Use the exact prepared attempt plan.",
  );
  return {
    directory,
    type: format(candidate.name).type,
    mayPublish: names.includes(destinationName),
  };
}

function operationKey({ destinationName, sha256 }) {
  return createHash("sha256")
    .update(destinationName)
    .update("\0")
    .update(sha256)
    .digest("hex")
    .slice(0, 32);
}

function stagePrefixFor(destinationName, sha256) {
  return `.aos-attempt-${operationKey({ destinationName, sha256 })}-`;
}

async function matchingStage(directory, stagePrefix, info) {
  const original = fileKey(info);
  let count = 0;
  for await (const entry of await opendir(directory)) {
    if (++count > maxEntries) break;
    if (
      !entry.name.startsWith(stagePrefix) ||
      !/^[a-f\d-]{36}$/u.test(entry.name.slice(stagePrefix.length))
    )
      continue;
    const path = join(directory, entry.name);
    const stage = await optional(path);
    if (stage?.isFile() && fileKey(stage) === original && stage.nlink === 2n)
      return path;
  }
}

async function recoverInterruptedPublication(plan, type, stagePrefix, info) {
  const stage = await matchingStage(".", stagePrefix, info);
  if (!stage) return;
  const original = fileKey(info);
  try {
    await requirePublishedDigest(plan, type, info, { links: 2 });
  } catch (error) {
    const current = await optional(plan.destinationName);
    if (!current || fileKey(current) !== original || current.nlink !== 1n)
      throw error;
    return;
  }
  const current = await optional(stage);
  if (current?.isFile() && fileKey(current) === original) {
    try {
      await unlink(stage);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}

async function requirePublishedDigest(plan, type, info, options) {
  if (
    !info ||
    (await existingDigest(plan.destinationName, type, info, options)) !==
      plan.sha256
  )
    throw new Pending(
      "attempt-conflict",
      "The existing attempt differs from the selected bytes.",
    );
}

async function resumePublication(plan, type, stagePrefix) {
  let info = await optional(plan.destinationName);
  if (!info) return false;
  if (info.nlink === 2n) {
    await recoverInterruptedPublication(plan, type, stagePrefix, info);
    info = await optional(plan.destinationName);
  }
  await requirePublishedDigest(plan, type, info);
  return true;
}

async function syncDirectory(path) {
  const file = await open(path, readFlags | constants.O_DIRECTORY);
  try {
    await file.sync();
  } finally {
    await file.close();
  }
}

async function publishNew(plan, type, stagePrefix, confirmTarget) {
  const stage = `${stagePrefix}${randomUUID()}`;
  const output = await open(
    stage,
    constants.O_WRONLY |
      constants.O_CREAT |
      constants.O_EXCL |
      constants.O_NOFOLLOW,
    0o400,
  );
  const original = fileKey(await output.stat({ bigint: true }));
  let linked = false;
  try {
    try {
      const { path, info } = await verifySource(plan.candidate);
      const copied = await readExact(path, info, { type, destination: output });
      expect(
        copied === plan.sha256,
        "Source bytes differ from the reviewed attempt.",
      );
      await output.sync();
    } finally {
      await output.close();
    }
    expect(
      (await existingDigest(stage, type, await optional(stage))) ===
        plan.sha256,
      "The staged copy differs from the reviewed attempt.",
    );
    await authority(plan.target);
    await verifySource(plan.candidate);
    await confirmTarget();
    expect(
      fileKey(await lstat(stage, { bigint: true })) === original,
      "Stage identity changed before publication.",
    );
    try {
      await link(stage, plan.destinationName);
      linked = true;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    if (linked) await syncDirectory(".");
  } finally {
    const current = await optional(stage);
    if (current?.isFile() && fileKey(current) === original) await unlink(stage);
  }
  return linked;
}

function receiptFor(plan, directory) {
  const path = join(directory, plan.destinationName).slice(
    plan.target.root.length + 1,
  );
  return { plan, artifact: { path, sha256: plan.sha256, role: "attempt" } };
}

async function preserve(request) {
  fields(request, ["action", "plan", "matched"]);
  expect(
    request.matched === true,
    "Confirm the reviewed bytes match the exact issued work and pages.",
  );
  const { plan } = request;
  const { directory, type, mayPublish } = inspectPlan(plan);
  const confirm = await anchor(directory, plan.parentId);
  const stagePrefix = stagePrefixFor(plan.destinationName, plan.sha256);
  await confirm();
  await authority(plan.target);
  let linked = false;
  if (!(await resumePublication(plan, type, stagePrefix))) {
    expect(
      plan.candidate.origin === "inbox" && mayPublish,
      "The reviewed preserved attempt is missing.",
    );
    linked = await publishNew(plan, type, stagePrefix, confirm);
    expect(
      await resumePublication(plan, type, stagePrefix),
      "Published attempt is missing.",
    );
  }
  await syncDirectory(".");
  await confirm();
  await authority(plan.target);
  return {
    status: linked ? "preserved" : "reused",
    receipt: receiptFor(plan, directory),
  };
}

async function cleanup(request) {
  fields(request, ["action", "receipt"]);
  fields(request.receipt, ["plan", "artifact"]);
  const { plan, artifact } = request.receipt;
  const { directory, type } = inspectPlan(plan);
  fields(artifact, ["path", "sha256", "role"]);
  const expected = receiptFor(plan, directory).artifact;
  expect(
    artifact.path === expected.path &&
      artifact.sha256 === expected.sha256 &&
      artifact.role === "attempt" &&
      plan.candidate.origin === "inbox" &&
      plan.target.kind !== "personal",
    "Cleanup requires a mounted publication receipt for an inbox file.",
  );
  const { candidate } = plan;
  expect(
    candidate.directory !== directory,
    "Cleanup cannot move an already preserved file.",
  );
  const verifyCopy = async () => {
    await directoryUnchanged(directory, plan.parentId);
    await authority(plan.target);
    const path = join(directory, plan.destinationName);
    const info = await optional(path);
    if (!info || (await existingDigest(path, type, info)) !== plan.sha256)
      throw new Pending(
        "copy-unverified",
        "The mounted preserved copy is missing or changed.",
      );
    await directoryUnchanged(directory, plan.parentId);
  };
  await verifyCopy();
  const confirmInbox = await anchor(candidate.directory, candidate.directoryId);
  await confirmInbox();
  const prefix = `.aos-attempt-recovery-${operationKey(plan)}-`;
  const original = candidate.stamp.split(":").slice(0, 3).join(":");
  if (!(await optional(candidate.name))) {
    let count = 0;
    for await (const entry of await opendir(".")) {
      if (++count > maxEntries) break;
      if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue;
      const recovery = join(candidate.directory, entry.name);
      await directoryId(recovery);
      const path = join(recovery, candidate.name);
      const info = await optional(path);
      if (
        info &&
        fileKey(info) === original &&
        (await existingDigest(path, type, info)) === plan.sha256
      ) {
        await confirmInbox();
        await verifyCopy();
        return { status: "already-moved", recoveryPath: path, artifact };
      }
    }
    throw new Pending(
      "source-unavailable",
      "Source is absent and an exact recovery copy was not found.",
    );
  }
  const { path, info } = await verifySource(candidate);
  if ((await readExact(path, info, { type })) !== plan.sha256)
    throw new Pending(
      "source-changed",
      "The inbox bytes differ from the reviewed attempt.",
    );
  const recovery = await mkdtemp(prefix);
  const recoveryId = await directoryId(join(candidate.directory, recovery));
  const moved = join(recovery, candidate.name);
  const recoveryPath = join(candidate.directory, moved);
  await verifyCopy();
  await verifySource(candidate);
  await confirmInbox();
  await directoryUnchanged(join(candidate.directory, recovery), recoveryId);
  const current = await optional(candidate.name);
  if (
    !current?.isFile() ||
    fileStamp(current) !== candidate.stamp ||
    (await optional(moved))
  )
    throw new Pending(
      "source-changed",
      "The inbox source or recovery slot changed before moving.",
    );
  await rename(candidate.name, moved);
  try {
    await syncDirectory(recovery);
    await syncDirectory(".");
    await confirmInbox();
    await directoryUnchanged(join(candidate.directory, recovery), recoveryId);
    const movedInfo = await optional(recoveryPath);
    if (
      !movedInfo ||
      fileKey(movedInfo) !== original ||
      (await existingDigest(recoveryPath, type, movedInfo)) !== plan.sha256
    )
      throw new Error("The moved bytes differ from the verified source.");
    await verifyCopy();
  } catch {
    throw new Pending(
      "cleanup-readback",
      "Reconcile the recoverable moved file before retrying.",
      recoveryPath,
    );
  }
  return { status: "moved", recoveryPath, artifact };
}

const actions = { discover, prepare, preserve, cleanup };
try {
  expect(
    ["darwin", "linux"].includes(process.platform),
    "Attempt preservation requires macOS or Linux.",
  );
  expect(
    process.argv.length === 2,
    "Send one attempt request as JSON on stdin.",
  );
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    expect(bytes <= requestLimit, "Attempt request exceeds 64 KiB.");
    chunks.push(chunk);
  }
  const request = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
  );
  expect(
    request && Object.hasOwn(actions, request.action),
    "Unknown attempt action.",
  );
  process.stdout.write(
    `${JSON.stringify(await actions[request.action](request))}\n`,
  );
} catch (error) {
  process.exitCode = error instanceof Pending ? 2 : 1;
  process.stdout.write(
    `${JSON.stringify({
      status: error instanceof Pending ? "pending" : "invalid",
      code: error.code ?? "attempt-invalid",
      message: error.message,
      ...(error.recoveryPath ? { recoveryPath: error.recoveryPath } : {}),
    })}\n`,
  );
}
