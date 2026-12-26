import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { isContainedBy } from "../mounted/is-contained-by.js";
import {
  independentFile,
  readBytesNoFollow,
} from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { type Publisher, stageExclusive } from "./publication.js";

export const sha = z.string().regex(/^[a-f0-9]{64}$/u);
export function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

const crop = z
  .object({
    name: z.string().regex(/^[a-f0-9]{64}\.(?:png|jpg)$/u),
    path: z.string(),
    sha256: sha,
  })
  .refine((item) => item.name.slice(0, 64) === item.sha256);
export const lessonFields = z.union([
  z.object({
    markdownPath: z.string(),
    markdownSha256: sha,
    assets: z.array(crop),
  }),
  z.object({
    markdownPath: z.undefined().optional(),
    markdownSha256: z.undefined().optional(),
    assets: z.undefined().optional(),
  }),
]);

export async function sourcePath(root: string, path: string) {
  if (
    !isAbsolute(path) ||
    /[\r\n\0]/u.test(path) ||
    path === root ||
    !isContainedBy(root, path) ||
    (await realpath(path)) !== path
  )
    throw new Error(
      "Recording paths must identify ordinary files inside this site.",
    );
  return path;
}

type Crop = z.infer<typeof crop>;
export function checkIllustrations(body: string, assets: Crop[]) {
  const unseen = new Set(assets.map((asset) => asset.name));
  if (unseen.size !== assets.length)
    throw new Error("A crop appears more than once in the manifest.");
  const text = body.replace(/```[\s\S]*?```|`[^`\n]+`/gu, "");
  const rest = text.replace(
    /!\[[^\]\n]*\]\(\.\/assets\/([a-f0-9]{64}\.(?:png|jpg))\)/gu,
    (_, name: string) => {
      if (!unseen.delete(name))
        throw new Error("The lesson repeats or refers to an unlisted image.");
      return "";
    },
  );
  const prose = rest.replace(
    /\$\$[\s\S]*?\$\$|\$[^$\n]*?\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/gu,
    "",
  );
  if (
    unseen.size ||
    /!\[|(?:https?|file):\/\/|\\(?:href|includegraphics|url)\s*\{|<\/?(?:script|iframe|object|embed|svg|img|video|audio)\b/iu.test(
      rest,
    ) ||
    /\[[^\]\n]*\](?:\(|\[)|^\s*\[[^\]\n]+\]:|<\/?[a-zA-Z][^>\n]*>/imu.test(
      prose,
    )
  )
    throw new Error("Use only the declared board images in the Markdown body.");
}

const limit = 16 * 1024 * 1024;
async function bytes(path: string) {
  await independentFile(path);
  if ((await realpath(path)) !== path)
    throw new Error("Use a regular file for each lesson attachment.");
  return readBytesNoFollow(path, limit + 16384);
}
export async function restoreAttachment(
  publisher: Publisher,
  path: string,
  contents: Buffer,
  preview: boolean,
) {
  const confirm = async (p: string) => {
    if (!(await bytes(p)).equals(contents))
      throw new Error(
        `Preserved a conflicting lesson attachment. Check ${path}`,
      );
  };
  if (await optionalLstat(path)) {
    await confirm(path);
    return false;
  }
  if (!preview) {
    await stageExclusive(
      await publisher(),
      path,
      (file) => file.writeFile(contents),
      confirm,
    );
    await confirm(path);
  }
  return true;
}

export async function restoreCrops(
  input: { publisher: Publisher; siteRoot: string; preview: boolean },
  directory: string,
  assets: Crop[],
) {
  let changed = false;
  for (const asset of assets) {
    const data = await bytes(await sourcePath(input.siteRoot, asset.path));
    const png = asset.name.endsWith(".png");
    if (
      sha256(data) !== asset.sha256 ||
      !(png
        ? data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
        : data[0] === 255 && data[1] === 216 && data[2] === 255)
    )
      throw new Error("Board image format or digest mismatch.");
    if (
      await restoreAttachment(
        input.publisher,
        join(directory, asset.name),
        data,
        input.preview,
      )
    )
      changed = true;
  }
  return changed;
}
