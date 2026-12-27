import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";

function sameFile(before, after) {
  return (
    after.isFile() &&
    before.dev === after.dev &&
    before.ino === after.ino &&
    before.size === after.size &&
    before.mtimeNs === after.mtimeNs &&
    before.ctimeNs === after.ctimeNs
  );
}

export async function readExact(path, consume, maximumBytes) {
  if ((await realpath(path)) !== path) throw new Error("Linked path.");
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const before = await file.stat({ bigint: true });
    if (
      !before.isFile() ||
      before.size === 0n ||
      (maximumBytes !== undefined && before.size > BigInt(maximumBytes))
    )
      throw new Error("Expected ordinary, nonempty bytes.");
    let bytes = 0n;
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      bytes += BigInt(chunk.length);
      if (bytes > before.size) throw new Error("File grew during its read.");
      consume(chunk);
    }
    if (
      bytes !== before.size ||
      !sameFile(before, await file.stat({ bigint: true })) ||
      !sameFile(before, await lstat(path, { bigint: true })) ||
      (await realpath(path)) !== path
    )
      throw new Error("File changed during its read.");
  } finally {
    await file.close();
  }
}

// Keep Finish transport’s unique-key rule in the copied, dependency-free helper.
export function parseJson(source) {
  const value = JSON.parse(source);
  const containers = [];
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (character === "{") containers.push(new Set());
    else if (character === "[") containers.push(null);
    else if (character === "}" || character === "]") containers.pop();
    else if (character === '"') {
      const start = index;
      while (++index < source.length) {
        if (source[index] === "\\") index++;
        else if (source[index] === '"') break;
      }
      let next = index + 1;
      while (/\s/u.test(source[next] ?? "x")) next++;
      if (source[next] !== ":") continue;
      const key = JSON.parse(source.slice(start, index + 1));
      const keys = containers.at(-1);
      if (keys.has(key)) throw new SyntaxError("Duplicate JSON object key.");
      keys.add(key);
    }
  }
  return value;
}

export async function academicRoot(selected) {
  if (!isAbsolute(selected) || !(await lstat(selected)).isDirectory())
    throw new Error("Select one ordinary academic root.");
  return realpath(selected);
}

export async function readDefinition(root, research) {
  const path = research
    ? "00 Project Admin/10 Project Definition.json"
    : "00 Module Admin/10 Module Definition.json";
  const chunks = [];
  await readExact(
    join(root, path),
    (chunk) => chunks.push(chunk),
    8 * 1024 * 1024,
  );
  const bytes = Buffer.concat(chunks);
  const value = parseJson(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
  const folder = research ? value?.project?.folder : value?.module?.code;
  const researchProject = value?.project?.key;
  if (
    folder !== basename(root) ||
    (research &&
      (typeof researchProject !== "string" || researchProject.length === 0))
  )
    throw new Error("The Definition does not identify the selected folder.");
  return {
    ...(research ? { researchProject } : { module: folder }),
    definitionSha256: createHash("sha256").update(bytes).digest("hex"),
  };
}
