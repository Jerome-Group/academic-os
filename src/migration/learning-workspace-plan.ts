import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { loadModuleContract } from "../contract/load-module-contract.js";
import { interpolateModuleCode } from "../contract/pinned-documents.js";
import { sha256 } from "../controls/canonical-json.js";
import { readStrictJson } from "../controls/strict-json.js";
import { isRecord } from "../conformance/value-shape.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { line } from "./record-activation-plan.js";
import { readableSource, refusal } from "./record-activation-snapshot.js";

type Stamp = { dev: number; ino: number; mode: number; uid: number };
export type Observation =
  | { kind: "absent" }
  | { kind: "directory"; identity: Stamp }
  | { kind: "file"; identity: Stamp; sha256: string };
export type Entry = {
  path: string;
  kind: "directory" | "file";
  candidateSha256: string | null;
  before: Observation;
};
export type Plan = {
  schemaVersion: 1;
  module: string;
  semester: string;
  rootSha256: string;
  rootIdentity: unknown;
  selectorSha256: string;
  entries: Entry[];
};

export async function workspaceCandidates(module: string) {
  const contract = await loadModuleContract();
  const entries = new Map<string, Buffer | null>([["70 Learning", null]]);
  for (const [path, kind] of contract.learningWorkspace)
    entries.set(
      path,
      kind === "directory"
        ? null
        : Buffer.from(
            interpolateModuleCode(
              contract.learningWorkspaceFiles[path] ?? "",
              module,
            ),
          ),
    );
  for (const [path, contents] of Object.entries(
    contract.learningWorkspaceFiles,
  ))
    entries.set(path, Buffer.from(interpolateModuleCode(contents, module)));
  return new Map(
    [...entries].sort(
      ([left], [right]) =>
        left.split("/").length - right.split("/").length ||
        left.localeCompare(right, "en"),
    ),
  );
}
export async function observe(
  root: string,
  path: string,
  kind: "file" | "directory",
): Promise<Observation> {
  const parts = path.split("/");
  for (const [index] of parts.entries()) {
    const absolute = join(root, ...parts.slice(0, index + 1));
    const stat = await lstat(absolute).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return undefined;
      throw error;
    });
    if (stat === undefined) return { kind: "absent" };
    if (
      (await realpath(absolute)) !== absolute ||
      stat.isSymbolicLink() ||
      (index < parts.length - 1
        ? !stat.isDirectory()
        : kind === "directory"
          ? !stat.isDirectory()
          : !stat.isFile())
    )
      throw refusal(
        `Workspace path has incompatible kind or ancestry: ${path}.`,
      );
    await ensureMaterialized(absolute, "entry");
    if (index === parts.length - 1) {
      const identity = {
        dev: stat.dev,
        ino: stat.ino,
        mode: stat.mode,
        uid: stat.uid,
      };
      if (kind === "directory") return { kind, identity };
      const bytes = readableSource(
        await observeControlFiles(root, [path]),
        path,
      );
      const after = await lstat(absolute);
      if (
        stat.dev !== after.dev ||
        stat.ino !== after.ino ||
        stat.size !== after.size ||
        stat.mtimeMs !== after.mtimeMs
      )
        throw refusal("Workspace bytes changed while reading.");
      return { kind, identity, sha256: sha256(bytes) };
    }
  }
  throw refusal("Empty workspace path.");
}
export function parseObservation(bytes: Buffer): Observation {
  const read = readStrictJson(bytes, "workspace-observation");
  if (read.kind !== "read" || !isRecord(read.value))
    throw refusal("Invalid workspace observation.");
  const value = read.value;
  if (value.kind === "absent") return { kind: "absent" };
  const id = value.identity;
  if (
    !isRecord(id) ||
    ![id.dev, id.ino, id.mode, id.uid].every(
      (x) => typeof x === "number" && Number.isSafeInteger(x),
    ) ||
    typeof id.dev !== "number" ||
    typeof id.ino !== "number" ||
    typeof id.mode !== "number" ||
    typeof id.uid !== "number"
  )
    throw refusal("Invalid workspace identity.");
  const identity = { dev: id.dev, ino: id.ino, mode: id.mode, uid: id.uid };
  if (value.kind === "directory") return { kind: "directory", identity };
  if (
    value.kind === "file" &&
    typeof value.sha256 === "string" &&
    /^[a-f0-9]{64}$/u.test(value.sha256)
  )
    return { kind: "file", identity, sha256: value.sha256 };
  throw refusal("Invalid workspace observation kind.");
}
export function parsePlan(
  bytes: Buffer,
  candidates: Map<string, Buffer | null>,
): Plan {
  const read = readStrictJson(bytes, "workspace-plan");
  if (read.kind !== "read" || !isRecord(read.value))
    throw refusal("Invalid workspace plan.");
  const value = read.value;
  if (
    value.schemaVersion !== 1 ||
    typeof value.module !== "string" ||
    typeof value.semester !== "string" ||
    typeof value.rootSha256 !== "string" ||
    typeof value.selectorSha256 !== "string" ||
    !Array.isArray(value.entries)
  )
    throw refusal("Invalid workspace plan identity.");
  const entries = value.entries.map((entry: unknown): Entry => {
    if (
      !isRecord(entry) ||
      typeof entry.path !== "string" ||
      (entry.kind !== "file" && entry.kind !== "directory")
    )
      throw refusal("Invalid workspace entry.");
    const candidate = candidates.get(entry.path);
    if (
      candidate === undefined ||
      entry.kind !== (candidate === null ? "directory" : "file") ||
      entry.candidateSha256 !== (candidate === null ? null : sha256(candidate))
    )
      throw refusal("Workspace template set changed; stage a new plan.");
    const before = parseObservation(line(entry.before));
    if (before.kind !== "absent" && before.kind !== entry.kind)
      throw refusal("Invalid workspace entry precondition.");
    return {
      path: entry.path,
      kind: entry.kind,
      candidateSha256: candidate === null ? null : sha256(candidate),
      before,
    };
  });
  if (!line(entries.map((x) => x.path)).equals(line([...candidates.keys()])))
    throw refusal("Workspace plan does not cover the exact template set.");
  const plan: Plan = {
    schemaVersion: 1,
    module: value.module,
    semester: value.semester,
    rootSha256: value.rootSha256,
    rootIdentity: value.rootIdentity,
    selectorSha256: value.selectorSha256,
    entries,
  };
  if (!bytes.equals(line(plan)))
    throw refusal("Workspace plan is not canonical.");
  return plan;
}
