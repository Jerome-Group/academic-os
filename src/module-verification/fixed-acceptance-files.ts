import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  realpathSync,
} from "node:fs";
import { join } from "node:path";
import { isRecord } from "../conformance/value-shape.js";
import {
  binding,
  readBinding,
  readJson,
  requireBinding,
  type Binding,
} from "./evaluation-bytes.js";
import { malformed, maximumVerificationBytes } from "./packets.js";

const selector = "anchor.json";

function observeDirectory(path: string) {
  const entry = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!entry) return undefined;
  if (
    !entry.isDirectory() ||
    realpathSync(path) !== path ||
    (entry.mode & 0o777n) !== 0o700n ||
    (process.getuid !== undefined && entry.uid !== BigInt(process.getuid()))
  )
    malformed("Evaluation custody requires an owned private directory.");
  return { path, device: entry.dev, inode: entry.ino };
}

type OwnedDirectory = NonNullable<ReturnType<typeof observeDirectory>>;

function requireDirectory(directory: OwnedDirectory): void {
  const observed = observeDirectory(directory.path);
  if (
    observed?.device !== directory.device ||
    observed.inode !== directory.inode
  )
    malformed("The evaluation custody directory changed.");
}

function readOwnedFile(
  directory: OwnedDirectory,
  filename: string,
): Uint8Array {
  requireDirectory(directory);
  const path = join(directory.path, filename);
  const file = openSync(
    path,
    constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
  );
  try {
    const before = fstatSync(file, { bigint: true });
    if (
      !before.isFile() ||
      before.dev !== directory.device ||
      before.nlink !== 1n ||
      (before.mode & 0o7777n) !== 0o600n ||
      (process.getuid !== undefined && before.uid !== BigInt(process.getuid()))
    )
      malformed(
        "Evaluation custody requires private owner-volume files with one link.",
      );
    if (before.size > maximumVerificationBytes)
      malformed(
        "An evaluation custody file exceeds the verification byte limit.",
      );
    const bytes = Buffer.alloc(Number(before.size) + 1);
    let size = 0;
    while (size < bytes.length) {
      const count = readSync(file, bytes, size, bytes.length - size, null);
      if (count === 0) break;
      size += count;
    }
    const after = fstatSync(file, { bigint: true });
    requireDirectory(directory);
    const named = lstatSync(path, { bigint: true, throwIfNoEntry: false });
    if (
      !named ||
      named.dev !== after.dev ||
      named.ino !== after.ino ||
      named.ctimeNs !== after.ctimeNs ||
      after.nlink !== 1n ||
      size !== Number(before.size) ||
      before.size !== after.size ||
      before.mtimeNs !== after.mtimeNs ||
      before.ctimeNs !== after.ctimeNs
    )
      malformed("An evaluation custody file changed during observation.");
    requireDirectory(directory);
    return bytes.subarray(0, size);
  } finally {
    closeSync(file);
  }
}

export class FixedAcceptanceFiles {
  private constructor(
    private readonly root: OwnedDirectory,
    private readonly files: OwnedDirectory | undefined,
    private readonly anchor: Binding,
    readonly accepted: Binding | undefined,
    private readonly anchorSubject: string,
  ) {}

  static load(input: {
    root: string;
    protocol: string;
    anchorSubject: string;
  }): FixedAcceptanceFiles | undefined {
    const root = observeDirectory(input.root);
    if (!root) return undefined;
    const raw = readOwnedFile(root, selector);
    const anchor = readJson(raw, input.anchorSubject);
    if (
      !isRecord(anchor) ||
      Object.keys(anchor).length !== 2 ||
      anchor.protocol !== input.protocol ||
      !Object.hasOwn(anchor, "accepted")
    )
      malformed("Invalid " + input.anchorSubject + ".");
    const accepted =
      anchor.accepted === null ? undefined : readBinding(anchor.accepted);
    const files = accepted
      ? observeDirectory(join(root.path, "files"))
      : undefined;
    if (accepted && !files)
      malformed("The evaluation custody evidence directory is absent.");
    if (files && files.device !== root.device)
      malformed("Evaluation custody evidence must stay on the owner volume.");
    return new FixedAcceptanceFiles(
      root,
      files,
      binding(raw),
      accepted,
      input.anchorSubject,
    );
  }

  read(expected: Binding): Uint8Array {
    const exact = readBinding(expected);
    if (!this.files)
      malformed("The evaluation custody evidence directory is absent.");
    requireDirectory(this.root);
    const raw = readOwnedFile(this.files, exact.byteSha256);
    requireBinding("fixed evaluation evidence", exact, binding(raw));
    return raw;
  }

  requireCurrent(): void {
    if (this.files) requireDirectory(this.files);
    requireBinding(
      this.anchorSubject,
      this.anchor,
      binding(readOwnedFile(this.root, selector)),
    );
  }
}
