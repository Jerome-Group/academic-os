import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";
import { resolveConfiguredAuditTarget } from "../cohort/index.js";
import type { AcademicConfig, ConfiguredModule } from "../config/index.js";
import { moduleControlPaths } from "../conformance/control-paths.js";
import { planModuleConformance } from "../conformance/index.js";
import { selectedAuthorityText } from "../conformance/selected-control-authority.js";
import { loadModuleContract } from "../contract/load-module-contract.js";
import { moduleHeadPath } from "../controls/authority-paths.js";
import { recordAuthorityPaths } from "../controls/record-selection.js";
import { assessLearningMaterials } from "../learning-materials/index.js";
import {
  inspectMountedModule,
  observeModuleImportStatus,
} from "../mounted/index.js";
import { readMountedCanonicalGeneration } from "../mounted/read-mounted-canonical-generation.js";
import { OperationalError } from "../operational-error.js";
import { createCanonicalStructuralAuditReport } from "../report/index.js";
import { codexSearchDirectories } from "./codex-search-path.js";
import { moduleSessionDirectory } from "./file-routine-artifacts.js";
import { verifyMaintenanceControlAuthority } from "./maintenance-control-authority.js";
import { runMaintenanceProcess } from "./maintenance-process.js";
import {
  stageMaintenanceSafetyEvidence,
  verifyMaintenanceSafetyEvidence,
} from "./maintenance-safety-evidence.js";
import {
  auditEvidence,
  createModuleMaintenanceWorkOrder,
  type MaintenanceImportObservation,
} from "./module-maintenance-work-order.js";
import { MODULE_PASS_SCHEMA } from "./module-pass-schema.js";
import { morningSessionPrompt } from "./morning-session-prompt.js";
import { observeMaintenanceCuration } from "./observe-maintenance-curation.js";
import { readModulePassOutcome } from "./read-module-pass-outcome.js";
import { failedModulePass, routineFailure } from "./routine-failure.js";
import {
  type MorningSessionSettings,
  validateMorningSessionOverride,
} from "./session-settings.js";
import type {
  ModulePassOutcome,
  ModuleSessionPort,
  RoutineFailure,
} from "./types.js";
import {
  validateWriteJournal,
  WRITE_JOURNAL_FILENAME,
} from "./write-journal.js";

export const MORNING_SESSION_MODEL = "gpt-6-luna";
export const MORNING_SESSION_REASONING_EFFORT = "max";
export const MORNING_SESSION_SANDBOX = "workspace-write";
const IMPORT_FRESHNESS_HOURS = 24;

const SESSION_LOG_FILENAME = "session.log";
const SESSION_SCHEMA_FILENAME = "result-schema.json";
export const MORNING_SESSION_RESULT_FILENAME = "result.json";
export const MORNING_SESSION_WORK_ORDER_FILENAME = "work-order.json";
export const MORNING_SESSION_AUDIT_BEFORE_FILENAME = "audit-before.json";
export const MORNING_SESSION_AUDIT_AFTER_FILENAME = "audit-after.json";
export const MORNING_SESSION_VALIDATED_OUTCOME_FILENAME =
  "validated-outcome.json";
export const MORNING_SESSION_ORIGINAL_CONTROLS_DIRECTORY = "original-controls";
export const MORNING_SESSION_WRITE_JOURNAL_DIRECTORY = "write-journal";

export interface CodexSessionRunnerInput {
  codexPath: string;
  moduleRoot: string;
  logPath: string;
  arguments: string[];
}

export type CodexSessionRunner = (
  input: CodexSessionRunnerInput,
) => Promise<number>;

export function codexSessionArguments(input: {
  prompt: string;
  schemaPath: string;
  resultPath: string;
  writeJournalDirectory: string;
  sessionSettings?: MorningSessionSettings;
}): string[] {
  const settings =
    input.sessionSettings === undefined
      ? {
          model: MORNING_SESSION_MODEL,
          reasoningEffort: MORNING_SESSION_REASONING_EFFORT,
        }
      : validateMorningSessionOverride(input.sessionSettings);
  return [
    "exec",
    "--model",
    settings.model,
    "--config",
    `model_reasoning_effort="${settings.reasoningEffort}"`,
    "--config",
    "features.context_management=false",
    "--config",
    `developer_instructions=${JSON.stringify(`${input.prompt}

## Session recovery

This unattended Maintenance assignment remains active after context compaction. Resume it without asking for a new task. The current working directory is the assigned Module root.
Use local shell filesystem tools for Module inspection and writes, journal updates and recovery reads. Never use application-backend or context-window tools, including manual context resets, for this assignment. Allow normal automatic compaction to retain these instructions.
Read the exact persisted work order at ${join(dirname(input.resultPath), MORNING_SESSION_WORK_ORDER_FILENAME)}, the report schema at ${input.schemaPath}, and the current journal at ${join(input.writeJournalDirectory, WRITE_JOURNAL_FILENAME)}. Reconcile completed intent/result pairs with current Module controls and registers before continuing; do not repeat completed writes. An unmatched intent requires fresh target inspection before deciding its outcome. Preserve all unattended limits and report every domain, including failures and parked decisions, in the schema-enforced final message saved by the harness to ${input.resultPath}.
Use bounded inventories and targeted excerpts, with explicit output limits and pagination, for controls, registers and source evidence. Recover progress from the work order, journal and current Module files. Never read, search or replay session.log, active process output logs, Codex transcripts or chat history; they are not recovery inputs. The journal directory ${input.writeJournalDirectory} remains the only writable private artifact directory.
`)}`,
    "--sandbox",
    MORNING_SESSION_SANDBOX,
    "--skip-git-repo-check",
    "--add-dir",
    input.writeJournalDirectory,
    "--output-schema",
    input.schemaPath,
    "--output-last-message",
    input.resultPath,
    "Run the assigned Module Maintenance pass and return its structured report.",
  ];
}

export function createCodexModuleSession(input: {
  config: AcademicConfig;
  codexPath: string;
  date: string;
  artifactStateRoot?: string;
  sessionSettings?: MorningSessionSettings;
  runner?: CodexSessionRunner;
  clock?: () => Date;
}): ModuleSessionPort {
  if (input.sessionSettings !== undefined)
    validateMorningSessionOverride(input.sessionSettings);
  return {
    run: async (module) => {
      const moduleArtifacts = moduleSessionDirectory({
        stateRoot: input.artifactStateRoot ?? input.config.stateRoot,
        date: input.date,
        module: module.module,
      });
      await mkdir(moduleArtifacts, { recursive: true });
      const completed: AttemptResult[] = [];
      let correction: string | undefined;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const artifacts = await mkdtemp(join(moduleArtifacts, "attempt-"));
        try {
          const result = await runSession({
            ...input,
            module,
            artifacts,
            ...(correction === undefined ? {} : { correction }),
          });
          completed.push(result);
          if (!result.retryable || attempt === 1) break;
          correction = result.correction;
        } catch (error) {
          completed.push({
            artifacts,
            retryable: false,
            correction: "",
            outcome: failedModulePass(error, "session-failed"),
          });
          break;
        }
      }
      const final = completed.at(-1);
      if (final === undefined) throw new Error("No maintenance attempt ran.");
      return {
        ...module,
        artifacts: final.artifacts,
        ...mergeAttemptOutcomes(completed.map(({ outcome }) => outcome)),
      };
    },
  };
}

interface AttemptResult {
  artifacts: string;
  retryable: boolean;
  correction: string;
  outcome: ModulePassOutcome;
}

async function runSession(input: {
  config: AcademicConfig;
  codexPath: string;
  date: string;
  module: ConfiguredModule;
  artifacts: string;
  sessionSettings?: MorningSessionSettings;
  runner?: CodexSessionRunner;
  clock?: () => Date;
  correction?: string;
}): Promise<AttemptResult> {
  const configured = resolveConfiguredAuditTarget(
    input.config,
    input.module.semester,
    input.module.module,
  );
  const observedAt = (input.clock ?? (() => new Date()))().toISOString();
  const contract = await loadModuleContract();
  const before = await inspectMountedModule(configured, { controls: "any" });
  if (before.controlRead.kind === "canonical")
    return observeCanonicalStructure(before, contract, input.artifacts);
  if (
    before.controlRead.kind !== "legacy" &&
    before.controlRead.kind !== "selected"
  )
    throw new OperationalError(
      "invalid-target",
      "Module control authority cannot be observed for Morning Maintenance.",
    );
  const beforePlan = planModuleConformance({
    contract,
    target: observationTarget(before.target),
    controls: before.controls,
    ...(before.selectedControls === undefined
      ? {}
      : { selectedControls: before.selectedControls }),
    inventory: before.inventory,
    observedAt,
  });

  await mkdir(input.artifacts, { recursive: true });
  const resultPath = join(input.artifacts, MORNING_SESSION_RESULT_FILENAME);
  const schemaPath = join(input.artifacts, SESSION_SCHEMA_FILENAME);
  const writeJournalDirectory = join(
    input.artifacts,
    MORNING_SESSION_WRITE_JOURNAL_DIRECTORY,
  );
  const writeJournalPath = join(writeJournalDirectory, WRITE_JOURNAL_FILENAME);
  await rm(resultPath, { force: true });
  await mkdir(writeJournalDirectory);
  await writeFile(writeJournalPath, "");
  await preserveOriginalControls(
    before.selectedControls === undefined
      ? before.controls
      : Object.fromEntries(
          Object.entries(before.controls).filter(
            ([name]) =>
              ![
                "definition",
                "sourceMap",
                "taskRegister",
                "textbookRegister",
              ].includes(name),
          ),
        ),
    before.inventory.entries,
    input.artifacts,
  );
  await writeJson(
    join(input.artifacts, MORNING_SESSION_AUDIT_BEFORE_FILENAME),
    auditEvidence(beforePlan),
  );

  const preflightFailures: RoutineFailure[] = [];
  const imports = await importObservation(
    configured,
    observedAt,
    preflightFailures,
  );
  const learningSources = assessLearningMaterials(
    before.selectedControls !== undefined ||
      before.inventory.entries.some(
        ({ path, kind }) =>
          path === moduleControlPaths.sourceMap && kind === "file",
      )
      ? before.controls.sourceMap
      : undefined,
    before.inventory,
  );
  learningSources.problems = learningSources.problems.map((problem) =>
    selectedAuthorityText(problem, before.selectedControls),
  );
  const safetyProcedure = await stageMaintenanceSafetyEvidence({
    artifacts: input.artifacts,
  });
  const curation = await observeMaintenanceCuration({
    module: input.module.module,
    semester: input.module.semester,
    moduleRoot: before.target.moduleRoot,
    inventory: before.inventory,
    controls: before.controls,
    imports,
  });
  await writeJson(join(input.artifacts, "curation-before.json"), curation);
  const workOrder = createModuleMaintenanceWorkOrder({
    curation,
    safetyProcedure,
    module: {
      code: input.module.module,
      semester: input.module.semester,
    },
    observedAt,
    plan: beforePlan,
    imports,
    learningSources,
    writeJournalDirectory,
    writeJournalPath,
  });
  await writeJson(
    join(input.artifacts, MORNING_SESSION_WORK_ORDER_FILENAME),
    workOrder,
  );
  await writeJson(schemaPath, MODULE_PASS_SCHEMA);

  await verifyMaintenanceSafetyEvidence(safetyProcedure);
  try {
    await verifyMaintenanceControlAuthority({
      moduleRoot: before.target.moduleRoot,
      module: input.module.module,
      semester: input.module.semester,
      selected: before.selectedControls,
    });
  } catch (error) {
    const outcome = failedModulePass(error, "maintenance-authority-changed");
    outcome.parked.push({
      item: "Module control authority",
      reason:
        "Authority changed or became unreadable before dispatch; no child was launched. Reconcile in an attended session.",
      evidence: error instanceof Error ? error.message : String(error),
    });
    await writeJson(
      join(input.artifacts, MORNING_SESSION_VALIDATED_OUTCOME_FILENAME),
      {
        schemaVersion: 1,
        journal: validateWriteJournal({
          contents: "",
          outcome,
          changedPaths: [],
        }),
        outcome,
      },
    );
    return {
      artifacts: input.artifacts,
      retryable: false,
      correction: "",
      outcome,
    };
  }

  let exitCode = 1;
  let runnerFailure: RoutineFailure | undefined;
  try {
    exitCode = await (input.runner ?? spawnCodex)({
      codexPath: input.codexPath,
      moduleRoot: before.target.moduleRoot,
      logPath: join(input.artifacts, SESSION_LOG_FILENAME),
      arguments: codexSessionArguments({
        prompt: morningSessionPrompt(
          input.module.module,
          workOrder,
          input.correction,
        ),
        schemaPath,
        resultPath,
        writeJournalDirectory,
        ...(input.sessionSettings === undefined
          ? {}
          : { sessionSettings: input.sessionSettings }),
      }),
    });
  } catch (error) {
    runnerFailure = routineFailure(error, "session-runner-failed");
  }

  let outcome: ModulePassOutcome;
  let parsed = true;
  try {
    outcome = readModulePassOutcome(await readFile(resultPath, "utf8"));
  } catch (error) {
    parsed = false;
    outcome = failedModulePass(error, "session-result-unreadable");
  }
  outcome.failures.push(...preflightFailures);
  if (runnerFailure !== undefined) outcome.failures.push(runnerFailure);
  if (runnerFailure === undefined && exitCode !== 0) {
    outcome.failures.push({
      code: "session-exit",
      message: `The session exited with status ${exitCode}.`,
    });
  }

  let authorityUnchanged = true;
  try {
    await verifyMaintenanceControlAuthority({
      moduleRoot: before.target.moduleRoot,
      module: input.module.module,
      semester: input.module.semester,
      selected: before.selectedControls,
    });
  } catch (error) {
    authorityUnchanged = false;
    outcome.failures.push(
      routineFailure(error, "maintenance-authority-changed"),
    );
    outcome.parked.push({
      item: "Module control authority",
      reason:
        "Attended reconciliation required; child and concurrent changes cannot be attributed from this observation.",
      evidence: error instanceof Error ? error.message : String(error),
    });
  }

  const postflight = await postflightAudit({
    configured,
    contract,
    beforePlan,
    beforeControls: before.controls,
    artifacts: input.artifacts,
    outcome,
    ...(input.clock === undefined ? {} : { clock: input.clock }),
  });
  const prohibitedChanges = postflight.changedPaths.filter(
    (path) =>
      recordAuthorityPaths.includes(path) ||
      (before.selectedControls !== undefined &&
        (path.startsWith(".academic-os/module-records/") ||
          [
            moduleControlPaths.definition,
            moduleControlPaths.sourceMap,
            moduleControlPaths.taskRegister,
            moduleControlPaths.textbookRegister,
          ].some((control) => control === path))),
  );
  if (prohibitedChanges.length > 0) {
    authorityUnchanged = false;
    outcome.failures.push({
      code: "maintenance-control-write-prohibited",
      message: `Unattended control publication/amendment is unauthorized: ${prohibitedChanges.join(", ")}. Reconcile these observed changes in an attended session.`,
    });
  }
  if (!authorityUnchanged)
    outcome.maintenance = outcome.maintenance.map((entry) => ({
      ...entry,
      status: "failed",
      evidence: [
        ...entry.evidence,
        "Control authority or protected records changed; this pass cannot verify completion against its preflight basis.",
      ],
    }));
  let journal = {
    valid: false,
    operations: 0,
    completedPaths: [] as string[],
    failures: [] as RoutineFailure[],
  };
  try {
    journal = validateWriteJournal({
      contents: await readFile(writeJournalPath, "utf8"),
      outcome,
      changedPaths: postflight.changedPaths,
    });
  } catch (error) {
    journal.failures.push({
      code: "write-journal-unreadable",
      message: `The session write journal cannot be read: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
  outcome.failures.push(...journal.failures);
  await writeJson(
    join(input.artifacts, MORNING_SESSION_VALIDATED_OUTCOME_FILENAME),
    { schemaVersion: 1, journal, outcome },
  );

  const retryFindings = [...postflight.regressions, ...postflight.residual];
  const nonAuditFailures = outcome.failures.filter(
    ({ code }) =>
      code !== "post-audit-regression" &&
      code !== "post-audit-residual" &&
      code !== "curation-pending" &&
      code !== "curation-observation-unavailable",
  );
  const retryable =
    authorityUnchanged &&
    exitCode === 0 &&
    parsed &&
    journal.valid &&
    preflightFailures.length === 0 &&
    outcome.parked.length === 0 &&
    nonAuditFailures.length === 0 &&
    retryFindings.length > 0 &&
    retryFindings.every((finding) =>
      isSafeDeterministicCorrection(finding, postflight.proposedDirectories),
    );
  return {
    artifacts: input.artifacts,
    retryable,
    correction: `The first pass left these safe deterministic findings. Correct only these findings, then repeat the complete Maintenance report: ${findingNames(retryFindings)}.`,
    outcome,
  };
}

async function observeCanonicalStructure(
  before: Awaited<ReturnType<typeof inspectMountedModule>>,
  contract: Awaited<ReturnType<typeof loadModuleContract>>,
  artifacts: string,
): Promise<AttemptResult> {
  const selectedHead = before.controlRead.evidence.find(
    ({ path }) => path === moduleHeadPath,
  );
  if (!selectedHead)
    throw new OperationalError(
      "invalid-target",
      "Canonical Module head is unavailable.",
    );
  const { read, revalidate } = await readMountedCanonicalGeneration({
    root: before.target.moduleRoot,
    moduleCode: before.target.module,
    headSha256: selectedHead.sha256,
  });
  const audit = createCanonicalStructuralAuditReport(
    before.target,
    read,
    before.inventory,
    contract,
    "target",
  );
  if (!audit)
    throw new OperationalError(
      "invalid-target",
      "Canonical structural coverage requires a complete Contract 9 selection and mounted inventory.",
    );

  await revalidate();
  await writeJson(join(artifacts, "canonical-structural-audit.json"), {
    ...audit,
    selectedHeadSha256: selectedHead.sha256,
    access: "read-only",
  });
  return {
    artifacts,
    retryable: false,
    correction: "",
    outcome: {
      canonicalStructuralOutcome: audit.structuralOutcome,
      maintenance: [],
      curated: [],
      rederived: [],
      superseded: [],
      withdrawn: [],
      parked: [],
      docWrites: [],
      failures: [],
      noted: [],
    },
  };
}

function observationTarget(target: {
  module: string;
  semester: string;
  moduleRoot: string;
}): { moduleCode: string; semester: string; identity: string } {
  return {
    moduleCode: target.module,
    semester: target.semester,
    identity: target.moduleRoot,
  };
}

async function importObservation(
  configured: ReturnType<typeof resolveConfiguredAuditTarget>,
  observedAt: string,
  failures: RoutineFailure[],
): Promise<MaintenanceImportObservation> {
  try {
    const report = await observeModuleImportStatus({
      config: configured,
      observedAt,
      maxAgeHours: IMPORT_FRESHNESS_HOURS,
    });
    const noncurrent = report.roots.filter(
      ({ status }) => status !== "current",
    );
    if (noncurrent.length > 0) {
      failures.push({
        code: "import-status-noncurrent",
        message: `Importer status is not current for ${noncurrent
          .map(({ destination, status }) => `${destination} (${status})`)
          .join(
            ", ",
          )}; withdrawal inference was disabled while the remaining maintenance continued.`,
      });
    }
    return { available: true, roots: report.roots };
  } catch (error) {
    const failure = routineFailure(error, "import-status-unavailable");
    failures.push(failure);
    return { available: false, roots: [], error: failure.message };
  }
}

async function postflightAudit(input: {
  configured: ReturnType<typeof resolveConfiguredAuditTarget>;
  contract: Awaited<ReturnType<typeof loadModuleContract>>;
  beforePlan: ReturnType<typeof planModuleConformance>;
  beforeControls: Record<string, string | undefined>;
  artifacts: string;
  outcome: ModulePassOutcome;
  clock?: () => Date;
}): Promise<{
  regressions: Array<{
    ruleId: string;
    path: string;
    enforcement: string;
  }>;
  residual: Array<{ ruleId: string; path: string; enforcement: string }>;
  changedPaths: string[];
  proposedDirectories: string[];
}> {
  try {
    const after = await inspectMountedModule(input.configured, {
      controls: "any",
    });
    if (
      after.controlRead.kind !== "legacy" &&
      after.controlRead.kind !== "selected"
    )
      throw new Error(
        "Module control authority is unavailable after the child.",
      );
    const curation = await observeMaintenanceCuration({
      module: after.target.module,
      semester: after.target.semester,
      moduleRoot: after.target.moduleRoot,
      inventory: after.inventory,
      controls: after.controls,
      imports: await importObservation(
        input.configured,
        (input.clock ?? (() => new Date()))().toISOString(),
        [],
      ),
    });
    await writeJson(join(input.artifacts, "curation-after.json"), curation);
    const pending = Object.entries(curation.counts)
      .filter(
        ([kind]) =>
          ![
            "sources",
            "reservedMetadata",
            "settled",
            "missing-recorded-source",
          ].includes(kind),
      )
      .reduce((sum, [, count]) => sum + count, 0);
    if (curation.counts["missing-recorded-source"] > 0)
      input.outcome.noted.push({
        item: "historical-source-path-observations",
        note: `Independent curation observation cannot match ${curation.counts["missing-recorded-source"]} standing historical source path(s) to current inventoried paths; see curation-after.json. These path absences do not establish upstream disappearance or withdrawal, and do not alone establish a delivery failure.`,
      });
    if (pending > 0)
      input.outcome.failures.push({
        code: "curation-pending",
        message: `Independent curation postflight retains ${pending} path/decision finding(s); see curation-after.json. No placement or byte-fidelity conclusion is implied.`,
      });
    if (curation.inputs === "unavailable")
      input.outcome.failures.push({
        code: "curation-observation-unavailable",
        message: `Independent curation postflight has unavailable inputs: ${curation.problems.join(" ")}`,
      });
    const afterPlan = planModuleConformance({
      contract: input.contract,
      target: observationTarget(after.target),
      controls: after.controls,
      ...(after.selectedControls === undefined
        ? {}
        : { selectedControls: after.selectedControls }),
      inventory: after.inventory,
      priorObservation: input.beforePlan.observation,
      observedAt: (input.clock ?? (() => new Date()))().toISOString(),
    });
    await writeJson(
      join(input.artifacts, MORNING_SESSION_AUDIT_AFTER_FILENAME),
      auditEvidence(afterPlan),
    );
    const regressions = afterPlan.comparison.new;
    if (regressions.length > 0) {
      input.outcome.failures.push({
        code: "post-audit-regression",
        message: `The postflight audit found ${regressions.length} new actionable finding(s): ${findingNames(regressions)}.`,
      });
    }
    const residual = afterPlan.findings.filter(
      ({ enforcement, status }) =>
        enforcement === "deterministic" &&
        status !== "pass" &&
        status !== "not-applicable",
    );
    if (residual.length > 0) {
      input.outcome.failures.push({
        code: "post-audit-residual",
        message: `The postflight audit retains ${residual.length} deterministic failure(s): ${findingNames(residual)}.`,
      });
    }
    return {
      regressions,
      residual,
      changedPaths: observedChangedPaths(
        input.beforeControls,
        after.controls,
        input.beforePlan.observation.inventory.entries,
        after.inventory.entries,
      ),
      proposedDirectories: afterPlan.proposedOperations
        .filter(({ kind }) => kind === "create-directory")
        .map(({ path }) => path),
    };
  } catch (error) {
    input.outcome.failures.push(routineFailure(error, "post-audit-unreadable"));
    return {
      regressions: [],
      residual: [],
      changedPaths: [],
      proposedDirectories: [],
    };
  }
}

function observedChangedPaths(
  beforeControls: Record<string, string | undefined>,
  afterControls: Record<string, string | undefined>,
  beforeEntries: Array<{
    path: string;
    kind: string;
    size?: number;
    modifiedAt?: string;
  }>,
  afterEntries: Array<{
    path: string;
    kind: string;
    size?: number;
    modifiedAt?: string;
  }>,
): string[] {
  const changed = new Set<string>();
  for (const name of new Set([
    ...Object.keys(beforeControls),
    ...Object.keys(afterControls),
  ])) {
    if (beforeControls[name] !== afterControls[name]) {
      const path = moduleControlPaths[name as keyof typeof moduleControlPaths];
      if (path !== undefined) changed.add(path);
    }
  }
  const before = new Map(beforeEntries.map((entry) => [entry.path, entry]));
  const after = new Map(afterEntries.map((entry) => [entry.path, entry]));
  for (const path of new Set([...before.keys(), ...after.keys()])) {
    const left = before.get(path);
    const right = after.get(path);
    if (
      left === undefined ||
      right === undefined ||
      left.kind !== right.kind ||
      (left.kind === "file" &&
        (left.size !== right.size || left.modifiedAt !== right.modifiedAt))
    )
      changed.add(path);
  }
  return [...changed].sort();
}

function isSafeDeterministicCorrection(
  finding: { path: string; enforcement: string },
  proposedDirectories: string[],
): boolean {
  if (finding.enforcement !== "deterministic") return false;
  const mutableControls = new Set<string>([
    moduleControlPaths.profile,
    moduleControlPaths.sourceMap,
    moduleControlPaths.textbookRegister,
    moduleControlPaths.curationRegister,
  ]);
  return (
    proposedDirectories.includes(finding.path) ||
    mutableControls.has(finding.path) ||
    finding.path === "RESOURCES.md" ||
    finding.path.endsWith("/RESOURCES.md")
  );
}

function mergeAttemptOutcomes(
  outcomes: ModulePassOutcome[],
): ModulePassOutcome {
  const final = outcomes.at(-1);
  if (final === undefined) throw new Error("No maintenance outcome exists.");
  const successful = outcomes.slice(0, -1);
  return {
    ...final,
    curated: mergeObjects([
      ...successful.flatMap(({ curated }) => curated),
      ...final.curated,
    ]),
    rederived: mergeObjects([
      ...successful.flatMap(({ rederived }) => rederived),
      ...final.rederived,
    ]),
    superseded: mergeObjects([
      ...successful.flatMap(({ superseded }) => superseded),
      ...final.superseded,
    ]),
    withdrawn: mergeObjects([
      ...successful.flatMap(({ withdrawn }) => withdrawn),
      ...final.withdrawn,
    ]),
    docWrites: mergeObjects([
      ...successful.flatMap(({ docWrites }) => docWrites),
      ...final.docWrites,
    ]),
    noted: mergeObjects([
      ...successful.flatMap(({ noted }) => noted),
      ...final.noted,
    ]),
  };
}

function mergeObjects<Entry>(entries: Entry[]): Entry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const key = JSON.stringify(entry);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function findingNames(
  findings: Array<{ ruleId: string; path: string }>,
): string {
  return findings
    .slice(0, 20)
    .map(({ ruleId, path }) => `${ruleId} at ${path}`)
    .join(", ");
}

async function preserveOriginalControls(
  controls: Record<string, string | undefined>,
  inventory: Array<{ path: string; kind: string }>,
  artifacts: string,
): Promise<void> {
  const regularFiles = new Set(
    inventory.filter(({ kind }) => kind === "file").map(({ path }) => path),
  );
  const root = join(artifacts, MORNING_SESSION_ORIGINAL_CONTROLS_DIRECTORY);
  await rm(root, { recursive: true, force: true });
  for (const [name, contents] of Object.entries(controls)) {
    if (contents === undefined) continue;
    const relativePath =
      moduleControlPaths[name as keyof typeof moduleControlPaths];
    if (relativePath === undefined || !regularFiles.has(relativePath)) continue;
    const destination = join(root, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, Buffer.from(contents, "utf8"));
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function spawnCodex(input: CodexSessionRunnerInput): Promise<number> {
  const { code, signal } = await runMaintenanceProcess({
    executable: input.codexPath,
    args: input.arguments,
    ...sessionSpawnOptions(input),
    log: input.logPath,
  });
  if (signal !== null) throw new Error(`The session was stopped by ${signal}.`);
  return code ?? 1;
}

export function sessionSpawnOptions(input: {
  codexPath: string;
  moduleRoot: string;
}): {
  cwd: string;
  stdio: ["ignore", "pipe", "pipe"];
  detached: true;
  env: NodeJS.ProcessEnv;
} {
  return {
    cwd: input.moduleRoot,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
    env: sessionEnvironment(input.codexPath),
  };
}

function sessionEnvironment(codexPath: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: [...codexSearchDirectories(codexPath), process.env.PATH]
      .filter((entry) => entry !== undefined && entry !== "")
      .join(delimiter),
  };
}
