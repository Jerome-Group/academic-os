import {
  evaluateResearchProjectAudit,
  resolveConfiguredAuditTarget,
  runCohortAudit,
} from "../cohort/index.js";
import {
  type AcademicConfig,
  loadLocalConfig,
  requireLocalConfig,
} from "../config/index.js";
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
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import {
  appendMountedAuditObservation,
  inspectMountedModule,
  inspectMountedResearchProject,
  type LocalConfig,
  OperationalError,
  readModuleControls,
  readMountedAuditHistory,
  resolveTarget,
} from "../mounted/index.js";
import {
  createJsonAuditReport,
  exitCodeForOutcome,
  renderHumanAuditReport,
  renderHumanCohortReport,
  renderHumanResearchProjectAuditReport,
} from "../report/index.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os audit --config <path> [--semester <semester> --module <module> | --research-project <key>] [--inventory mounted|drive-api] [--json]";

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
  if (
    !("activeSemester" in config) &&
    parsed.semester !== undefined &&
    (targetConfig.semester !== parsed.semester ||
      targetConfig.module !== parsed.module)
  ) {
    throw new OperationalError(
      "invalid-arguments",
      "Explicit target conflicts with the local configuration.",
    );
  }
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
  const { target, inventory, controls } =
    parsed.inventory === "drive-api"
      ? await inspectDriveModule(config)
      : await inspectMountedModule(config);
  const history = await readMountedAuditHistory(target, inventory.provenance);
  const result = planModuleConformance({
    contract: await loadModuleContract(),
    target: {
      moduleCode: target.module,
      semester: target.semester,
      identity: target.moduleRoot,
    },
    inventory,
    controls,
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
    (json
      ? JSON.stringify(
          createJsonAuditReport(target, result, recorded, "target"),
          null,
          2,
        )
      : renderHumanAuditReport(target, result, recorded, "target")) + "\n",
  );
  process.exitCode = exitCodeForOutcome(result.outcome);
}

function parseAuditArguments(arguments_: string[]): {
  configPath: string;
  semester?: string;
  module?: string;
  researchProject?: string;
  inventory: "mounted" | "drive-api";
} {
  const { values } = parseArgumentTokens({
    arguments: arguments_,
    command: "audit",
    valueFlags: [
      "--config",
      "--semester",
      "--module",
      "--research-project",
      "--inventory",
    ],
    booleanFlags: ["--json"],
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
    (researchProject !== undefined && semester !== undefined) ||
    !["mounted", "drive-api"].includes(inventory)
  ) {
    throw new OperationalError("invalid-arguments", usage);
  }
  return {
    configPath,
    ...(semester === undefined ? {} : { semester }),
    ...(module === undefined ? {} : { module }),
    ...(researchProject === undefined ? {} : { researchProject }),
    inventory: inventory as "mounted" | "drive-api",
  };
}

async function runResearchProjectAudit(
  config: AcademicConfig,
  key: string,
  inventorySource: "mounted" | "drive-api",
  json: boolean,
): Promise<void> {
  const inspected = await inspectMountedResearchProject(
    config,
    key,
    inventorySource === "drive-api"
      ? () => readResearchDriveInventory(config, key)
      : undefined,
  );
  const report = await evaluateResearchProjectAudit({
    contract: await loadResearchProjectContract(),
    ...inspected,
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

async function inspectDriveModule(config: LocalConfig) {
  const target = await resolveTarget(config);
  await ensureMaterialized(target.moduleRoot, "entry");
  const inventory = await readDriveInventory(config);
  const controls = await readModuleControls(target.moduleRoot, true);
  return { target, inventory, controls };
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
