import { createHash } from "node:crypto";
import {
  readFile,
  readdir,
  mkdir,
  realpath,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import {
  encodeCanonicalJson,
  freezeBytes,
} from "../dist/src/controls/canonical-json.js";
import { safeRelativePath } from "../dist/src/controls/safe-relative-path.js";
import {
  readJson,
  parseVerification,
} from "../dist/src/module-verification/packets.js";
import { releaseAnchor } from "../dist/src/module-verification/release.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const destination = join(root, "dist/src/module-verification/release");
const checkout = await realpath(root);
const dependencies = await realpath(join(root, "node_modules"));

function inside(parent, path) {
  const suffix = relative(parent, path);
  return (
    suffix !== "" &&
    suffix !== ".." &&
    !suffix.startsWith(".." + sep) &&
    !isAbsolute(suffix)
  );
}

const sourceRoots = await Promise.all(
  ["src", "scripts"].map((path) => realpath(join(checkout, path))),
);
if (
  checkout === dependencies ||
  inside(dependencies, checkout) ||
  sourceRoots.some(
    (source) =>
      !inside(checkout, source) ||
      source === dependencies ||
      inside(source, dependencies) ||
      inside(dependencies, source),
  )
)
  throw new Error("The dependency installation overlaps checkout sources.");

async function readCheckout(path) {
  const physical = await realpath(resolve(checkout, path));
  if (
    !safeRelativePath(path) ||
    !inside(checkout, physical) ||
    inside(dependencies, physical)
  )
    throw new Error(
      "A verification release source is outside the checkout source tree.",
    );
  return readFile(physical);
}

const asset = async (folder, name) => ({
  path: name,
  content: freezeBytes(await readCheckout(`${folder}/${name}`)),
});
const assets = async (folder, extension) =>
  Promise.all(
    (await readdir(join(root, folder)))
      .filter((name) => name.endsWith(extension))
      .sort()
      .map((name) => asset(folder, name)),
  );

const settings = {
  absWorkingDir: root,
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  legalComments: "none",
  minify: true,
  metafile: true,
  write: false,
  banner: {
    js: "import { createRequire as __aosCreateRequire } from 'node:module';const require=__aosCreateRequire(import.meta.url);",
  },
};
const portable = await build({
  ...settings,
  entryPoints: ["src/module-verification/portable-entry.ts"],
});
const compiler = await build({
  ...settings,
  entryPoints: [
    "src/module-verification/compile-command.ts",
    "src/module-verification/compile-tool.ts",
  ],
  outdir: "verification-closure",
});
const runner = portable.outputFiles[0].contents;
const importPaths = [
  ...new Set([
    ...Object.keys(portable.metafile.inputs),
    ...Object.keys(compiler.metafile.inputs),
  ]),
].sort();
const providerOwner =
  /^src\/(?:drive|tasks|mounted|routine|controls-publication)\//u;
const repositoryInputs = (
  await Promise.all(
    importPaths.map(async (path) => {
      const physical = await realpath(resolve(root, path));
      if (
        providerOwner.test(path) ||
        providerOwner.test(relative(checkout, physical).split(sep).join("/"))
      )
        throw new Error(
          "Module verification imports a provider or mounted owner.",
        );
      if (inside(dependencies, physical)) return undefined;
      if (!safeRelativePath(path) || !inside(checkout, physical))
        throw new Error(
          "A verification import is outside the checkout and installed dependencies.",
        );
      return path;
    }),
  )
).filter((path) => path !== undefined);
const sourcePaths = repositoryInputs
  .concat(
    "package.json",
    "scripts/clean-build-output.mjs",
    "src/cli.ts",
    "tsconfig.json",
    "scripts/build-module-verification-release.mjs",
    "src/operations/dispatch-mcp-message.ts",
    "src/operations/parse-transport-json.ts",
    "src/operations/run-operations-server.ts",
    "src/operations/serve-operations.ts",
  )
  .sort();
const sources = await Promise.all(
  sourcePaths.map(async (path) => {
    const bytes = await readCheckout(path);
    return {
      path,
      identity: {
        kind: "git",
        gitBlob: createHash("sha1")
          .update(`blob ${bytes.byteLength}\0`)
          .update(bytes)
          .digest("hex"),
      },
      content: freezeBytes(bytes),
    };
  }),
);
const { values } = parseArgs({
  options: { "latex-recipe": { type: "string" } },
});
const toolRecipes = [];
if (values["latex-recipe"] !== undefined) {
  if (!isAbsolute(values["latex-recipe"]))
    throw new Error("Use an absolute fixed TeX authority path.");
  const recipe = parseVerification(
    readJson(await readFile(values["latex-recipe"])),
    "ToolRecipe",
  );
  if (recipe.kind !== "latex-portable/1")
    throw new Error("Expected the approved TeX recipe.");
  toolRecipes.push(recipe);
}
const packet = {
  protocol: "module-verification-release/1",
  nodeMajor: 24,
  sources,
  lockfile: freezeBytes(await readCheckout("package-lock.json")),
  schemas: await assets("src/controls/schemas", ".json"),
  templates: await assets("src/module-verification/templates", ".md"),
  runner: freezeBytes(runner),
  runtimeDescriptor: freezeBytes(
    encodeCanonicalJson({
      protocol: "module-verification-runtime/1",
      executable: true,
      scope: toolRecipes.length ? "synthetic-run-with-latex" : "read-only-run",
    }),
  ),
  toolRecipes,
};
const anchor = releaseAnchor(packet);
await mkdir(destination, { recursive: true, mode: 0o700 });
await writeFile(
  join(destination, "package.json"),
  encodeCanonicalJson(packet),
  { mode: 0o600 },
);
await writeFile(join(destination, "anchor.json"), encodeCanonicalJson(anchor), {
  mode: 0o600,
});
process.stdout.write(
  JSON.stringify({
    release: anchor.release,
    runner: anchor.runner,
    sourceCount: sources.length,
  }) + "\n",
);
