import { randomUUID } from "node:crypto";
import { type BigIntStats, constants } from "node:fs";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  opendir,
  realpath,
  rm,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import type {
  LogicalFile,
  Refusal,
} from "../controls/generated/module-verification-1.js";
import { safeRelativePath } from "../controls/safe-relative-path.js";
import {
  moduleHeadPath,
  recordSelectorPath,
} from "../controls/authority-paths.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { isRecord } from "../conformance/value-shape.js";
import {
  binding,
  bytes,
  jsonFile,
  malformed,
  maximumVerificationBytes,
  readJson,
  requireBinding,
  type Binding,
  parseVerification,
  valueBinding,
  VerificationFailure,
} from "./packets.js";
import { readVerificationInput } from "./read-input.js";
import { fileURLToPath } from "node:url";

interface OwnedDirectory {
  path: string;
  device: string;
  inode: string;
}

const interruptionFile = "interruption.json";
const interruptionBudget = 4096;
const normalEvidenceBudget = 32 * 1024 * 1024 - interruptionBudget;
const runOwners = {
  "isolated-synthetic": {
    anchor: "anchor.json",
    prefix: "module-verification-run-",
  },
  "held-acquisition": {
    anchor: "acquired-anchor.json",
    prefix: "module-verification-acquired-run-",
  },
} as const;
type RunOwnerScope = keyof typeof runOwners;

export class RunClaimUnconfirmed extends Error {
  constructor(
    readonly claim: Binding,
    cause: unknown,
  ) {
    super("The verification claim has an unconfirmed parent sync.", { cause });
  }
}

export class VerificationRunOwner {
  private constructor(
    private readonly parent: OwnedDirectory,
    private readonly scope: RunOwnerScope,
  ) {}

  static async loadFixed(
    scope: RunOwnerScope = "isolated-synthetic",
    heldExclusions: readonly string[] = [],
  ): Promise<VerificationRunOwner> {
    const location = fileURLToPath(
      new URL(`./run-retention/${runOwners[scope].anchor}`, import.meta.url),
    );
    let observedAnchor: string | undefined;
    const readAnchor =
      scope === "held-acquisition"
        ? (metadata: BigIntStats) => {
            const identity = retainedFileIdentity(
              metadata,
              String(metadata.dev),
            );
            if (observedAnchor !== undefined && observedAnchor !== identity)
              malformed("The installed verification run owner changed.");
            observedAnchor = identity;
          }
        : undefined;
    const anchor = readJson(await readVerificationInput(location, readAnchor));
    if (
      !isRecord(anchor) ||
      anchor.protocol !== "module-verification-run-owner/1" ||
      Object.keys(anchor).length !== 6 ||
      anchor.scope !== scope ||
      !Array.isArray(anchor.exclusionRoots) ||
      !anchor.exclusionRoots.every(
        (path: unknown): path is string =>
          typeof path === "string" && isAbsolute(path),
      ) ||
      typeof anchor.parent !== "string" ||
      !isAbsolute(anchor.parent) ||
      typeof anchor.device !== "string" ||
      typeof anchor.inode !== "string"
    )
      malformed("The installed verification run owner is missing or invalid.");
    const parent = {
      path: anchor.parent,
      device: anchor.device,
      inode: anchor.inode,
    };
    await requireDirectory(parent);
    const installation = await realpath(
      fileURLToPath(new URL("../../../", import.meta.url)),
    );
    const excluded = await Promise.all(
      [...anchor.exclusionRoots, ...heldExclusions].map((path: string) =>
        realpath(path),
      ),
    );
    if (
      [installation, ...excluded].some(
        (path) =>
          within(path, parent.path) ||
          (scope === "held-acquisition" && within(parent.path, path)),
      )
    )
      malformed("The verification run owner is inside an excluded root.");
    for (let ancestor = parent.path; ; ancestor = dirname(ancestor)) {
      if (await hasModuleAuthority(ancestor))
        malformed("The verification run owner is inside a Module.");
      if (dirname(ancestor) === ancestor) break;
    }
    return new VerificationRunOwner(parent, scope);
  }

  static async loadForRetained(
    directory: string,
  ): Promise<VerificationRunOwner> {
    const scope = basename(directory).startsWith(
      runOwners["held-acquisition"].prefix,
    )
      ? "held-acquisition"
      : "isolated-synthetic";
    return VerificationRunOwner.loadFixed(scope);
  }

  async openRetained(directory: string, claimSha256: string) {
    await requireDirectory(this.parent);
    if (
      dirname(directory) !== this.parent.path ||
      !basename(directory).startsWith(runOwners[this.scope].prefix)
    )
      malformed("The retained run is outside its fixed owner.");
    const run = await observeDirectory(directory);
    if (run.device !== this.parent.device)
      malformed("The retained run is on a different owner volume.");
    const fileIdentities = new Map<string, string>();
    const read = (path: string) =>
      readOwnedEvidence(run, path, (metadata) => {
        const observed = retainedFileIdentity(metadata, run.device);
        const previous = fileIdentities.get(path);
        if (previous !== undefined && previous !== observed)
          malformed("A retained run evidence file changed.");
        fileIdentities.set(path, observed);
      });
    const raw = await read("claim.json");
    const claim = binding(raw);
    if (claim.byteSha256 !== claimSha256)
      malformed("The retained run claim hash differs.");
    const recorded = readJson(raw);
    if (
      !isRecord(recorded) ||
      recorded.protocol !== "module-verification-run-claim/1"
    )
      malformed("Invalid retained run claim.");
    requireBinding("canonical retained claim", valueBinding(recorded), claim);
    requireBinding(
      "retained run directory",
      valueBinding(run),
      valueBinding(recorded.run),
    );
    requireBinding(
      "retained run owner",
      valueBinding(this.parent),
      valueBinding(recorded.parent),
    );
    const requireCurrent = async () => {
      await requireDirectory(this.parent);
      await requireDirectory(run);
      for await (const entry of await opendir(run.path)) {
        if (
          entry.name === interruptionFile ||
          entry.name.startsWith("owned-scratch-")
        )
          malformed(
            "The retained run has an interruption or unsettled scratch.",
          );
      }
      requireBinding(
        "retained run claim",
        claim,
        binding(await read("claim.json")),
        "stale-input",
      );
      for (const [path, identity] of fileIdentities) {
        const metadata = await lstat(await ownedEvidencePath(run, path), {
          bigint: true,
        });
        if (retainedFileIdentity(metadata, run.device) !== identity)
          malformed("A retained run evidence file changed.");
      }
      await requireDirectory(this.parent);
      await requireDirectory(run);
    };
    await requireCurrent();
    return {
      claim,
      kit: parseVerification<Binding>(recorded.kit, "ByteBinding"),
      input: parseVerification<Binding>(recorded.input, "ByteBinding"),
      release: parseVerification<Binding>(recorded.release, "ByteBinding"),
      acquired: this.scope === "held-acquisition",
      read,
      requireCurrent,
    };
  }

  async begin(admission: {
    kit: Binding;
    input: Binding;
    release: Binding;
  }): Promise<VerificationRunEvidence> {
    await requireDirectory(this.parent);
    const path = await mkdtemp(
      join(this.parent.path, runOwners[this.scope].prefix),
    );
    const run = await observeDirectory(path);
    await requireDirectory(this.parent);
    if (run.device !== this.parent.device)
      malformed("The run did not stay on the verified owner volume.");
    const claimFile = jsonFile("claim.json", {
      protocol: "module-verification-run-claim/1",
      nonce: randomUUID(),
      pid: process.pid,
      run,
      parent: this.parent,
      ...admission,
    });
    const claim = await writePrivateFile(path, claimFile);
    try {
      await syncDirectory(this.parent.path);
    } catch (error) {
      throw new RunClaimUnconfirmed(claim, error);
    }
    return new VerificationRunEvidence(run, claim);
  }
}

class VerificationRunEvidence {
  private readonly files = new Map<string, Binding>();
  private bytesRetained = 0;
  private active = false;

  constructor(
    private readonly root: OwnedDirectory,
    readonly claim: Binding,
  ) {}

  async withScratch<T>(execute: (path: string) => Promise<T>): Promise<T> {
    if (this.active)
      malformed("A verification evidence operation is already active.");
    this.active = true;
    try {
      await this.requireClaim();
      const path = await mkdtemp(join(this.root.path, "owned-scratch-"));
      const identity = await observeDirectory(path);
      try {
        return await execute(path);
      } finally {
        await this.requireClaim();
        await requireDirectory(identity);
        await rm(path, { recursive: true });
        await syncDirectory(this.root.path);
      }
    } finally {
      this.active = false;
    }
  }

  async retain(file: LogicalFile): Promise<Binding> {
    if (
      !safeRelativePath(file.path) ||
      this.files.has(file.path) ||
      file.path === "claim.json" ||
      file.path === interruptionFile
    )
      malformed("The verification run evidence path is reserved or ambiguous.");
    const fileBytes = file.content.byteLength;
    const nextBytes = this.bytesRetained + fileBytes;
    const exceedsFileBudget = fileBytes > maximumVerificationBytes;
    if (exceedsFileBudget || nextBytes > normalEvidenceBudget)
      throw new VerificationFailure({
        kind: "packet-overflow",
        direction: "response",
        actualBytes: exceedsFileBudget ? fileBytes : nextBytes,
        limitBytes: exceedsFileBudget
          ? maximumVerificationBytes
          : normalEvidenceBudget,
      });
    if (this.active)
      malformed("A verification evidence operation is already active.");
    this.active = true;
    try {
      await this.requireClaim();
      let directory = this.root.path;
      for (const part of file.path.split("/").slice(0, -1)) {
        directory = join(directory, part);
        await mkdir(directory, { mode: 0o700 }).catch((error: unknown) => {
          if (
            !(
              error instanceof Error &&
              "code" in error &&
              error.code === "EEXIST"
            )
          )
            throw error;
        });
        await observeDirectory(directory);
        await syncDirectory(dirname(directory));
      }
      const retained = await writePrivateFile(this.root.path, file);
      await this.requireClaim();
      this.files.set(file.path, retained);
      this.bytesRetained += retained.byteLength;
      return retained;
    } finally {
      this.active = false;
    }
  }

  async readBack(): Promise<{
    claim: Binding;
    files: { path: string; binding: Binding }[];
  }> {
    if (this.active)
      malformed("A verification evidence operation is already active.");
    this.active = true;
    try {
      await this.requireClaim();
      const files = [];
      for (const [path, expected] of this.files) {
        const observed = binding(await readOwnedEvidence(this.root, path));
        requireBinding(path, expected, observed, "stale-input");
        files.push({ path, binding: observed });
      }
      await this.requireClaim();
      return { claim: this.claim, files };
    } finally {
      this.active = false;
    }
  }

  async recordInterruption(failure: Refusal["kind"]): Promise<Binding | null> {
    const file = jsonFile(interruptionFile, {
      protocol: "module-verification-run-interruption/1",
      claim: this.claim,
      failure,
      retainedFiles: this.files.size,
    });
    if (this.active || file.content.byteLength > interruptionBudget)
      return null;
    this.active = true;
    try {
      await this.requireClaim();
      const receipt = await writePrivateFile(this.root.path, file);
      await this.requireClaim();
      return receipt;
    } catch {
      return null;
    } finally {
      this.active = false;
    }
  }

  private async requireClaim() {
    await requireDirectory(this.root);
    requireBinding(
      "verification run claim",
      this.claim,
      binding(await readVerificationInput(join(this.root.path, "claim.json"))),
      "stale-input",
    );
  }
}

async function observeDirectory(path: string): Promise<OwnedDirectory> {
  const entry = await lstat(path, { bigint: true });
  if (
    (await realpath(path)) !== path ||
    !entry.isDirectory() ||
    (entry.mode & 0o777n) !== 0o700n ||
    (process.getuid !== undefined && entry.uid !== BigInt(process.getuid()))
  )
    malformed(
      "The verification run requires an owned ordinary private directory.",
    );
  return { path, device: String(entry.dev), inode: String(entry.ino) };
}

async function requireDirectory(expected: OwnedDirectory) {
  const observed = await observeDirectory(expected.path);
  if (observed.device !== expected.device || observed.inode !== expected.inode)
    malformed("The owned verification run directory changed.");
}

async function ownedEvidencePath(root: OwnedDirectory, path: string) {
  if (!safeRelativePath(path)) malformed("Invalid run evidence path.");
  await requireDirectory(root);
  const file = join(root.path, path);
  if ((await realpath(dirname(file))) !== dirname(file))
    malformed("A run evidence parent changed.");
  return file;
}

async function readOwnedEvidence(
  root: OwnedDirectory,
  path: string,
  observeFile?: (metadata: BigIntStats) => void,
) {
  const file = await ownedEvidencePath(root, path);
  const raw = await readVerificationInput(file, observeFile);
  await requireDirectory(root);
  return raw;
}

function retainedFileIdentity(metadata: BigIntStats, device: string): string {
  if (
    !metadata.isFile() ||
    String(metadata.dev) !== device ||
    metadata.nlink !== 1n ||
    (metadata.mode & 0o7777n) !== 0o600n ||
    (process.getuid !== undefined && metadata.uid !== BigInt(process.getuid()))
  )
    malformed(
      "Retained run evidence requires a private owner-volume file with one link.",
    );
  return [metadata.ino, metadata.size, metadata.mtimeNs, metadata.ctimeNs].join(
    ":",
  );
}

async function writePrivateFile(root: string, file: LogicalFile) {
  const path = join(root, file.path);
  const expected = bytes(file.content);
  const handle = await open(path, "wx", 0o600);
  try {
    await handle.writeFile(expected);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await syncDirectory(dirname(path));
  const observed = binding(await readVerificationInput(path));
  requireBinding(file.path, file.content, observed, "stale-input");
  return observed;
}

async function syncDirectory(path: string) {
  const directory = await open(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  );
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

function within(parent: string, path: string) {
  const suffix = relative(parent, path);
  return (
    suffix !== ".." && !suffix.startsWith(".." + sep) && !isAbsolute(suffix)
  );
}

async function hasModuleAuthority(root: string) {
  for (const authority of [
    moduleHeadPath,
    recordSelectorPath,
    writtenControlPaths.definition,
  ]) {
    const found = await lstat(join(root, authority)).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return undefined;
      throw error;
    });
    if (found) return true;
  }
  return false;
}
