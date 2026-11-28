import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function checkFormalBindings() {
  const skills = ".agents/skills";
  const root = await realpath(".");
  const diagnostics = [];
  const sources = new Map();
  const directories = (await readdir(skills, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
  let formalSkills = 0;
  let bindings = 0;

  for (const name of directories) {
    const directory = `${skills}/${name}`;
    const files = (await readdir(directory, { withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map(({ name }) => name);
    if (!files.some((file) => file.endsWith(".tla"))) continue;
    formalSkills += 1;
    if (!files.some((file) => file.endsWith("chart.mmd")))
      diagnostics.push(`${directory}: committed statechart missing`);
    if (
      !files.some((file) => file.endsWith(".cfg")) ||
      !files.some((file) => file.endsWith("view.mjs"))
    )
      diagnostics.push(
        `${directory}: statechart configuration or view missing`,
      );
    const manifests = ["coverage.json", "bindings.json"].filter((file) =>
      files.includes(file),
    );
    if (manifests.length !== 1) {
      diagnostics.push(`${directory}: expected one source binding manifest`);
      continue;
    }
    const manifest = `${directory}/${manifests[0]}`;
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
  if (formalSkills === 0) diagnostics.push("No TLA+ skills found");
  if (diagnostics.length > 0) throw new Error(diagnostics.join("\n"));
  return { formalSkills, bindings };
}

function parseBindings(contents) {
  try {
    const manifest = JSON.parse(contents);
    const entries = [
      ...Object.entries(manifest.sourceBlobs ?? {}).map(([path, hash]) => [
        path,
        "gitBlob",
        hash,
      ]),
      ...Object.entries(manifest.sourceHashes ?? {}).map(([path, hash]) => [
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

async function sourceDigests(root, path) {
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
