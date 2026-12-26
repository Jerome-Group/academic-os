import { loadLocalConfig } from "../config/index.js";
import { loadModuleContract } from "../contract/load-module-contract.js";
import { loadResearchProjectContract } from "../contract/load-research-project-contract.js";
import {
  type PinnedDocumentName,
  pinnedDocumentNames,
  pinnedDocumentPaths,
} from "../contract/pinned-documents.js";
import { OperationalError } from "../mounted/index.js";
import { inspectResolvedMountedResearchProject } from "../mounted/inspect-mounted-research-project.js";
import { resolveConfiguredResearchProjectRoots } from "../mounted/resolve-configured-research-project-roots.js";
import {
  executePinnedDocumentRefresh,
  executeResearchSharedControlRefresh,
  observeCohortPinnedCopies,
  type PinnedRefreshReport,
  planPinnedDocumentRefresh,
  planResearchSharedControlRefresh,
  type ResearchSharedControlRefreshReport,
} from "../pinned/index.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os pinned refresh --config <path> [--semester <id>] [--document <pinned-path>] [--apply [--recovery-root <private-path>]] [--json] or pinned refresh --config <path> --research-project <key> [--apply [--recovery-root <private-path>]] [--json]";

export async function runPinnedRefreshCommand(
  arguments_: string[],
  json: boolean,
): Promise<void> {
  const parsed = parsePinnedRefreshArguments(arguments_);
  const config = await loadLocalConfig(parsed.configPath);
  if (parsed.researchProject !== undefined) {
    if (!("activeSemester" in config)) {
      throw new OperationalError(
        "invalid-config",
        "Research shared-control refresh requires a cohort configuration.",
      );
    }
    const target = await resolveConfiguredResearchProjectRoots(
      config,
      parsed.researchProject,
      { requireProject: true },
    );
    const report = await executeResearchSharedControlRefresh({
      async readPlan() {
        const inspected = await inspectResolvedMountedResearchProject(target);
        const contract = await loadResearchProjectContract();
        return planResearchSharedControlRefresh({
          contract,
          projectKey: target.project.key,
          projectFolder: target.project.folder,
          controls: inspected.controls,
        });
      },
      target,
      mode: parsed.apply ? "apply" : "preview",
      ...(parsed.recoveryRoot === undefined
        ? {}
        : { recoveryRoot: parsed.recoveryRoot }),
    });
    process.stdout.write(
      json
        ? `${JSON.stringify(report, null, 2)}\n`
        : `${renderHuman(report)}\n`,
    );
    process.exitCode = exitCodeForRefresh(report);
    return;
  }
  if (!("activeSemester" in config)) {
    throw new OperationalError(
      "invalid-config",
      "Refreshing pinned copies reads the active cohort, which this config does not declare.",
    );
  }
  const cohort = await observeCohortPinnedCopies(config, {
    ...(parsed.semester === undefined ? {} : { semester: parsed.semester }),
    ...(parsed.document === undefined ? {} : { document: parsed.document }),
  });
  const contract = await loadModuleContract();
  const report = await executePinnedDocumentRefresh({
    plan: planPinnedDocumentRefresh({
      modules: cohort.modules,
      pinnedDocuments: contract.pinnedDocuments,
      ...(parsed.document === undefined
        ? {}
        : { documents: [parsed.document] }),
    }),
    cohort,
    mode: parsed.apply ? "apply" : "preview",
    ...(parsed.recoveryRoot === undefined
      ? {}
      : { recoveryRoot: parsed.recoveryRoot }),
  });
  process.stdout.write(
    json ? `${JSON.stringify(report, null, 2)}\n` : `${renderHuman(report)}\n`,
  );
  process.exitCode = exitCodeForRefresh(report);
}

function parsePinnedRefreshArguments(arguments_: string[]): {
  configPath: string;
  apply: boolean;
  recoveryRoot?: string;
  researchProject?: string;
  semester?: string;
  document?: PinnedDocumentName;
} {
  const { values, flags } = parseArgumentTokens({
    arguments: arguments_,
    command: "refresh",
    valueFlags: [
      "--config",
      "--research-project",
      "--semester",
      "--document",
      "--recovery-root",
    ],
    booleanFlags: ["--apply", "--json"],
    usage,
  });
  const configPath = values.get("--config");
  if (configPath === undefined) {
    throw new OperationalError("invalid-arguments", usage);
  }
  const recoveryRoot = values.get("--recovery-root");
  if (recoveryRoot !== undefined && !flags.has("--apply"))
    throw new OperationalError("invalid-arguments", usage);
  const researchProject = values.get("--research-project");
  const semester = values.get("--semester");
  const path = values.get("--document");
  const document = pinnedDocumentNames.find(
    (name) => pinnedDocumentPaths[name] === path,
  );
  if (path !== undefined && document === undefined)
    throw new OperationalError(
      "invalid-arguments",
      "Select an exact pinned Module document path.",
    );
  if (
    researchProject !== undefined &&
    (semester !== undefined || document !== undefined)
  )
    throw new OperationalError("invalid-arguments", usage);
  return {
    configPath,
    apply: flags.has("--apply"),
    ...(recoveryRoot === undefined ? {} : { recoveryRoot }),
    ...(researchProject === undefined ? {} : { researchProject }),
    ...(semester === undefined ? {} : { semester }),
    ...(document === undefined ? {} : { document }),
  };
}

function exitCodeForRefresh(
  report: PinnedRefreshReport | ResearchSharedControlRefreshReport,
): 0 | 1 | 2 {
  if (
    report.outcome === "refused" ||
    report.outcome === "incomplete" ||
    report.outcome === "partially-rewritten" ||
    report.unresolved.length > 0
  ) {
    return 2;
  }
  return report.outcome === "current" ? 0 : 1;
}

function renderHuman(
  report: PinnedRefreshReport | ResearchSharedControlRefreshReport,
): string {
  const { counts } = report;
  return [
    `Pinned document refresh: ${report.outcome} (${report.mode})`,
    `Copies: ${counts.current} current, ${counts.stale} stale, ${counts.missing} missing`,
    ...report.rewrites.map((rewrite) =>
      "module" in rewrite
        ? `Rewrite ${rewrite.module} ${rewrite.path}: ${rewrite.evidence}`
        : `Rewrite ${rewrite.project} ${rewrite.path}: ${rewrite.evidence}`,
    ),
    ...report.unresolved.map(
      ({ module, semester, reason }) =>
        `Unresolved ${semester}/${module}: ${reason}`,
    ),
    ...report.refusals.map((refusal) => `Refused ${refusal}`),
    ...(report.journal === undefined ? [] : [`Journal: ${report.journal}`]),
    closingLine(report),
  ].join("\n");
}

function closingLine(
  report: PinnedRefreshReport | ResearchSharedControlRefreshReport,
): string {
  if (report.unresolved.length > 0 || report.refusals.length > 0)
    return "Refresh incomplete. Resolve the reported problems and retry.";
  if (report.rewrites.length === 0) return "Every pinned copy is current.";
  return report.mode === "preview"
    ? "Preview only. Re-run with --apply."
    : `Rewrote ${report.rewritten} of ${report.rewrites.length}.`;
}
