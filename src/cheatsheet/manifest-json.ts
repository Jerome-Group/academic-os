import { readdir } from "node:fs/promises";
import { dirname } from "node:path";
import { readCheatsheetModuleText } from "./exact-text.js";
import { parseCheatsheetManifest } from "./manifest.js";
import { resolveModuleFile } from "./module-path.js";

export async function readCheatsheetManifestDocument(input: {
  moduleRoot: string;
  manifestPath: string;
}) {
  const { moduleRoot, manifestPath } = input;
  if (!manifestPath.endsWith("/manifest.json"))
    throw new Error("Use the exact support manifest.json path.");
  const read = await readCheatsheetModuleText(moduleRoot, manifestPath);
  const manifest = parseCheatsheetManifest(read.text);
  if (manifestPath !== `${manifest.artifact.support}/manifest.json`)
    throw new Error("Use the exact artifact support manifest.json path.");
  const file = await resolveModuleFile(moduleRoot, manifestPath);
  const names = (await readdir(dirname(file))).filter((name) =>
    /^manifest\.(?:json|ya?ml)$/iu.test(name),
  );
  if (names.length !== 1 || names[0] !== "manifest.json")
    throw new Error(
      "Competing or incorrectly named manifest. Keep only manifest.json in the artifact support folder.",
    );
  return { ...read, manifest };
}
