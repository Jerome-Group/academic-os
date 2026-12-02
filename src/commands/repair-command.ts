import { createHash } from "node:crypto";
import { lstat, readFile, realpath, stat, unlink } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveConfiguredAuditTarget } from "../cohort/index.js";
import {
  type AcademicConfig,
  type LoadedConfig,
  loadLocalConfig,
} from "../config/index.js";
import {
  type LocalConfig,
  OperationalError,
  type ResolvedTarget,
  resolveTarget,
} from "../mounted/index.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { withModuleRecordOwner } from "../mounted/module-record-owner.js";
import {
  createFileRepairJournalStore,
  createGoogleDriveRepairClient,
  executeRepairPlan,
  inventoryLocalRepairArtifacts,
  type LocalRepairArtifact,
  type RepairExecutionJournalStore,
  type RepairExecutionReport,
  type RepairPlan,
  recoverRepairPlan,
  verifyRepairPlan,
  verifyRepairRecovery,
} from "../repair/index.js";
import { requireMountedLegacyRepairAuthority } from "../repair/inventory-local-artifacts.js";
import {
  repairAuthorityCarrierIds,
  requireLegacyRepairAuthority,
} from "../repair/repair-control-authority.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os repair --config <path> --plan <path> [--apply [--resume]] [--json]";

export async function runRepairCommand(
  arguments_: string[],
  json: boolean,
): Promise<void> {
  const parsed = parseRepairArguments(arguments_);
  const plan = await readRepairPlan(parsed.planPath);
  const authorityCarrierIds = repairAuthorityCarrierIds(
    plan.inventory,
    plan.operations,
  );
  const academic = requireAcademicConfig(
    await loadLocalConfig(parsed.configPath),
  );
  const local = resolveConfiguredAuditTarget(
    academic,
    plan.module.semester,
    plan.module.code,
  );
  const repair = requireRepairConfig(academic, local, plan);
  const target = await resolveTarget(local);
  const mountedIdentity = await mountedRepairRootIdentity(target);
  const requireMountedRoot = async () => {
    if ((await mountedRepairRootIdentity(target)) !== mountedIdentity) {
      throw new OperationalError(
        "unsafe-inventory",
        "Mounted repair Module root changed.",
      );
    }
  };
  const { moduleRoot, driveMount, stateRoot } = target;
  const snapshotRoot = await validateSnapshotRoot(
    repair.snapshotRoot,
    driveMount,
    stateRoot,
  );
  const [sourceStorage, snapshotStorage] = await Promise.all([
    stat(driveMount),
    stat(snapshotRoot),
  ]);
  const driveClient = createGoogleDriveRepairClient();
  const resolveVerifiedLocalArtifact = async (
    artifact: LocalRepairArtifact,
  ) => {
    await requireMountedRoot();
    const path = resolve(moduleRoot, artifact.relativePath);
    if (!isContainedBy(moduleRoot, path) || (await realpath(path)) !== path) {
      throw new OperationalError(
        "out-of-root",
        "Local-only repair artifact is outside the direct Module path.",
      );
    }
    await verifyLocalArtifactIdentity(path, artifact);
    const bytes = await readFile(path);
    if (createHash("sha256").update(bytes).digest("hex") !== artifact.sha256) {
      throw new OperationalError(
        "unsafe-inventory",
        `Local-only artifact checksum changed: ${artifact.relativePath}.`,
      );
    }
    await requireMountedRoot();
    return { path, bytes };
  };
  const readLocalArtifact = async (artifact: LocalRepairArtifact) =>
    (await resolveVerifiedLocalArtifact(artifact)).bytes;
  const inventory = async (rootId: string, relocatingCarrierId?: string) => {
    if (rootId === plan.module.rootId) await requireMountedRoot();
    const observed = await driveClient.inventory(rootId);
    if (rootId !== plan.module.rootId) return observed;
    await requireMountedRoot();
    const localArtifacts = await inventoryLocalRepairArtifacts(
      moduleRoot,
      observed,
      {
        authorityCarrierIds,
        ...(relocatingCarrierId === undefined ? {} : { relocatingCarrierId }),
      },
    );
    await requireMountedRoot();
    return { ...observed, localArtifacts };
  };
  const verifyRecoveryDestination = async (anchorToParent: readonly string[]) =>
    await driveClient.requireRecoveryDestination({
      moduleRootId: plan.module.rootId,
      anchorToParent,
    });
  const requireRecoveryWriteAuthority = async (path: readonly string[]) => {
    await requireMountedRoot();
    await driveClient.requireLegacyAuthority(plan.module.rootId);
    await requireMountedLegacyRepairAuthority(moduleRoot);
    await verifyRecoveryDestination(path);
    await requireMountedRoot();
  };
  const drive = {
    ...driveClient,
    inventory,
    relocateItem: async (
      relocation: Parameters<typeof driveClient.relocateItem>[0],
    ) => {
      if (authorityCarrierIds.includes(relocation.sourceId)) {
        requireLegacyRepairAuthority(
          await inventory(plan.module.rootId, relocation.sourceId),
        );
      }
      const changeSetRootId = relocation.recoveryChangeSetRootId;
      return await driveClient.relocateItem(
        relocation,
        changeSetRootId === undefined
          ? undefined
          : async () =>
              await requireRecoveryWriteAuthority([
                repair.driveRecoveryRootId,
                changeSetRootId,
                relocation.parentId,
              ]),
      );
    },
  };
  const recovery = {
    recover: async (approved: RepairPlan) =>
      await recoverRepairPlan({
        plan: approved,
        drive: driveClient,
        driveRecoveryRootId: repair.driveRecoveryRootId,
        beforeDriveWrite: requireRecoveryWriteAuthority,
        snapshotRoot,
        sourceDevice: String(sourceStorage.dev),
        snapshotDevice: String(snapshotStorage.dev),
        readLocalArtifact,
      }),
    verify: async (evidence: Awaited<ReturnType<typeof recoverRepairPlan>>) => {
      const retirementPath = [
        repair.driveRecoveryRootId,
        evidence.drive.recoveryRootId,
        evidence.drive.retirementRootId,
      ];
      await verifyRecoveryDestination(retirementPath);
      await verifyRepairRecovery(evidence, drive);
      await verifyRecoveryDestination(retirementPath);
    },
  };
  const report = await executeRepairPlan({
    plan,
    mode: parsed.apply ? "apply" : "preview",
    resume: parsed.resume,
    drive,
    recovery,
    journal: mountedRepairJournal(target, requireMountedRoot),
    local: {
      retireArtifact: async (artifact, evidence) => {
        if (
          !evidence.bytes.localArtifacts.some(
            (candidate) =>
              candidate.device === artifact.device &&
              candidate.inode === artifact.inode &&
              candidate.sha256 === artifact.sha256,
          )
        ) {
          throw new OperationalError(
            "unsafe-inventory",
            "Local artifact lacks verified byte recovery evidence.",
          );
        }
        const verified = await resolveVerifiedLocalArtifact(artifact);
        if ((await realpath(verified.path)) !== verified.path) {
          throw new OperationalError(
            "unsafe-inventory",
            "Local-only artifact path changed at retirement boundary.",
          );
        }
        await verifyLocalArtifactIdentity(verified.path, artifact);
        await unlink(verified.path);
        await requireMountedRoot();
        return {
          itemId: `local:${artifact.device}:${artifact.inode}`,
          parentId: evidence.bytes.path,
          name: artifact.relativePath,
          mimeType: "application/vnd.academic-os.retired-local-artifact",
        };
      },
      verifyRetired: async (artifact) => {
        await requireMountedRoot();
        try {
          await lstat(resolve(moduleRoot, artifact.relativePath));
          return false;
        } catch (error) {
          return isNodeError(error) && error.code === "ENOENT";
        } finally {
          await requireMountedRoot();
        }
      },
    },
  });
  writeRepairReport(report, json);
  process.exitCode = [
    "blocked",
    "safely-resumable",
    "partially-completed",
  ].includes(report.outcome)
    ? 1
    : 0;
}

async function mountedRepairRootIdentity(
  target: ResolvedTarget,
): Promise<string> {
  const path = join(target.semesterRoot, target.module);
  const metadata = await lstat(path, { bigint: true }).catch(() => undefined);
  if (
    !metadata?.isDirectory() ||
    target.moduleRoot !== path ||
    (await realpath(path).catch(() => undefined)) !== path
  ) {
    throw new OperationalError(
      "unsafe-inventory",
      "Mounted repair Module root is not the ordinary configured directory.",
    );
  }
  return `${metadata.dev}:${metadata.ino}:${metadata.birthtimeNs}`;
}

function mountedRepairJournal(
  target: ResolvedTarget,
  requireMountedRoot: () => Promise<void>,
): RepairExecutionJournalStore {
  const journal = createFileRepairJournalStore(target.stateRoot);
  return {
    inspect: journal.inspect,
    async mutate(changeSetId, run) {
      let entered = false;
      try {
        return await withModuleRecordOwner(target, async () => {
          entered = true;
          await requireMountedRoot();
          return await journal.mutate(changeSetId, run);
        });
      } catch (error) {
        if (
          entered ||
          !(error instanceof OperationalError) ||
          error.code !== "invalid-target"
        )
          throw error;
        return {
          kind: "refused",
          reason: "unavailable",
          evidence: error.message,
        };
      }
    },
  };
}

async function verifyLocalArtifactIdentity(
  path: string,
  artifact: LocalRepairArtifact,
): Promise<void> {
  const metadata = await lstat(path, { bigint: true });
  if (
    !metadata.isFile() ||
    String(metadata.dev) !== artifact.device ||
    String(metadata.ino) !== artifact.inode ||
    String(metadata.size) !== artifact.size ||
    metadata.mtimeNs.toString() !== artifact.modifiedTime
  ) {
    throw new OperationalError(
      "unsafe-inventory",
      `Local-only artifact changed after approval: ${artifact.relativePath}.`,
    );
  }
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

function parseRepairArguments(arguments_: string[]): {
  configPath: string;
  planPath: string;
  apply: boolean;
  resume: boolean;
} {
  const { values, flags } = parseArgumentTokens({
    arguments: arguments_,
    command: "repair",
    valueFlags: ["--config", "--plan"],
    booleanFlags: ["--apply", "--resume", "--json"],
    usage,
  });
  const configPath = values.get("--config");
  const planPath = values.get("--plan");
  if (
    configPath === undefined ||
    planPath === undefined ||
    (flags.has("--resume") && !flags.has("--apply"))
  ) {
    throw new OperationalError("invalid-arguments", usage);
  }
  return {
    configPath,
    planPath,
    apply: flags.has("--apply"),
    resume: flags.has("--resume"),
  };
}

async function readRepairPlan(path: string): Promise<RepairPlan> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(path, "utf8"));
  } catch {
    throw new OperationalError(
      "invalid-config",
      `Repair plan cannot be read: ${path}.`,
    );
  }
  try {
    verifyRepairPlan(value as RepairPlan);
  } catch (error) {
    throw new OperationalError(
      "invalid-config",
      error instanceof Error ? error.message : "Repair plan is invalid.",
    );
  }
  return value as RepairPlan;
}

function requireAcademicConfig(config: LoadedConfig): AcademicConfig {
  if (!("activeSemester" in config)) {
    throw new OperationalError(
      "invalid-config",
      "Repair requires semester-aware academic configuration.",
    );
  }
  return config;
}

function requireRepairConfig(
  config: AcademicConfig,
  local: LocalConfig,
  plan: RepairPlan,
): NonNullable<AcademicConfig["repair"]> {
  const repair = config.repair;
  const configuredId =
    config.driveApi?.moduleFolderIds[local.semester]?.[local.module];
  if (
    repair === undefined ||
    repair.driveRecoveryRootId.trim() === "" ||
    repair.driveRecoveryRootId === plan.module.rootId ||
    !isAbsolute(repair.snapshotRoot) ||
    configuredId !== plan.module.rootId
  ) {
    throw new OperationalError(
      "invalid-config",
      "Repair requires matching module/recovery Drive IDs and an absolute snapshotRoot.",
    );
  }
  return repair;
}

async function validateSnapshotRoot(
  snapshotRoot: string,
  driveMount: string,
  stateRoot: string,
): Promise<string> {
  const [snapshot, drive, state] = await Promise.all([
    realpath(snapshotRoot),
    realpath(driveMount),
    realpath(stateRoot),
  ]);
  const repository = await realpath(
    fileURLToPath(new URL("../../../", import.meta.url)),
  );
  if (
    overlaps(snapshot, drive) ||
    overlaps(snapshot, state) ||
    overlaps(snapshot, repository)
  ) {
    throw new OperationalError(
      "out-of-root",
      "Repair snapshotRoot must be outside Drive, private state and the repository.",
    );
  }
  return snapshot;
}

function overlaps(left: string, right: string): boolean {
  return isContainedBy(left, right) || isContainedBy(right, left);
}

function writeRepairReport(report: RepairExecutionReport, json: boolean): void {
  if (json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }
  process.stdout.write(
    `${[
      `Repair ${report.module.code} (${report.module.semester})`,
      `Change set: ${report.changeSetId}`,
      `Outcome: ${report.outcome}`,
      `${report.completedOperations.length} operations completed; ${report.remainingOperations.length} remaining.`,
      `Completed: ${report.completedOperations.join(", ") || "none"}`,
      `Remaining: ${report.remainingOperations.join(", ") || "none"}`,
      ...report.evidence.map((evidence) => `Evidence: ${evidence}`),
    ].join("\n")}\n`,
  );
}
