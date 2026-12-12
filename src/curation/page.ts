import { basename, dirname, join, relative } from "node:path";
import { sha256 } from "../checksum.js";
import type { Edition } from "../imports/records.js";
import { readNoFollow, resolveSafeFile } from "../mounted/read-safe-file.js";

export async function linkedPage(
  root: string,
  entry: Edition,
  destination: string,
  images: Map<string, string>,
) {
  const source = await resolveSafeFile(
    root,
    entry.relativePath.split("/"),
    "Issued page",
  );
  const raw = await readNoFollow(source, 2 * 1024 * 1024);
  if (sha256(raw) !== entry.sha256)
    throw new Error("The issued page changed. Refresh the course and retry.");
  if (
    /<(?:script|iframe|object|img|embed|form)\b|(?:javascript|data|file):\/\/|!\[[^\]]*\]\s*\[/iu.test(
      raw,
    )
  )
    throw new Error(
      "Keep this page private. Review the active or externally linked content before filing.",
    );
  let remaining = raw.match(/!\[/gu)?.length ?? 0;
  const text = raw.replace(
    /(!\[[^\]\n]*\]\()(?:<([^>\r\n]+)>|([^\s)<>]+))\)/gu,
    (_, prefix: string, quoted: string | undefined, plain: string) => {
      remaining--;
      const encoded = quoted ?? plain;
      const name = decodeURIComponent(encoded);
      const file = images.get(join(dirname(entry.relativePath), name));
      if (
        !file ||
        basename(name) !== name ||
        !/^[^/\\]+\.(?:png|jpe?g)$/iu.test(name)
      )
        throw new Error(
          "File the page together with its verified local figures. Confirm the missing image reference.",
        );
      return (
        prefix +
        "<" +
        relative(dirname(destination), file)
          .split("/")
          .map(encodeURIComponent)
          .join("/") +
        ">)"
      );
    },
  );
  if (remaining)
    throw new Error("Check the image references before filing this page.");
  return { text, digest: sha256(text), size: Buffer.byteLength(text) };
}
