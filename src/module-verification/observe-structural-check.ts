import { basename } from "node:path";
import type {
  Check,
  CheckResult,
  LogicalFile,
} from "../controls/generated/module-verification-1.js";
import { isCuratedFileName } from "../naming/index.js";
import { isSafeRelativePath } from "../naming/destinations.js";
import { collisionKey } from "../naming/unicode.js";
import type { VerificationModule } from "./module.js";
import { jsonFile } from "./packets.js";

type SupportedCheck = Extract<
  Check,
  { kind: "controls" | "naming" | "artifact" }
>;
type Observed = Extract<CheckResult, { kind: "observed" }>;
type Failed = Extract<CheckResult, { kind: "failed" }>;

export function observeStructuralCheck(
  module: VerificationModule,
  check: SupportedCheck,
): { result: Observed | Failed; evidence: LogicalFile } {
  const path =
    "checks/" + Buffer.from(check.id).toString("base64url") + ".json";
  const material = observe(module, check);
  const evidence = jsonFile(path, { check, ...material });
  const physical = {
    byteLength: evidence.content.byteLength,
    byteSha256: evidence.content.byteSha256,
  };
  const result =
    material.findings.length > 0
      ? ({
          kind: "failed",
          check: check.id,
          reason:
            check.kind === "artifact" ? "artifact-mismatch" : "owner-finding",
          evidence: [physical],
        } satisfies Failed)
      : ({
          kind: "observed",
          check: check.id,
          claim: check.kind,
          evidence: [physical],
        } satisfies Observed);
  return { result, evidence };
}

function observe(module: VerificationModule, check: SupportedCheck) {
  if (check.kind === "controls")
    return {
      observation: module.selected.evidence,
      findings: module.selected.diagnostics.map(({ message }) => message),
    };
  if (check.kind === "artifact") {
    const artifact = module.artifact(check.artifact.id);
    const observed = module.observation(check.artifact.id);
    const sources = check.requiredSources.map(({ id }) =>
      module.observation(id),
    );
    return {
      observation: {
        artifact: artifact ?? null,
        observed: observed?.file.content.byteSha256 ?? null,
        sources: sources.map(
          (source) => source?.file.content.byteSha256 ?? null,
        ),
      },
      findings:
        !artifact || !observed || sources.some((source) => !source)
          ? ["A declared artifact or required source is missing."]
          : [],
    };
  }
  const paths: string[] = [];
  const findings: string[] = [];
  const moduleCode = module.selected.shape.head.moduleCode;
  for (const reference of check.artifacts) {
    const artifact = module.artifact(reference.id);
    if (!artifact) {
      findings.push("A declared artifact is missing.");
      continue;
    }
    const path = artifact.path;
    paths.push(path);
    if (
      !isSafeRelativePath(path) ||
      !isCuratedFileName(basename(path), moduleCode, "module-artifact-naming/1")
    )
      findings.push("A declared artifact path violates the naming policy.");
  }
  if (new Set(paths.map(collisionKey)).size !== paths.length)
    findings.push("Declared artifact paths collide under the naming policy.");
  return { observation: paths, findings };
}
