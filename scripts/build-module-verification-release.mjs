import { createHash } from "node:crypto";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import {
  encodeCanonicalJson,
  freezeBytes,
} from "../dist/src/controls/canonical-json.js";
import {
  readJson,
  parseVerification,
} from "../dist/src/module-verification/packets.js";
import { releaseAnchor } from "../dist/src/module-verification/release.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const destination = join(root, "dist/src/module-verification/release");
const asset = async (folder, name) => ({
  path: name,
  content: freezeBytes(await readFile(join(root, folder, name))),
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
if (
  importPaths.some((path) =>
    /^src\/(?:drive|tasks|mounted|routine|controls-publication)\//u.test(path),
  )
)
  throw new Error("Module verification imports a provider or mounted owner.");
const sourcePaths = importPaths
  .filter((path) => !path.startsWith("node_modules/"))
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
    const bytes = await readFile(join(root, path));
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
  lockfile: freezeBytes(await readFile(join(root, "package-lock.json"))),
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
