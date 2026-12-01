import type {
  CompileResult,
  SnapshotPacket,
} from "../controls/generated/module-verification-1.js";
import { compileModuleVerification } from "../controls/module-verification.js";
import { VerificationModule } from "./module.js";
import {
  malformed,
  parseVerification,
  verificationProblem,
} from "./packets.js";
import {
  InstalledVerificationReleaseOwner,
  VerificationRelease,
} from "./release.js";
import { AcceptedSyntheticFixtureOwner } from "./synthetic-fixtures.js";

export function loadVerificationAdmission(input: unknown) {
  if (process.versions.node.split(".")[0] !== "24")
    malformed("Module verification requires Node 24.");
  const packet = parseVerification<SnapshotPacket>(input, "SnapshotPacket");
  const module = VerificationModule.fromParsedPacket({
    packet,
    fixtures: AcceptedSyntheticFixtureOwner.loadFixed(),
  });
  const release = VerificationRelease.fromInstalledOwner({
    owner: InstalledVerificationReleaseOwner.loadFixed(),
  });
  return { module, release };
}

export function compileVerificationSnapshot(input: unknown): CompileResult {
  try {
    return compileModuleVerification(loadVerificationAdmission(input));
  } catch (error) {
    return verificationProblem(error);
  }
}
