import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import { sha256, sha256Bytes } from "../checksum.js";
import {
  type FileIdentity,
  identity,
  runNativeRename,
} from "../native-rename.js";
import { optionalLstat } from "./seed-file.js";

export function mountedPublicationPaths(path: string) {
  return {
    marker: markerPath(path),
    capture: join(dirname(path), `.pinned-stage-${randomUUID()}.tmp`),
  };
}

function markerPath(path: string) {
  return join(
    dirname(path),
    `.pinned-refresh-${sha256(basename(path))}.pending`,
  );
}

export async function assertNoMountedPublication(path: string) {
  const marker = markerPath(path);
  if (await optionalLstat(marker)) throw held(marker);
}

function held(marker: string) {
  return new Error(
    `A pinned refresh is active or interrupted. Inspect ${marker} and its private journal before retrying.`,
  );
}

export type MountedPublicationResult =
  { kind: "published" } | { kind: "refused" | "unconfirmed"; evidence: string };

export async function publishMountedFile(input: {
  binary: string;
  path: string;
  contents: string;
  expectedSha256: string | null;
  paths: ReturnType<typeof mountedPublicationPaths>;
  readContents(): Promise<string | undefined>;
}): Promise<MountedPublicationResult> {
  const { capture, marker } = input.paths;
  const intended = sha256(input.contents);
  const checkExpected = async (staged: boolean) => {
    const fresh = await input.readContents();
    if ((fresh === undefined ? null : sha256(fresh)) === input.expectedSha256)
      return;
    throw new Error(
      input.expectedSha256 === null
        ? "the name was taken before this run could write it."
        : staged
          ? "the copy changed while its replacement was staged; nothing was published."
          : "the copy changed after it was read for this run; nothing was written.",
    );
  };
  const parent = dirname(input.path);
  let mayHavePublished = false;
  let verified = false;
  try {
    await assertNoMountedPublication(input.path);
    await checkExpected(false);
    const resolvedParent = await realpath(parent);
    const directory = await open(
      parent,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
    try {
      const root = identity(await directory.stat({ bigint: true }));
      await assertSameParent(parent, resolvedParent, root);
      const claim = await open(marker, "wx", 0o600).catch((error: unknown) => {
        if (hasCode(error, "EEXIST")) throw held(marker);
        throw error;
      });
      let stage: FileIdentity | undefined;
      let markerIdentity: FileIdentity | undefined;
      try {
        try {
          markerIdentity = identity(await claim.stat({ bigint: true }));
          await claim.writeFile(`${basename(capture)}\n`, "utf8");
          await claim.sync();
        } finally {
          await claim.close();
        }
        await assertSameParent(parent, resolvedParent, root);
        const file = await open(capture, "wx", 0o600);
        try {
          stage = identity(await file.stat({ bigint: true }));
          await file.writeFile(input.contents, "utf8");
          await file.sync();
        } finally {
          await file.close();
        }
        await directory.sync();
        const original =
          input.expectedSha256 === null
            ? null
            : await ordinaryIdentity(input.path);
        await checkExpected(true);
        await assertSameParent(parent, resolvedParent, root);
        if (!(await matchesFile(capture, stage, intended)))
          throw new Error("the staged copy did not verify.");
        mayHavePublished = true;
        const receipt = await runNativeRename({
          binary: input.binary,
          rootFd: directory.fd,
          root,
          operation: original === null ? "exclusive" : "exchange",
          source: basename(capture),
          target: basename(input.path),
          sourceIdentity: stage,
          targetIdentity: original,
        });
        if (receipt.kind === "refused") {
          mayHavePublished = false;
          throw new Error(
            original === null && (await optionalLstat(input.path)) !== undefined
              ? "the name was taken before this run could write it."
              : `native mounted publication refused during ${receipt.phase} (errno ${receipt.errno}).`,
          );
        }
        if (receipt.kind !== "moved")
          throw new Error(
            receipt.kind === "unknown"
              ? receipt.evidence
              : `native mounted publication was partial during ${receipt.phase} (errno ${receipt.errno}).`,
          );
        await assertSameParent(parent, resolvedParent, root);
        const written = await input.readContents();
        if (
          written === undefined ||
          sha256(written) !== intended ||
          !(await matchesFile(input.path, stage, intended))
        )
          throw new Error("the published copy did not verify.");
        if (
          original !== null &&
          !(await matchesFile(capture, original, input.expectedSha256))
        )
          throw new Error("the displaced copy changed during publication.");
        if (original !== null) await unlink(capture);
        stage = undefined;
        await directory.sync();
        verified = true;
      } finally {
        if (!mayHavePublished || verified) {
          await assertSameParent(parent, resolvedParent, root);
          if (stage !== undefined && (await sameFile(capture, stage)))
            await unlink(capture);
          if (
            markerIdentity !== undefined &&
            (await sameFile(marker, markerIdentity))
          )
            await unlink(marker);
          await directory.sync();
        }
      }
    } finally {
      await directory.close();
    }
    return { kind: "published" };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (!mayHavePublished) return { kind: "refused", evidence: reason };
    const readback = await input.readContents().then(
      (contents) =>
        contents === undefined
          ? "the destination is absent"
          : sha256(contents) === intended
            ? "the destination matches the intended bytes"
            : "the destination differs from the intended bytes",
      () => "the destination could not be read",
    );
    return {
      kind: "unconfirmed",
      evidence: `${reason} Readback shows ${readback}. Preserve ${input.path} and inspect ${capture} and ${marker} with the journal before retrying.`,
    };
  }
}

async function assertSameParent(
  path: string,
  resolved: string,
  expected: FileIdentity,
) {
  const actual = await lstat(path, { bigint: true });
  if (
    !actual.isDirectory() ||
    !sameIdentity(identity(actual), expected) ||
    (await realpath(path)) !== resolved
  )
    throw new Error("the publication parent changed.");
}

async function ordinaryIdentity(path: string) {
  const stat = await lstat(path, { bigint: true });
  if (!stat.isFile()) throw new Error("the target is not an ordinary file.");
  return identity(stat);
}

function sameIdentity(actual: FileIdentity, expected: FileIdentity) {
  return actual.dev === expected.dev && actual.ino === expected.ino;
}

async function sameFile(path: string, expected: FileIdentity) {
  try {
    return sameIdentity(await ordinaryIdentity(path), expected);
  } catch (error) {
    if (hasCode(error, "ENOENT")) return false;
    throw error;
  }
}

async function matchesFile(
  path: string,
  expected: FileIdentity,
  digest: string | null,
) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat({ bigint: true });
    return (
      stat.isFile() &&
      sameIdentity(identity(stat), expected) &&
      sha256Bytes(await file.readFile()) === digest
    );
  } finally {
    await file.close();
  }
}

function hasCode(error: unknown, code: string) {
  return (
    error instanceof Error && (error as NodeJS.ErrnoException).code === code
  );
}
