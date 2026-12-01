import { type BigIntStats, constants } from "node:fs";
import { open } from "node:fs/promises";
import {
  maximumVerificationBytes,
  VerificationFailure,
  malformed,
} from "./packets.js";

export async function readVerificationInput(
  path: string,
  observeFile?: (metadata: BigIntStats) => void,
): Promise<Uint8Array> {
  if (path === "-") return collect(process.stdin);
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
  );
  try {
    const metadata = await file.stat({ bigint: true });
    if (!metadata.isFile())
      malformed("Verification inputs must be ordinary files.");
    if (metadata.size > maximumVerificationBytes)
      overflow(Number(metadata.size));
    observeFile?.(metadata);
    const raw = await collect(
      file.createReadStream({ autoClose: false, start: 0 }),
    );
    if (observeFile) observeFile(await file.stat({ bigint: true }));
    return raw;
  } finally {
    await file.close();
  }
}

function overflow(actualBytes: number): never {
  throw new VerificationFailure({
    kind: "packet-overflow",
    direction: "request",
    actualBytes,
    limitBytes: maximumVerificationBytes,
  });
}

async function collect(stream: AsyncIterable<Buffer>): Promise<Uint8Array> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of stream) {
    size += part.byteLength;
    if (size > maximumVerificationBytes) overflow(size);
    parts.push(part);
  }
  return Buffer.concat(parts, size);
}
