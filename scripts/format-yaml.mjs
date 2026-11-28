import { execFileSync } from "node:child_process";
import {
  chmod,
  lstat,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { serialize } from "node:v8";
import { parseDocument } from "yaml";

const formatting = { indent: 2, flowCollectionPadding: false, lineWidth: 0 };
const parser = {
  version: "1.2",
  strict: true,
  uniqueKeys: true,
  intAsBigInt: true,
};
const organizationWorkflow = ".github/workflows/conformance.yml";

function parse(path, source) {
  const document = parseDocument(source, parser);
  const issue = document.errors[0] ?? document.warnings[0];
  if (issue !== undefined) throw new Error(`${path}: ${issue.code}`);
  return document;
}

async function plan(root, path) {
  const target = resolve(root, path);
  const info = await lstat(target);
  if (!info.isFile() || (await realpath(target)) !== target)
    throw new Error(`${path}: expected an ordinary file in the checkout`);

  const before = await readFile(target);
  const source = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(before);
  const document = parse(path, source);
  const formatted = document.toString(formatting);
  if (source === formatted) return null;
  if (path === organizationWorkflow)
    throw new Error(
      `${path}: format drift must be corrected in the organisation workflow`,
    );

  const roundTrip = parse(path, formatted);
  const originalValues = serialize(document.toJS({ mapAsMap: true }));
  const formattedValues = serialize(roundTrip.toJS({ mapAsMap: true }));
  if (
    !originalValues.equals(formattedValues) ||
    roundTrip.toString(formatting) !== formatted
  )
    throw new Error(`${path}: formatting changes the document values or order`);
  return { target, path, before, formatted, mode: info.mode & 0o777 };
}

async function apply({ target, path, before, formatted, mode }) {
  const parent = dirname(target);
  const temporary = await mkdtemp(join(parent, ".format-yaml-"));
  const output = join(temporary, "content");
  try {
    await writeFile(output, formatted, { flag: "wx", mode: 0o600 });
    await chmod(output, mode);
    if (
      (await realpath(target)) !== target ||
      !(await readFile(target)).equals(before)
    )
      throw new Error(`${path}: file changed during formatting`);
    await rename(output, target);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function main() {
  const mode = process.argv[2];
  if (process.argv.length !== 3 || (mode !== "--check" && mode !== "--write"))
    throw new Error("Usage: node scripts/format-yaml.mjs --check|--write");
  const root = await realpath(process.cwd());
  const listing = execFileSync(
    "git",
    [
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      "*.yaml",
      "*.yml",
    ],
    { cwd: root, encoding: "utf8" },
  );
  const paths = [...new Set(listing.split("\0").filter(Boolean))].sort();
  const updates = [];
  for (const path of paths) {
    const update = await plan(root, path);
    if (update !== null) updates.push(update);
  }
  if (mode === "--write") {
    for (const update of updates) await apply(update);
  } else if (updates.length > 0) {
    throw new Error(
      `YAML format drift:\n${updates.map(({ path }) => path).join("\n")}`,
    );
  }
  process.stdout.write(`Checked ${paths.length} YAML files.\n`);
}

try {
  await main();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
