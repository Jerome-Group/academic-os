import {
  evaluateResearchProjectAudit,
  resolveConfiguredAuditTarget,
  runCohortAudit,
} from "../cohort/index.js";
import {
  type AcademicConfig,
  type LoadedConfig,
  loadLocalConfig,
  requireLocalConfig,
} from "../config/index.js";
import { canonicalContextConformance } from "../conformance/canonical-context-conformance.js";
import {
  planModuleConformance,
  type ResearchProjectInventory,
} from "../conformance/index.js";
import { loadModuleContract } from "../contract/load-module-contract.js";
import { loadResearchProjectContract } from "../contract/load-research-project-contract.js";
import {
  createGoogleDriveFilesClient,
  inventoryDriveModule,
} from "../drive/index.js";
import {
  appendMountedAuditObservation,
  inspectMountedModule,
  inspectMountedResearchProject,
  type LocalConfig,
  OperationalError,
  readMountedAuditHistory,
} from "../mounted/index.js";
import {
  createCanonicalStructuralAuditReport,
  createJsonAuditReport,
  exitCodeForOutcome,
  renderHumanAuditReport,
  renderHumanCanonicalStructuralAuditReport,
  renderHumanCohortReport,
  renderHumanResearchProjectAuditReport,
} from "../report/index.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os audit --config <path> [--semester <semester> --module <module> [--migration] | --research-project <key>] [--inventory mounted|drive-api] [--json]";

export async function runAuditCommand(
  arguments_: string[],
  json: boolean,
): Promise<void> {
  const parsed = parseAuditArguments(arguments_);
  const config = await loadLocalConfig(parsed.configPath);
  if (parsed.researchProject !== undefined) {
    if (!("activeSemester" in config)) {
      throw new OperationalError(
        "invalid-config",
        "Research-project audit requires an academic configuration.",
      );
    }
    await runResearchProjectAudit(
      config,
      parsed.researchProject,
      parsed.inventory,
      json,
    );
    return;
  }
  if (
    "activeSemester" in config &&
    parsed.semester === undefined &&
    parsed.module === undefined
  ) {
    await runActiveCohort(config, parsed.inventory, json);
    return;
  }
  const targetConfig =
    "activeSemester" in config
      ? resolveConfiguredAuditTarget(
          config,
          parsed.semester ?? "",
          parsed.module ?? "",
        )
      : requireLocalConfig(config);
  requireMigrationTarget(config, parsed);
  await runTargetAudit(targetConfig, parsed, json);
}

async function runActiveCohort(
  config: AcademicConfig,
  inventory: "mounted" | "drive-api",
  json: boolean,
): Promise<void> {
  if (inventory === "drive-api") {
    throw new OperationalError(
      "invalid-arguments",
      "Drive API inventory requires an explicit semester and module target.",
    );
  }
  const report = await runCohortAudit(config);
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${renderHumanCohortReport(report)}\n`,
  );
  process.exitCode = exitCodeForOutcome(report.outcome);
}

async function runTargetAudit(
  config: LocalConfig,
  parsed: ReturnType<typeof parseAuditArguments>,
  json: boolean,
): Promise<void> {
  const mounted = await inspectMountedModule(config, { controls: "any" });
  const mode = parsed.migration ? "migration" : "target";
  if (
    mounted.controlRead.kind === "canonical" &&
    mounted.controlRead.shape.head.contractVersion === 9 &&
    mounted.controlRead.coverage === "validated-module-data" &&
    parsed.inventory === "mounted"
  ) {
    const report = createCanonicalStructuralAuditReport(
      mounted.target,
      mounted.controlRead,
      mounted.inventory,
      await loadModuleContract(),
      mode,
    );
    if (report) {
      process.stdout.write(
        json
          ? `${JSON.stringify(report, null, 2)}\n`
          : `${renderHumanCanonicalStructuralAuditReport(report)}\n`,
      );
      process.exitCode = exitCodeForOutcome(report.outcome);
      return;
    }
  }
  if (
    mounted.controlRead.kind !== "legacy" &&
    mounted.controlRead.kind !== "selected"
  ) {
    const read = mounted.controlRead;
    const contextConformance =
      read.kind === "canonical" ? canonicalContextConformance(read) : undefined;
    const refusal = {
      outcome: "unsupported-controls",
      controlShape: read.shape,
      coverage: read.coverage,
      diagnostics: read.diagnostics,
      ...(contextConformance ? { contextConformance } : {}),
      remediation:
        "Run academic-os module inspect for supported read-only controls. Canonical structural audit requires a complete Contract 9 selection and mounted inventory.",
    };
    process.stdout.write(
      json
        ? `${JSON.stringify(refusal, null, 2)}\n`
        : `${refusal.outcome}: ${refusal.remediation} ${read.diagnostics.map((item) => `${item.code} at ${item.path}: ${item.message}`).join(" ")}\n${contextConformance ? "The selected Terms and Decisions supply domain context. CONTEXT.md is optional.\n" : ""}`,
    );
    process.exitCode = 2;
    return;
  }
  const inventory =
    parsed.inventory === "drive-api"
      ? await readDriveInventory(config)
      : mounted.inventory;
  const { target, controls } = mounted;
  const history = await readMountedAuditHistory(target);
  const result = planModuleConformance({
    contract: await loadModuleContract(),
    target: {
      moduleCode: target.module,
      semester: target.semester,
      identity: target.moduleRoot,
    },
    inventory,
    controls,
    ...(mounted.selectedControls === undefined
      ? {}
      : { selectedControls: mounted.selectedControls }),
    ...(history.previous === undefined
      ? {}
      : { priorObservation: history.previous }),
    observedAt: new Date().toISOString(),
  });
  const recorded = await appendMountedAuditObservation({
    target,
    observation: result.observation,
    comparison: result.comparison,
    historyDiagnostics: history.diagnostics,
  });
  process.stdout.write(
    json
      ? `${JSON.stringify({ ...createJsonAuditReport(target, result, recorded, mode), controlShape: mounted.controlRead.shape, controlReadCoverage: mounted.controlRead.coverage }, null, 2)}\n`
      : `${renderHumanAuditReport(target, result, recorded, mode)}\nControl shape: ${mounted.controlRead.kind}; ${mounted.controlRead.kind === "legacy" ? `schema=${JSON.stringify(mounted.controlRead.shape.declared.schemaVersion)}; contract=${JSON.stringify(mounted.controlRead.shape.declared.contractVersion)}` : `authority=${JSON.stringify(mounted.controlRead.shape)}`}; coverage=${mounted.controlRead.coverage}.\n`,
  );
  process.exitCode = exitCodeForOutcome(result.outcome);
}

function requireMigrationTarget(
  config: LoadedConfig,
  parsed: ReturnType<typeof parseAuditArguments>,
): void {
  if (
    parsed.migration &&
    (!("activeSemester" in config) ||
      config.semesters[parsed.semester ?? ""]?.status !== "past")
  ) {
    throw new OperationalError(
      "invalid-arguments",
      "Migration mode requires an explicitly configured past-semester target.",
    );
  }
}

function parseAuditArguments(arguments_: string[]): {
  configPath: string;
  semester?: string;
  module?: string;
  researchProject?: string;
  migration: boolean;
  inventory: "mounted" | "drive-api";
} {
  const { values, flags } = parseArgumentTokens({
    arguments: arguments_,
    command: "audit",
    valueFlags: [
      "--config",
      "--semester",
      "--module",
      "--research-project",
      "--inventory",
    ],
    booleanFlags: ["--migration", "--json"],
    usage,
  });
  const configPath = values.get("--config");
  const semester = values.get("--semester");
  const module = values.get("--module");
  const researchProject = values.get("--research-project");
  const inventory = values.get("--inventory") ?? "mounted";
  if (
    configPath === undefined ||
    (semester === undefined) !== (module === undefined) ||
    (flags.has("--migration") && semester === undefined) ||
    (researchProject !== undefined && semester !== undefined) ||
    (researchProject !== undefined && flags.has("--migration")) ||
    !["mounted", "drive-api"].includes(inventory)
  ) {
    throw new OperationalError("invalid-arguments", usage);
  }
  return {
    configPath,
    ...(semester === undefined ? {} : { semester }),
    ...(module === undefined ? {} : { module }),
    ...(researchProject === undefined ? {} : { researchProject }),
    migration: flags.has("--migration"),
    inventory: inventory as "mounted" | "drive-api",
  };
}

async function runResearchProjectAudit(
  config: AcademicConfig,
  key: string,
  inventorySource: "mounted" | "drive-api",
  json: boolean,
): Promise<void> {
  const mounted = await inspectMountedResearchProject(config, key);
  const inventory =
    inventorySource === "drive-api"
      ? await readResearchDriveInventory(config, key)
      : mounted.inventory;
  const report = await evaluateResearchProjectAudit({
    contract: await loadResearchProjectContract(),
    target: mounted.target,
    inventory,
    controls: mounted.controls,
  });
  process.stdout.write(
    json
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${renderHumanResearchProjectAuditReport(report)}\n`,
  );
  process.exitCode = exitCodeForOutcome(report.outcome);
}

async function readResearchDriveInventory(
  config: AcademicConfig,
  key: string,
): Promise<ResearchProjectInventory> {
  const folderId = config.driveApi?.researchProjectFolderIds?.[key];
  if (typeof folderId !== "string" || folderId.length === 0) {
    throw new OperationalError(
      "invalid-config",
      `Drive API inventory requires driveApi.researchProjectFolderIds.${key}.`,
    );
  }
  const inventory = await inventoryDriveModule(
    { moduleCode: key, moduleFolderId: folderId },
    createGoogleDriveFilesClient(),
  );
  if (inventory.provenance.completeness === "partial") {
    const evidence = inventory.provenance.diagnostics
      .map(({ kind, evidence: detail }) => `${kind}: ${detail}`)
      .join(" ");
    throw new OperationalError(
      "unsafe-inventory",
      `Drive API inventory is incomplete. ${evidence}`,
      { inventoryProvenance: inventory.provenance },
    );
  }
  return {
    projectKey: key,
    entries: inventory.entries,
    ...(inventory.excludedEntries === undefined
      ? {}
      : { excludedEntries: inventory.excludedEntries }),
    provenance: inventory.provenance,
  };
}

async function readDriveInventory(config: LocalConfig) {
  const moduleFolderId = config.driveApi?.moduleFolderId;
  if (typeof moduleFolderId !== "string" || moduleFolderId.length === 0) {
    throw new OperationalError(
      "invalid-config",
      `Drive API inventory requires driveApi.moduleFolderId for ${config.module}.`,
    );
  }
  const inventory = await inventoryDriveModule(
    { moduleCode: config.module, moduleFolderId },
    createGoogleDriveFilesClient(),
  );
  if (inventory.provenance.completeness === "partial") {
    const evidence = inventory.provenance.diagnostics
      .map(({ kind, evidence: detail }) => `${kind}: ${detail}`)
      .join(" ");
    throw new OperationalError(
      "unsafe-inventory",
      `Drive API inventory is incomplete. ${evidence}`,
      { inventoryProvenance: inventory.provenance },
    );
  }
  return inventory;
}
