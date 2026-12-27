import { isAbsolute, join } from "node:path";

import { OperationalError } from "../operational-error.js";
import { existingDirectory } from "./existing-directory.js";
import { isContainedBy } from "./is-contained-by.js";
import { resolvePrivateRoots } from "./resolve-private-roots.js";
import type { LocalConfig } from "./types.js";

export interface ResolvedConfiguredRoots {
  driveMount: string;
  stateRoot: string;
  semesterRoot: string;
}

export interface ConfiguredSemesterRoots {
  driveMount: string;
  stateRoot: string;
  semester: string;
  semesterRoot: string;
}

export async function resolveConfiguredRoots(
  config: LocalConfig,
): Promise<ResolvedConfiguredRoots> {
  validateConfigValues(config);
  const configuredSemesterRoot = config.semesterRoots[config.semester];
  if (configuredSemesterRoot === undefined) {
    throw new OperationalError(
      "missing-semester-root",
      `No semester root is configured for ${config.semester}.`,
    );
  }
  return await resolveConfiguredSemesterRoots({
    driveMount: config.driveMount,
    stateRoot: config.stateRoot,
    semester: config.semester,
    semesterRoot: configuredSemesterRoot,
  });
}

export async function resolveConfiguredSemesterRoots(
  config: ConfiguredSemesterRoots,
): Promise<ResolvedConfiguredRoots> {
  validateRootValues(config);
  const { driveMount, stateRoot } = await resolvePrivateRoots(config);
  if (
    typeof config.semesterRoot !== "string" ||
    config.semesterRoot.length === 0
  ) {
    throw new OperationalError(
      "invalid-config",
      `Semester root for ${config.semester} must be a non-empty string.`,
    );
  }
  if (isAbsolute(config.semesterRoot)) {
    throw new OperationalError(
      "out-of-root",
      "A semester root must be relative to the configured Drive mount.",
    );
  }
  const semesterCandidate = join(driveMount, config.semesterRoot);
  if (!isContainedBy(driveMount, semesterCandidate)) {
    throw new OperationalError(
      "out-of-root",
      `The configured semester root escapes the Drive mount: ${config.semesterRoot}.`,
    );
  }
  const semesterRoot = await existingDirectory(
    semesterCandidate,
    "semester-root",
  );
  if (!isContainedBy(driveMount, semesterRoot)) {
    throw new OperationalError(
      "out-of-root",
      "The resolved semester root escapes the Drive mount.",
    );
  }
  return { driveMount, stateRoot, semesterRoot };
}

function validateConfigValues(config: LocalConfig): void {
  validateRootValues({
    driveMount: config.driveMount,
    stateRoot: config.stateRoot,
    semester: config.semester,
    semesterRoot: config.semesterRoots?.[config.semester] ?? "",
  });
  if (config.module.length === 0) {
    throw new OperationalError(
      "invalid-config",
      "module must be a non-empty string.",
    );
  }
  if (!/^[A-Z]{2,4}\d{4}[A-Z]?$/u.test(config.module)) {
    throw new OperationalError(
      "invalid-config",
      `Module must be an uppercase module code, received ${config.module}.`,
    );
  }
}

function validateRootValues(config: ConfiguredSemesterRoots): void {
  for (const [name, value] of [
    ["driveMount", config.driveMount],
    ["stateRoot", config.stateRoot],
    ["semester", config.semester],
  ]) {
    if (typeof value !== "string" || value.length === 0) {
      throw new OperationalError(
        "invalid-config",
        `${name} must be a non-empty string.`,
      );
    }
  }
  if (!isAbsolute(config.driveMount) || !isAbsolute(config.stateRoot)) {
    throw new OperationalError(
      "invalid-config",
      "driveMount and stateRoot must be absolute paths.",
    );
  }
}
