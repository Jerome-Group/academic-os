import { deepStrictEqual } from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function checkFormalBindings() {
  const skills = ".agents/skills";
  const root = await realpath(".");
  const diagnostics = [];
  const sources = new Map();
  const { subsystems } = JSON.parse(await readFile("repo-schema.json", "utf8"));
  const directories = (await readdir(skills, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
  const formalSkills = [];
  let bindings = 0;

  for (const name of directories) {
    const directory = `${skills}/${name}`;
    const files = (await readdir(directory, { withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map(({ name }) => name);
    const formal = subsystems[name]?.formal;
    const modeled = files.some((file) => file.endsWith(".tla"));
    if (!modeled && !formal) continue;
    formalSkills.push(name);
    if (!files.includes("SKILL.md"))
      diagnostics.push(`${directory}: SKILL.md missing`);
    if (formal?.kind !== "stateless") {
      if (!(await chartExists(root, skills, formal?.chart)))
        diagnostics.push(`${directory}: important flow statechart missing`);
      else await checkChartStructure(formal.chart);
      if (!modeled || !files.some((file) => file.endsWith(".cfg")))
        diagnostics.push(`${directory}: model or configuration missing`);
      if (
        formal?.chart?.startsWith(`${directory}/`) &&
        !files.some((file) => file.endsWith("view.mjs"))
      )
        diagnostics.push(`${directory}: statechart view missing`);
    }
    const manifests = ["coverage.json", "bindings.json"].filter((file) =>
      files.includes(file),
    );
    if (manifests.length !== 1) {
      diagnostics.push(`${directory}: expected one source binding manifest`);
      continue;
    }
    const nested = (await readdir(directory, { recursive: true }))
      .filter(
        (file) =>
          file.includes("/") &&
          /(?:^|\/)(coverage|bindings)\.json$/u.test(file),
      )
      .sort();
    for (const manifest of [...manifests, ...nested].map(
      (file) => `${directory}/${file}`,
    )) {
      const declared = parseBindings(await readFile(manifest, "utf8"));
      if (declared === undefined) {
        diagnostics.push(`${manifest}: invalid or empty source bindings`);
        continue;
      }
      for (const [path, algorithm, expected] of declared) {
        bindings += 1;
        let actual = sources.get(path);
        if (actual === undefined) {
          actual = await sourceDigests(root, path);
          sources.set(path, actual);
        }
        if (actual[algorithm] !== expected)
          diagnostics.push(`${manifest}: ${path} ${algorithm} binding differs`);
      }
    }
  }
  if (diagnostics.length > 0) throw new Error(diagnostics.join("\n"));
  await checkFeatureMap(skills, formalSkills);
  return { formalSkills: formalSkills.length, bindings };
}

async function chartExists(root, skills, path) {
  if (
    typeof path !== "string" ||
    !path.startsWith(`${skills}/`) ||
    posix.normalize(path) !== path ||
    !path.endsWith(".mmd")
  )
    return false;
  const absolute = resolve(root, path);
  const entry = await lstat(absolute).catch(() => undefined);
  return entry?.isFile() && (await realpath(absolute)) === absolute;
}

async function checkChartStructure(path) {
  const source = await readFile(path, "utf8");
  const edges = new Map();
  const declared = new Set();
  for (const line of source.split("\n")) {
    const state = /^\s*state\s+(?:"[^"]+"\s+as\s+)?([\w-]+)\s*$/u.exec(line);
    if (state) declared.add(state[1]);
    if (!line.includes("-->")) continue;
    const match =
      /^\s*(\[\*\]|[\w-]+)\s*-->\s*(\[\*\]|[\w-]+)\s*(?::.*)?$/u.exec(line);
    if (!match)
      throw new Error(`${path}: expected a state transition, found ${line}`);
    const [, from, to] = match;
    if (!edges.has(from)) edges.set(from, []);
    edges.get(from).push(to);
  }
  if (!/^stateDiagram-v2\s*$/mu.test(source) || !edges.has("[*]"))
    throw new Error(`${path}: start the flow with [*] --> initialState`);
  const reached = new Set(["[*]"]);
  for (const state of reached)
    for (const next of edges.get(state) ?? []) reached.add(next);
  for (const state of edges.keys())
    if (!reached.has(state))
      throw new Error(`${path}: unreachable transition from ${state}`);
  for (const state of declared)
    if (!reached.has(state))
      throw new Error(`${path}: unreachable declared state ${state}`);
}

async function checkFeatureMap(skills, formalSkills) {
  const directory = `${skills}/verify`;
  const path = `${directory}/feature-map.json`;
  const map = JSON.parse(await readFile(path, "utf8"));
  if (map.schemaVersion !== 1 || !map.features)
    throw new Error(`${path}: expected a version 1 feature map`);

  const featurePages = (
    await readdir(`${directory}/features`, { withFileTypes: true })
  )
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith(".md") &&
        entry.name !== "README.md",
    )
    .map(({ name }) => name.slice(0, -3))
    .sort();
  const features = Object.entries(map.features);
  deepStrictEqual(
    features.map(([name]) => name).sort(),
    featurePages,
    `${path}: feature IDs must match the journey pages`,
  );
  for (const [name, feature] of features) {
    const standalone =
      typeof feature?.entryPoint === "string" &&
      (feature.entryPoint.startsWith("bin/academic-os repo-verify ") ||
        feature.entryPoint.startsWith("bin/academic-os repo-history "));
    if (
      !isIdList(feature?.workflows, standalone) ||
      !isIdList(feature?.formalSkills)
    )
      throw new Error(
        `${path}: ${name} requires distinct workflow and formal skill IDs`,
      );
    if (
      typeof feature.entryPoint !== "string" ||
      !feature.entryPoint.startsWith("bin/academic-os ") ||
      typeof feature.observation !== "string" ||
      !feature.observation.trim()
    )
      throw new Error(
        `${path}: ${name} requires an entry point and observation`,
      );
  }

  deepStrictEqual(
    features.flatMap(([, feature]) => feature.formalSkills).sort(),
    formalSkills,
    `${path}: assign each on-disk formal skill to exactly one feature`,
  );
}

function isIdList(value, allowEmpty = false) {
  return (
    Array.isArray(value) &&
    (allowEmpty || value.length > 0) &&
    value.every(
      (id) => typeof id === "string" && /^[a-z][a-z0-9-]*$/u.test(id),
    ) &&
    new Set(value).size === value.length
  );
}

function parseBindings(contents) {
  try {
    const manifest = JSON.parse(contents);
    const guarded = manifest.guardedRun;
    const sourceHashes =
      guarded === undefined ? manifest.sourceHashes : guarded.sourceHashes;
    if (
      guarded !== undefined &&
      (typeof guarded.productRevision !== "string" ||
        !/^[a-f0-9]{40}$/u.test(guarded.productRevision) ||
        !sourceHashes ||
        Object.keys(sourceHashes).length === 0)
    )
      return undefined;
    const entries = [
      ...Object.entries(manifest.sourceBlobs ?? {}).map(([path, hash]) => [
        path,
        "gitBlob",
        hash,
      ]),
      ...Object.entries(sourceHashes ?? {}).map(([path, hash]) => [
        path,
        "sha256",
        hash,
      ]),
      ...(Array.isArray(manifest.files)
        ? []
        : Object.entries(manifest.files ?? {}).flatMap(([path, value]) => [
            [path, "gitBlob", value.gitBlob],
            [path, "sha256", value.sha256],
          ])),
    ];
    if (
      entries.length === 0 ||
      entries.some(
        ([path, algorithm, hash]) =>
          !path ||
          path.includes("\\") ||
          path.split("/").some((part) => ["", ".", ".."].includes(part)) ||
          posix.normalize(path) !== path ||
          typeof hash !== "string" ||
          !(
            algorithm === "gitBlob" ? /^[a-f0-9]{40}$/u : /^[a-f0-9]{64}$/u
          ).test(hash),
      )
    )
      return undefined;
    return entries.sort(([left], [right]) =>
      left < right ? -1 : Number(left > right),
    );
  } catch {
    return undefined;
  }
}

export async function sourceDigests(root, path) {
  const absolute = resolve(root, path);
  try {
    if (
      !(await lstat(absolute)).isFile() ||
      (await realpath(absolute)) !== absolute
    )
      return {};
    const bytes = await readFile(absolute);
    return {
      gitBlob: createHash("sha1")
        .update(`blob ${bytes.byteLength}\0`)
        .update(bytes)
        .digest("hex"),
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { formalSkills, bindings } = await checkFormalBindings();
  console.log(
    `${formalSkills} formal skills and ${bindings} source bindings match.`,
  );
}
