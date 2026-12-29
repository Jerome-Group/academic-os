import { randomUUID } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  unlink,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import { sha256 } from "../checksum.js";
import { checksumFile } from "../checksum-file.js";
import { deriveContextualStructure } from "../conformance/contextual-structure.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { isCuratedFileName } from "../conformance/curated-filename.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import {
  isDirectoryName,
  isRecord,
  nonEmptyString,
} from "../conformance/value-shape.js";
import { artifactHomes } from "../contract/artifact-homes.js";
import { moduleSupportDirectory } from "../contract/universal-structure.js";
import { parseJsonText } from "../controls/strict-json.js";
import {
  independentFile,
  readNoFollow,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";

const caseName = /^[a-z][a-z0-9-]{0,63}$/u;
const pending = /^\.pending-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const hash = /^[0-9a-f]{64}$/u;
const homes = {
  quiz: artifactHomes.quiz,
  test: artifactHomes.test,
  midterm: artifactHomes.midterm,
  final: artifactHomes.final,
  assignment: artifactHomes.assignment,
  homework: artifactHomes.assignment,
  presentation: artifactHomes.assignment,
  project: artifactHomes.project,
  lab: artifactHomes.lab,
};
const modes = ["hint", "check", "solution", "draft", "revision"];
const roles = ["source", "editable", "deliverable", "support"];
const base = [moduleSupportDirectory, "assessments"];

function object(value: unknown, fields: string[]) {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== fields.length ||
    fields.some((k) => !Object.hasOwn(value, k))
  )
    throw new Error("Invalid assessment request or checkpoint fields.");
  return value;
}
function summary(value: unknown) {
  if (!nonEmptyString(value) || value.length > 1500)
    throw new Error("Use a short assessment summary or next step.");
  return value;
}
function request(value: unknown, saved = false) {
  const { previous, kind, mode, work, next, files } = object(value, [
    "previous",
    "kind",
    "mode",
    "work",
    "next",
    "files",
  ]);
  if (
    (previous !== null &&
      (typeof previous !== "string" || !hash.test(previous))) ||
    typeof kind !== "string" ||
    !Object.hasOwn(homes, kind) ||
    typeof mode !== "string" ||
    !modes.includes(mode) ||
    !Array.isArray(files) ||
    files.length > 64
  )
    throw new Error("Invalid assessment request.");
  const seen = new Set<string>();
  return {
    previous,
    kind: kind as keyof typeof homes,
    mode,
    work: summary(work),
    next: next === null ? null : summary(next),
    files: files.map((file) => {
      const {
        path,
        role,
        sha256: digest,
      } = object(file, saved ? ["path", "role", "sha256"] : ["path", "role"]);
      if (
        typeof path !== "string" ||
        path.length > 1024 ||
        seen.has(path) ||
        !path
          .split("/")
          .every(
            (part) =>
              isDirectoryName(part) &&
              !part.includes("\0") &&
              part !== "build" &&
              (!part.startsWith(".") || part === moduleSupportDirectory),
          ) ||
        typeof role !== "string" ||
        !roles.includes(role) ||
        (saved && (typeof digest !== "string" || !hash.test(digest)))
      )
        throw new Error("Invalid assessment file path, role or digest.");
      seen.add(path);
      return { path, role, ...(saved ? { sha256: digest } : {}) };
    }),
  };
}

async function directory(root: string, parts: string[], create = false) {
  let path = root;
  for (const part of parts) {
    path = join(path, part);
    try {
      if (create) await mkdir(path, { mode: 0o700 });
      else await lstat(path);
    } catch (e) {
      if (!create && isRecordError(e, "ENOENT")) return;
      if (!create || !isRecordError(e, "EEXIST")) throw e;
    }
    if (
      !(await lstat(path)).isDirectory() ||
      (await realpath(path)) !== path ||
      !(await readdir(dirname(path))).includes(part)
    )
      throw new Error("Use an ordinary assessment directory with exact case.");
  }
  return path;
}
function isRecordError(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code;
}

async function checkedFile(root: string, path: string) {
  const file = await resolveSafeFile(root, path.split("/"), "Assessment file");
  if ((await realpath(file)).normalize() !== file.normalize())
    throw new Error("Use an ordinary assessment path.");
  const metadata = await independentFile(file);
  if (!metadata.size) throw new Error("Assessment file is empty.");
  return (await checksumFile(file, metadata)).sha256;
}

function checkHome(
  module: Awaited<ReturnType<typeof selectedModule>>,
  id: string,
  kind: keyof typeof homes,
  path: string,
  role: string,
) {
  const home = homes[kind];
  const declared =
    home === artifactHomes.midterm ||
    home === artifactHomes.final ||
    module.paths.includes(home);
  const workspace = kind === "project" || kind === "lab";
  const parts = path.split("/");
  if (role === "support") {
    if (
      path.startsWith(`${base.join("/")}/${id}/files/`) &&
      parts.indexOf(moduleSupportDirectory, 1) < 0
    )
      return;
    if (
      declared &&
      workspace &&
      path.startsWith(`${home}/30 Working/`) &&
      parts.slice(0, -1).includes(moduleSupportDirectory)
    )
      return;
  } else if (!parts.includes(moduleSupportDirectory)) {
    if (role === "source") return;
    if (
      declared &&
      isCuratedFileName(basename(path), module.identity.code, "recorded") &&
      (workspace
        ? path.startsWith(`${home}/30 Working/`) ||
          path.startsWith(`${home}/50 Submissions/`)
        : dirname(path) === home)
    )
      return;
  }
  throw new Error("File must match its role and declared assessment home.");
}

async function selectedModule(root: string) {
  if (
    !isAbsolute(root) ||
    (await realpath(root)) !== root ||
    !(await lstat(root)).isDirectory()
  )
    throw new Error("Supply the exact absolute Module directory.");
  const path = await resolveSafeFile(
    root,
    writtenControlPaths.definition.split("/"),
    "Module Definition",
  );
  const text = await readNoFollow(path, 8 * 1024 * 1024);
  const semester = basename(dirname(root));
  const { definition, findings } = validateDefinition(
    text,
    basename(root),
    semester,
  );
  if (
    !definition ||
    findings.some(
      (f) =>
        f.status === "fail" ||
        (f.ruleId === "MF-DEFINITION-001" && f.status !== "pass"),
    )
  )
    throw new Error("Check the Module Definition and selected offering.");
  const { code, academicYear } = definition;
  return {
    identity: { code, semester, academicYear, term: definition.semester },
    definition: sha256(text),
    paths: deriveContextualStructure(text).paths,
  };
}

function serialize(value: unknown) {
  return `${JSON.stringify(value)}\n`;
}
function filename(revision: number) {
  return `${String(revision).padStart(6, "0")}.json`;
}
type Selection = Awaited<ReturnType<typeof selectedModule>>;
function entry(
  mod: Selection,
  id: string,
  value: ReturnType<typeof request>,
  definition = mod.definition,
) {
  return { schemaVersion: 1, identity: mod.identity, id, definition, ...value };
}

async function history(folder: string | undefined, mod: Selection, id: string) {
  let digest: string | null = null;
  let checkpoint: ReturnType<typeof entry> | undefined;
  let count = 0;
  const names = folder
    ? (await readdir(folder))
        .filter((n) => n !== "files" && n !== ".DS_Store" && !pending.test(n))
        .sort()
    : [];
  for (const name of names) {
    if (!folder || name !== filename(++count))
      throw new Error(
        "Reconcile conflicting or missing assessment history before saving.",
      );
    const bytes = await readNoFollow(join(folder, name), 256 * 1024);
    const value = parseJsonText(bytes, "safe-integers");
    if (!isRecord(value)) throw new Error("Invalid assessment checkpoint.");
    const { schemaVersion, identity, id: stored, definition, ...body } = value;
    const work = request(body, true);
    if (
      schemaVersion !== 1 ||
      stored !== id ||
      serialize(identity) !== serialize(mod.identity) ||
      typeof definition !== "string" ||
      !hash.test(definition) ||
      work.previous !== digest ||
      (checkpoint && work.kind !== checkpoint.kind)
    )
      throw new Error(
        "Check assessment checkpoint identity, offering and previous receipt.",
      );
    checkpoint = entry(mod, id, work, definition);
    if (serialize(checkpoint) !== bytes)
      throw new Error("Unexpected assessment checkpoint contents.");
    digest = sha256(bytes);
  }
  return { count, digest, checkpoint };
}

async function publish(folder: string, revision: number, body: string) {
  const stage = join(folder, `.pending-${randomUUID()}`);
  const handle = await open(stage, "wx", 0o600);
  const original = await handle.stat({ bigint: true });
  const owned = async () => {
    const current = await lstat(stage, { bigint: true });
    return (
      current.isFile() &&
      current.dev === original.dev &&
      current.ino === original.ino
    );
  };
  try {
    await handle.writeFile(body);
    await handle.sync();
    if ((await readNoFollow(stage, 256 * 1024)) !== body || !(await owned()))
      throw new Error("The staged assessment checkpoint changed.");
    try {
      await link(stage, join(folder, filename(revision)));
      return true;
    } catch (error) {
      if (!isRecordError(error, "EEXIST")) throw error;
      return false;
    }
  } finally {
    await handle.close();
    if (await owned()) await unlink(stage);
  }
}

export async function assessment(
  root: string,
  id?: string,
  input?: unknown,
  reviewed?: string,
) {
  const mod = await selectedModule(root);
  if (id === undefined) {
    const folder = await directory(root, base);
    const cases = folder
      ? (await readdir(folder)).filter((n) => n !== ".DS_Store").sort()
      : [];
    for (const name of cases) {
      if (!caseName.test(name) || !(await directory(root, [...base, name])))
        throw new Error("Unexpected assessment case.");
    }
    return { identity: mod.identity, cases };
  }
  if (!caseName.test(id))
    throw new Error("Use a lowercase assessment case name.");
  const parts = [...base, id];
  const prior = await history(await directory(root, parts), mod, id);
  if (input === undefined) {
    const drift: string[] = [];
    for (const file of prior.checkpoint?.files ?? []) {
      try {
        if ((await checkedFile(root, file.path)) === file.sha256) continue;
      } catch {}
      drift.push(file.path);
    }
    return {
      ...prior,
      drift,
      definitionChanged:
        !!prior.checkpoint && mod.definition !== prior.checkpoint.definition,
    };
  }
  const work = request(input);
  const last = prior.checkpoint;
  if (
    (last &&
      (last.kind !== work.kind ||
        (work.previous !== prior.digest && work.previous !== last.previous))) ||
    (!last && work.previous !== null)
  )
    throw new Error("Reopen the previous assessment checkpoint.");
  const files = [];
  for (const { path, role } of work.files) {
    checkHome(mod, id, work.kind, path, role);
    files.push({ path, role, sha256: await checkedFile(root, path) });
  }
  const same =
    last &&
    serialize(entry(mod, id, { ...work, previous: last.previous, files })) ===
      serialize(last);
  if (!same && work.previous !== prior.digest)
    throw new Error("Reopen the previous assessment checkpoint.");
  const checkpoint = same ? last : entry(mod, id, { ...work, files });
  const body = serialize(checkpoint);
  if (Buffer.byteLength(body) > 256 * 1024)
    throw new Error("Shorten the assessment checkpoint.");
  const digest = sha256(body);
  if (reviewed === undefined) return { checkpoint, digest, changed: !same };
  if (reviewed !== digest)
    throw new Error(
      "Assessment differs from the reviewed plan. Reopen and review.",
    );
  let changed = false;
  if (!same) {
    const folder = await directory(root, parts, true);
    if (!folder) throw new Error("Missing assessment directory.");
    changed = await publish(folder, prior.count + 1, body);
    const readback = await history(folder, mod, id);
    if (readback.digest !== digest)
      throw new Error(
        "Inspect the changed assessment history before retrying.",
      );
  }
  return { checkpoint, digest, changed };
}
