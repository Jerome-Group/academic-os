import { lstat, readdir, readFile, rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "dist");
const config = JSON.parse(await readFile(join(root, "tsconfig.json"), "utf8"));
if (config.compilerOptions?.outDir !== "dist")
  throw new Error(
    "Refusing to clean build output. tsconfig.json must target dist.",
  );

const existing = await lstat(output).catch((error) => {
  if (error.code === "ENOENT") return undefined;
  throw error;
});
if (existing !== undefined) {
  if (!existing.isDirectory()) refuse(output);
  const generated = [];
  let preserveDirectory = false;
  for (const entry of await readdir(output, { withFileTypes: true })) {
    const path = join(output, entry.name);
    if (entry.name === ".DS_Store" && entry.isFile()) {
      preserveDirectory = true;
      continue;
    }
    if (!["src", "test"].includes(entry.name) || !entry.isDirectory())
      refuse(path);
    await inspectArtifacts(path);
    generated.push(path);
  }
  for (const path of generated) await rm(path, { recursive: true });
  if (!preserveDirectory) await rmdir(output);
}

async function inspectArtifacts(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.name === ".DS_Store") {
      if (!entry.isFile()) refuse(path);
    } else if (entry.isDirectory()) await inspectArtifacts(path);
    else if (
      !entry.isFile() ||
      (!/\.(js|d\.ts)$/u.test(entry.name) &&
        path !==
          join(
            output,
            "src/controls-publication/native/publication-native.node",
          ) &&
        path !== join(output, "src/controls-publication/release.json") &&
        path !==
          join(output, "src/controls-publication/runtime-integrity.json") &&
        path !== join(output, "src/module-activity/release.json") &&
        path !== join(output, "src/module-verification/release/anchor.json") &&
        path !== join(output, "src/module-verification/release/package.json") &&
        path !==
          join(output, "src/migration/native-inventory/native/scan.native") &&
        path !== join(output, "src/migration/native-inventory/native/scan.c") &&
        path !==
          join(output, "src/migration/native-inventory/native/scan-core.c") &&
        path !==
          join(output, "src/migration/native-inventory/native/scan-core.h"))
    )
      refuse(path);
  }
}

function refuse(path) {
  throw new Error(`Refusing to clean build output. Unsupported entry ${path}.`);
}
