import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import type { LaunchdJobPlan, LaunchdJobTarget } from "./types.js";

type Occupancy = "registered" | "vacant" | "unknown";

export interface LaunchctlPort {
  occupancy(serviceTarget: string): Occupancy;
  bootstrap(domainTarget: string, plistPath: string): number | null;
  bootout(serviceTarget: string): number | null;
  waitForUnload(serviceTarget: string): Promise<boolean>;
}

const LAUNCHCTL_PATH = "/bin/launchctl";
const launchctlServiceNotFound = 113;
const unloadTimeoutMs = 15_000;

type PreviousInstallation =
  { kind: "absent" } | { kind: "saved"; recoveryPath: string };

function observeOccupancy(serviceTarget: string): Occupancy {
  const check = spawnSync(LAUNCHCTL_PATH, ["print", serviceTarget], {
    stdio: "ignore",
    timeout: 2_000,
  });
  if (check.status === launchctlServiceNotFound) return "vacant";
  return check.status === 0 ? "registered" : "unknown";
}

const systemLaunchctl: LaunchctlPort = {
  occupancy: observeOccupancy,
  bootstrap: (domainTarget, plistPath) =>
    spawnSync(LAUNCHCTL_PATH, ["bootstrap", domainTarget, plistPath], {
      stdio: "inherit",
    }).status,
  bootout: (serviceTarget) =>
    spawnSync(LAUNCHCTL_PATH, ["bootout", serviceTarget], { stdio: "ignore" })
      .status,
  async waitForUnload(serviceTarget) {
    const deadline = performance.now() + unloadTimeoutMs;
    while (performance.now() < deadline) {
      const occupancy = observeOccupancy(serviceTarget);
      if (occupancy !== "registered") return occupancy === "vacant";
      await delay(100);
    }
    return false;
  },
};

export async function installLaunchdJob(
  plan: LaunchdJobPlan,
  launchctl: LaunchctlPort = systemLaunchctl,
): Promise<void> {
  await mkdir(dirname(plan.plistPath), { recursive: true });
  const previous = await savePreviousInstallation(plan.plistPath);
  let wasRegistered: boolean;
  try {
    wasRegistered = await unloadLaunchdJob(
      plan,
      launchctl,
      previous.kind === "saved",
    );
  } catch (error) {
    await removeSnapshot(previous, failureMessage(error));
    throw error;
  }
  let replacementWritten = false;
  try {
    await writeAtomically(plan.plistPath, plan.plist);
    replacementWritten = true;
    if (launchctl.bootstrap(plan.domainTarget, plan.plistPath) !== 0)
      throw new Error(`launchctl could not install ${plan.label}.`);
  } catch (error) {
    const failure = failureMessage(error);
    if (previous.kind === "absent") {
      if (replacementWritten) {
        if (!(await launchctl.waitForUnload(plan.serviceTarget)))
          throw new Error(
            `${failure} launchctl could not confirm vacancy of ${plan.serviceTarget}; new plist retained.`,
            { cause: error },
          );
        try {
          await rm(plan.plistPath, { force: true });
        } catch (cleanupError) {
          throw new Error(
            `${failure} New plist cleanup failed at ${plan.plistPath}: ${failureMessage(cleanupError)}`,
            { cause: error },
          );
        }
      }
      throw error;
    }
    if (replacementWritten) {
      try {
        await rename(previous.recoveryPath, plan.plistPath);
      } catch (restoreError) {
        throw new Error(
          `${failure} Previous plist restoration failed; recoverable plist retained at ${previous.recoveryPath}: ${failureMessage(restoreError)}`,
          { cause: error },
        );
      }
    }
    if (
      replacementWritten &&
      !(await launchctl.waitForUnload(plan.serviceTarget))
    )
      throw new Error(
        `${failure} Previous plist restored; launchctl could not confirm unload of ${plan.serviceTarget}.`,
        { cause: error },
      );
    if (!wasRegistered) {
      await removeSnapshot(previous, failure);
      throw error;
    }
    try {
      if (launchctl.bootstrap(plan.domainTarget, plan.plistPath) !== 0)
        throw new Error(`launchctl could not restore ${plan.label}.`);
    } catch (restoreError) {
      throw new Error(
        `${failure} previous plist restored at ${plan.plistPath}, but bootstrap failed: ${failureMessage(restoreError)}`,
        { cause: error },
      );
    }
    const restored = `${failure} Previous plist restored and bootstrap succeeded.`;
    await removeSnapshot(previous, restored);
    throw new Error(restored, { cause: error });
  }
  await removeSnapshot(previous, `Replacement installed for ${plan.label}.`);
}

async function savePreviousInstallation(
  path: string,
): Promise<PreviousInstallation> {
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return { kind: "absent" };
    throw error;
  }
  const recoveryPath = `${path}.${randomUUID()}.rollback`;
  await writeAtomically(recoveryPath, bytes);
  return { kind: "saved", recoveryPath };
}

async function removeSnapshot(
  previous: PreviousInstallation,
  context: string,
): Promise<void> {
  if (previous.kind === "absent") return;
  try {
    await rm(previous.recoveryPath, { force: true });
  } catch (error) {
    throw new Error(
      `${context} Snapshot cleanup failed; retained at ${previous.recoveryPath}: ${failureMessage(error)}`,
      { cause: error },
    );
  }
}

function failureMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function removeLaunchdJob(
  target: LaunchdJobTarget,
  launchctl: LaunchctlPort = systemLaunchctl,
): Promise<void> {
  await unloadLaunchdJob(target, launchctl, await pathExists(target.plistPath));
  await rm(target.plistPath, { force: true });
}

async function unloadLaunchdJob(
  target: LaunchdJobTarget,
  launchctl: LaunchctlPort,
  hasPlist: boolean,
): Promise<boolean> {
  const occupancy = launchctl.occupancy(target.serviceTarget);
  if (occupancy === "vacant") return false;
  if (occupancy === "unknown")
    throw new Error(
      `launchctl could not determine occupancy of ${target.serviceTarget}; plist retained.`,
    );
  if (!hasPlist)
    throw new Error(
      `launchctl registered ${target.serviceTarget} without its plist; restore the original plist or unload the job explicitly.`,
    );
  if (launchctl.bootout(target.serviceTarget) !== 0) {
    if (launchctl.occupancy(target.serviceTarget) === "vacant") return false;
    throw new Error(
      `launchctl could not unload ${target.serviceTarget}; plist retained.`,
    );
  }
  if (!(await launchctl.waitForUnload(target.serviceTarget)))
    throw new Error(
      `launchctl could not confirm unload of ${target.serviceTarget}; plist retained.`,
    );
  return true;
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return false;
    throw error;
  }
}

async function writeAtomically(
  path: string,
  content: string | Uint8Array,
): Promise<void> {
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, content, {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await rename(temporaryPath, path);
  } catch (error) {
    try {
      await rm(temporaryPath, { force: true });
    } catch (cleanupError) {
      throw new Error(
        `${failureMessage(error)} Temporary plist cleanup failed at ${temporaryPath}: ${failureMessage(cleanupError)}`,
        { cause: error },
      );
    }
    throw error;
  }
}
