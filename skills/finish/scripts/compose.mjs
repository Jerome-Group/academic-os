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

async function bindFile(root, path, label, expected) {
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
  if (
    expected !== undefined &&
    (typeof expected !== "string" || !digestPattern.test(expected))
  )
    throw new Error(`${label}: invalid SHA-256 digest.`);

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
  const digest = hash.digest("hex");
  if (expected !== undefined && expected.toLowerCase() !== digest)
    throw new Error(
      label +
        " (" +
        path +
        "): bytes changed. Review the exact preimage before retrying.",
    );
  return digest;
}

async function bindEvidence(root, entries, key) {
  const label = key === "file" ? "record.sources" : "record.artifacts";
  if (!Array.isArray(entries) || entries.length > 64)
    throw new Error(`${label}: supply up to 64 exact citations.`);
  const bound = [];
  for (const [index, entry] of entries.entries()) {
    const field = `${label}[${index}]`;
    if (!isObject(entry))
      throw new Error(`${field}: supply a citation object.`);
    bound.push({
      ...entry,
      sha256: await bindFile(root, entry[key], field, entry.sha256),
    });
  }
  return bound;
}

async function compose([selected, reportPath, inputPath, ...extra]) {
  if (!selected || !reportPath || !inputPath || extra.length)
    throw new Error(
      "Usage: node compose.mjs <absolute academic root> <startup report JSON file> <reviewed input JSON file>",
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
  const research = "researchProject" in target;
  const identity = await readDefinition(root, research);
  if (identity.definitionSha256 !== definitionSha256)
    throw new Error(
      "Definition: bytes changed. Inspect the selected workspace again.",
    );
  if (
    research !== "meeting" in cursor ||
    (research
      ? target.researchProject !== identity.researchProject
      : target.module !== identity.module || !target.semester) ||
    "definitionSha256" in target
  )
    throw new Error(
      "Startup target and cursor must match the selected folder.",
    );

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
  return {
    ...input,
    action: "commit",
    target,
    definitionSha256,
    record: {
      ...record,
      scope: { ...record.scope, ...cursor },
      sources: await bindEvidence(root, record.sources, "file"),
      artifacts: await bindEvidence(root, record.artifacts, "path"),
    },
  };
}

try {
  const json = JSON.stringify(await compose(process.argv.slice(2)));
  if (Buffer.byteLength(json) + 1 > maxJsonBytes)
    throw new Error("Commit request exceeds 1 MiB.");
  process.stdout.write(`${json}\n`);
} catch (error) {
  const reason =
    error instanceof SyntaxError
      ? "Check the Definition for invalid JSON."
      : error.code === undefined
        ? error.message
        : "Check the selected mounted folder.";
  process.stderr.write(`Finish commit unavailable: ${reason}\n`);
  process.exitCode = 2;
}
