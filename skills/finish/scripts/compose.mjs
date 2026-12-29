import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import {
  academicRoot,
  parseJson,
  readDefinition,
  readExact,
} from "./workspace.mjs";

const maxJsonBytes = 1024 * 1024;
const digestPattern = /^[a-f0-9]{64}$/iu;
const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

async function readJson(path, label) {
  const chunks = [];
  try {
    await readExact(resolve(path), (chunk) => chunks.push(chunk), maxJsonBytes);
    return parseJson(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        Buffer.concat(chunks),
      ),
    );
  } catch {
    throw new Error(
      label +
        ": expected unchanged UTF-8 JSON with unique keys, at most 1 MiB.",
    );
  }
}

function requireCitationPath(path, label) {
  if (
    typeof path !== "string" ||
    path.length > 1024 ||
    path
      .split("/")
      .some(
        (component) =>
          component.length === 0 ||
          component === "." ||
          component === ".." ||
          /[\\:\p{Cc}]/u.test(component),
      )
  )
    throw new Error(
      `${label}: use an exact path relative to the academic root.`,
    );
}

async function hashFile(root, path, label) {
  requireCitationPath(path, label);

  const hash = createHash("sha256");
  try {
    await readExact(join(root, path), (chunk) => hash.update(chunk));
  } catch {
    throw new Error(
      label +
        " (" +
        path +
        "): reopen the ordinary mounted file and confirm its bytes.",
    );
  }
  return hash.digest("hex");
}

async function bindFile(root, path, label, expected) {
  if (typeof expected !== "string" || !digestPattern.test(expected)) {
    requireCitationPath(path, label);
    throw new Error(
      `${label}: supply its reviewed SHA-256 digest or snapshot.`,
    );
  }
  const digest = await hashFile(root, path, label);
  if (expected.toLowerCase() !== digest)
    throw new Error(
      label +
        " (" +
        path +
        "): bytes changed. Review the exact preimage before retrying.",
    );
  return digest;
}

async function snapshot([selected, ...paths]) {
  if (!selected || !paths.length || paths.length > 128)
    throw new Error(
      "Usage: node compose.mjs --snapshot <absolute academic root> <one or more citation paths>",
    );
  const root = await academicRoot(selected);
  const entries = Object.create(null);
  for (const path of new Set(paths)) {
    entries[path] = await hashFile(root, path, "Review");
  }
  return entries;
}

async function bindEvidence(root, entries, key, reviewed) {
  const label = key === "file" ? "record.sources" : "record.artifacts";
  if (!Array.isArray(entries) || entries.length > 64)
    throw new Error(`${label}: supply up to 64 exact citations.`);
  const bound = [];
  for (const [index, entry] of entries.entries()) {
    const field = `${label}[${index}]`;
    if (!isObject(entry))
      throw new Error(`${field}: supply a citation object.`);
    const path = entry[key];
    const saved =
      typeof path === "string" && Object.hasOwn(reviewed, path)
        ? reviewed[path]
        : undefined;
    if (
      saved !== undefined &&
      entry.sha256 !== undefined &&
      (typeof saved !== "string" ||
        typeof entry.sha256 !== "string" ||
        saved.toLowerCase() !== entry.sha256.toLowerCase())
    )
      throw new Error(
        `${field}: conflicting reviewed digests. Verify the exact citation.`,
      );
    bound.push({
      ...entry,
      sha256: await bindFile(root, path, field, saved ?? entry.sha256),
    });
  }
  return bound;
}

async function bindSelection(root, { target, definitionSha256 }, cursor) {
  const research = "researchProject" in target;
  const identity = await readDefinition(root, research);
  if (identity.definitionSha256 !== definitionSha256)
    throw new Error(
      "Definition: bytes changed. Inspect the selected workspace again.",
    );
  const meeting = "meeting" in cursor;
  if (
    research !== meeting ||
    (research
      ? target.researchProject !== identity.researchProject
      : target.module !== identity.module || !target.semester) ||
    "definitionSha256" in target
  )
    throw new Error("Report target and cursor must match the selected folder.");
  return identity;
}

function requireWalkthrough(record, unit) {
  if (
    (record.status === "partial" || record.status === "parked") &&
    Array.isArray(record.outstanding) &&
    record.outstanding.some(
      (gap) => typeof gap === "string" && /^Walkthrough pending \S/u.test(gap),
    )
  )
    return;

  const home = `70 Learning/10 Lectures/${unit}/`;
  const files = record.artifacts.filter(
    ({ role, path }) => role === "walkthrough" && path.startsWith(home),
  );
  const texStems = new Set(
    files
      .filter(({ path }) => /\.tex$/iu.test(path))
      .map(({ path }) => path.slice(0, -4)),
  );
  const paired = files.some(
    ({ path, inspected }) =>
      inspected === true &&
      /\.pdf$/iu.test(path) &&
      texStems.has(path.slice(0, -4)),
  );
  if (!paired || !record.sources.length)
    throw new Error(
      `Generate or update the Module walkthrough in ${home} from lecture-walkthrough.tex. Cite the covered sources, matching TeX and inspected PDF. If blocked, use partial or parked with an outstanding entry starting “Walkthrough pending ” and the reason.`,
    );
}

function studyPredecessor(report, input, area) {
  if (area !== "10 Lectures" && area !== "20 Tutorials") return;
  const replay = report.recent?.find(
    (receipt) =>
      receipt.sessionId === input.sessionId &&
      receipt.activityId === input.activityId &&
      receipt.record,
  );
  if (replay) return replay.priorRecordSha256;
  if (report.observations?.some(({ code }) => code === "prior-record-legacy"))
    return;
  const { latestRecord } = report;
  if (latestRecord && latestRecord.date === input.date)
    return latestRecord.sha256;
}

async function compose([
  selected,
  reportPath,
  inputPath,
  snapshotPath,
  ...extra
]) {
  if (!selected || !reportPath || !inputPath || extra.length)
    throw new Error(
      "Usage: node compose.mjs <absolute academic root> <startup report JSON file> <reviewed input JSON file> [review snapshot]",
    );
  const root = await academicRoot(selected);
  const report = await readJson(reportPath, "Startup report");
  const { target, definitionSha256, latestRecord, workspace } = report ?? {};
  const cursor = workspace?.cursor;
  if (
    report?.command !== "finish" ||
    report.schemaVersion !== 1 ||
    report.outcome !== "inspected" ||
    !isObject(cursor) ||
    !isObject(target) ||
    typeof definitionSha256 !== "string" ||
    !digestPattern.test(definitionSha256)
  )
    throw new Error(
      "Use a successful Finish startup report with its exact work cursor.",
    );
  if (
    report.observations?.some(
      ({ code }) =>
        code.startsWith("prior-record-") &&
        (code !== "prior-record-legacy" || !latestRecord),
    )
  )
    throw new Error(
      "Prior record: resolve the inspection issue and inspect the same cursor again.",
    );
  await bindSelection(root, report, cursor);

  const input = await readJson(inputPath, "Reviewed inputs");
  if (
    !isObject(input) ||
    !isObject(input.record) ||
    !isObject(input.record.scope)
  )
    throw new Error("Reviewed inputs require record and record.scope objects.");
  if (
    ["target", "definitionSha256", "action"].some((key) =>
      Object.hasOwn(input, key),
    )
  )
    throw new Error("Use the startup target and Definition for the commit.");
  const reviewed =
    snapshotPath === undefined
      ? {}
      : await readJson(snapshotPath, "Review snapshot");
  if (!isObject(reviewed)) throw new Error("Use an exact review snapshot.");
  const { record } = input;
  if (Object.keys(cursor).some((key) => Object.hasOwn(record.scope, key)))
    throw new Error(
      "Use the startup cursor for the record's area and exact work.",
    );
  if (latestRecord !== undefined) {
    if (typeof latestRecord?.sha256 !== "string")
      throw new Error("Prior record: use the exact startup path and digest.");
    await bindFile(
      root,
      latestRecord.path,
      "Prior record",
      latestRecord.sha256,
    );
  }
  if (Object.hasOwn(record, "priorRecordSha256"))
    throw new Error("Use the prior record from the Finish startup report.");
  const priorRecordSha256 = studyPredecessor(report, input, cursor.area);
  const bound = {
    ...record,
    ...(priorRecordSha256 && { priorRecordSha256 }),
    scope: { ...record.scope, ...cursor },
    sources: await bindEvidence(root, record.sources, "file", reviewed),
    artifacts: await bindEvidence(root, record.artifacts, "path", reviewed),
  };
  if (cursor.area === "10 Lectures") requireWalkthrough(bound, cursor.target);
  return {
    ...input,
    action: "commit",
    target,
    definitionSha256,
    record: bound,
  };
}

async function verifyRecord([selected, reportPath, ...extra]) {
  if (!selected || !reportPath || extra.length)
    throw new Error(
      "Usage: node compose.mjs --verify-record <absolute academic root> <commit report JSON file>",
    );
  const root = await academicRoot(selected);
  const report = await readJson(reportPath, "Commit report");
  const { record, selection, sessionId } = report?.receipt ?? {};
  if (
    report?.command !== "finish" ||
    report.schemaVersion !== 1 ||
    !isObject(report.target) ||
    !isObject(record) ||
    !isObject(selection?.recordCursor) ||
    !sessionId
  )
    throw new Error(
      "Use the exact Finish report with a published record and work cursor.",
    );
  const target = await bindSelection(root, report, selection.recordCursor);
  await bindFile(root, record.path, "Published record", record.sha256);
  return {
    action: "inspect",
    target,
    sessionId,
    recordCursor: selection.recordCursor,
    taskId: selection.taskId,
  };
}

try {
  const args = process.argv.slice(2);
  const json = JSON.stringify(
    args[0] === "--verify-record"
      ? await verifyRecord(args.slice(1))
      : args[0] === "--snapshot"
        ? await snapshot(args.slice(1))
        : await compose(args),
  );
  if (Buffer.byteLength(json) + 1 > maxJsonBytes)
    throw new Error("Finish request exceeds 1 MiB.");
  process.stdout.write(`${json}\n`);
} catch (error) {
  const reason =
    error instanceof SyntaxError
      ? "Check the Definition for invalid JSON."
      : error.code === undefined
        ? error.message
        : "Check the selected mounted folder.";
  process.stderr.write(
    `Finish ${process.argv[2] === "--verify-record" ? "readback" : "commit"} unavailable: ${reason}\n`,
  );
  process.exitCode = 2;
}
