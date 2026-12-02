import type {
  Check,
  CompileResult,
  KitManifest,
  KitPacket,
  LogicalFile,
  Plan,
  PlanPrerequisite,
} from "./generated/module-verification-1.js";
import { moduleHeadPath } from "./authority-paths.js";
import type { VerificationModule } from "../module-verification/module.js";
import type { VerificationRelease } from "../module-verification/release.js";
import {
  binding,
  bytes,
  jsonFile,
  logicalFile,
  malformed,
  parseVerification,
  requireBinding,
  requireBudget,
  valueBinding,
  verificationProblem,
} from "../module-verification/packets.js";

const verificationKitBase = ".agents/skills/verify/";
function featureFilename(check: Check): string {
  return `${Buffer.from(check.id).toString("base64url")}.md`;
}
function renderVerificationInstructions(
  plan: Plan,
  release: VerificationRelease,
  source: "synthetic" | "acquired",
): LogicalFile[] {
  const features = plan.checks.map((check) => ({
    check,
    name: featureFilename(check),
  }));
  const replace = (template: string, fields: Record<string, string>) =>
    Object.entries(fields).reduce(
      (text, [key, value]) => text.replaceAll(`{${key}}`, value),
      template,
    );
  const featureFiles = features.map(({ check, name }) =>
    logicalFile(
      `${verificationKitBase}features/${name}`,
      replace(release.template("feature.template.md"), {
        target: JSON.stringify(check),
        entry: `Module ${plan.moduleCode}. Check ${check.id}. Read plan.json and the exact snapshot observations before judging.`,

        limitations:
          check.kind === "workflow" && check.scope === "native-execution"
            ? "Native execution requires the acquisition owner. Keep this prerequisite unmet."
            : check.kind === "assessment" || check.kind === "mathematics"
              ? "A contract check cannot establish correctness. Derive a separate review from the exact allowed sources. Preserve uncertainty and evidence strength. Individual context acceptance and protocol evaluation are separate prerequisites."
              : source === "acquired"
                ? "The structural kit binds the exact supplied bytes checked by their held acquisition or publication owner. Execution requires separate authority."
                : "The result applies only to the exact supplied synthetic observation closure. Preserve all raw evidence and refusals.",
      }),
    ),
  );
  return [
    logicalFile(
      "AGENTS.md",
      replace(release.template("candidate-AGENTS.template.md"), {
        moduleCode: plan.moduleCode,
      }),
    ),
    logicalFile(
      `${verificationKitBase}SKILL.md`,
      replace(release.template("skill.template.md"), {
        moduleCode: plan.moduleCode,
        scopeDescription:
          source === "acquired"
            ? "Inspect the structural acquisition kit"
            : "Inspect and run the bound synthetic verification kit",
        scopeInstructions: release
          .template(`${source}-scope.template.md`)
          .trimEnd(),
        features: features
          .map((item) => `- [${item.check.id}](${`features/${item.name}`})`)
          .join("\n"),
      }),
    ),
    logicalFile(
      `${verificationKitBase}features/README.md`,
      `${features.map((item) => `- [${item.check.id}](${item.name})`).join("\n")}\n`,
    ),
    ...featureFiles,
  ];
}
export function compileModuleVerification(input: {
  module: VerificationModule;
  release: VerificationRelease;
}): CompileResult {
  try {
    const { module, release } = input;
    requireBinding(
      "declared-verification-runtime",
      module.verification.runtime,
      release.binding,
      "stale-input",
    );
    const head = module.packet.selectedFiles.find(
      (file) => file.path === moduleHeadPath,
    );
    const generation = module.packet.selectedFiles.find(
      (file) => file.path === module.selected.shape.head.generation.file,
    );
    const template = release.packet.templates.find(
      (file) => file.path === "candidate-AGENTS.template.md",
    );
    if (!head || !generation || !template)
      malformed("Missing exact plan input.");
    const prerequisites: PlanPrerequisite[] = [];
    const subject = (
      check: Check,
      reference: { kind: "evidence" | "artifact"; id: string },
    ) => {
      if (!module.observation(reference.id))
        prerequisites.push({
          kind: "missing-subject",
          check: check.id,
          reference,
        });
    };
    for (const check of module.verification.checks) {
      switch (check.kind) {
        case "controls":
          break;
        case "naming":
          for (const artifact of check.artifacts) subject(check, artifact);
          break;
        case "artifact":
          subject(check, check.artifact);
          for (const source of check.requiredSources) subject(check, source);
          break;
        case "build":
          subject(check, check.artifact);
          break;
        case "workflow":
          subject(check, check.procedure);
          break;
        case "assessment":
          subject(check, check.submission);
          subject(check, check.question);
          break;
        case "mathematics":
          subject(check, check.claim.source);
          subject(check, check.attempt);
          if (module.observation(check.claim.source.id))
            module.fragment(check.claim);
          break;
        default: {
          const exhaustive: never = check;
          return exhaustive;
        }
      }
    }
    const plan: Plan = {
      protocol: "module-verification-plan/1",
      module: module.selected.shape.head.module,
      moduleCode: module.selected.shape.head.moduleCode,
      selectedHead: binding(bytes(head.content)),
      selectedGeneration: binding(bytes(generation.content)),
      inputManifest: module.inputBinding,
      procedurePreferences: module.preferencesBinding,
      acceptedDecisions: valueBinding(module.packet.acceptedDecisions),
      runtimeRelease: release.binding,
      entryTemplate: binding(bytes(template.content)),
      evaluationPolicy: module.verification.evaluationPolicy,
      checks: structuredClone(module.verification.checks),
      prerequisites,
    };
    const files = [
      ...renderVerificationInstructions(
        plan,
        release,
        module.packet.admission.kind === "acquisition-handle/1"
          ? "acquired"
          : "synthetic",
      ),
      jsonFile(`${verificationKitBase}plan.json`, plan),
      logicalFile(
        `${verificationKitBase}run.mjs`,
        bytes(release.packet.runner),
      ),
      jsonFile(`${verificationKitBase}runtime-release.json`, release.packet),
      jsonFile(
        `${verificationKitBase}runtime-release-anchor.json`,
        release.anchor,
      ),
    ].sort((a, b) => Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)));
    const first = files[0];
    if (!first) malformed("Compiler emitted no kit.");
    const entries = files.map((file) => ({
      path: file.path,
      binding: binding(bytes(file.content)),
    }));
    const firstEntry = entries[0];
    if (!firstEntry) malformed("Compiler emitted no manifest.");
    const manifest: KitManifest = {
      protocol: "module-verification-kit/1",
      plan: valueBinding(plan),
      runtimeRelease: release.binding,
      files: [firstEntry, ...entries.slice(1)],
    };
    const kit: KitPacket = {
      plan,
      releaseAuthority: release.anchor,
      files: [
        first,
        ...files.slice(1),
        jsonFile(`${verificationKitBase}manifest.json`, manifest),
      ],
      manifest,
      digest: valueBinding(manifest),
    };
    parseVerification<KitPacket>(kit, "KitPacket", false);
    const result: CompileResult = { kind: "compiled", kit };
    requireBudget(result, "response");
    return result;
  } catch (error) {
    return verificationProblem(error);
  }
}
