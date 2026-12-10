import type { ResolvedResearchProject } from "../config/index.js";
import { researchProjectSharedControlPaths } from "../contract/research-project-structure.js";
import { readControlDocument } from "./control-document.js";
import type { ResearchProjectContract } from "./research-project-contract.js";
import { applicableResearchRuleIds } from "./research-project-contract.js";
import {
  type ResearchProjectControls,
  renderResearchProjectTemplate,
  researchProjectControlPaths,
  researchProjectPaths,
  researchProjectStructureForFormat,
} from "./research-project-control-paths.js";
import {
  type ResearchContractRuleId,
  researchEnforcementForRule,
} from "./research-rule-enforcement.js";
import type {
  ResearchAuditResult,
  ResearchFinding,
  ResearchProjectInventory,
  ResearchProjectProfile,
} from "./research-types.js";
import {
  validateResearchProjectClaims,
  validateResearchProjectDeliverableRegister,
  validateResearchProjectMap,
  validateResearchProjectMeetings,
  validateResearchProjectProfile,
  validateResearchProjectQuestions,
  validateResearchProjectSourcePlacement,
  validateResearchProjectSourceRegister,
  validateResearchProjectTaskProvenance,
  validateResearchProjectTaskRegister,
} from "./validate-research-project-controls.js";
import {
  readResearchProjectNtulearnCourseId,
  supportedResearchContractVersion,
  validateResearchProjectDefinition,
} from "./validate-research-project-definition.js";
import { isRecord } from "./value-shape.js";

export interface ProposedResearchConformanceOperation {
  kind: "create-directory" | "create-file";
  path: string;
  ruleId: "RP-UNIVERSAL-001" | "RP-PROFILE-STRUCTURE-001";
}

export interface ResearchProjectConformancePlan extends ResearchAuditResult {
  contractVersion: number | "unavailable";
  proposedOperations: ProposedResearchConformanceOperation[];
}

export function planResearchProjectConformance(input: {
  contract: ResearchProjectContract;
  target: ResolvedResearchProject;
  inventory: ResearchProjectInventory;
  controls: ResearchProjectControls;
}): ResearchProjectConformancePlan {
  assertUsableContract(input.contract);
  const profile: ResearchProjectProfile = input.target.profile ?? "generic";
  const format =
    input.controls.recordFormat ??
    (readContractVersion(input.controls.definition) === 4
      ? "json"
      : "legacy-yaml");
  const paths = researchProjectPaths(format);
  const universalStructure = researchProjectStructureForFormat(
    input.contract.universalStructure,
    format,
  );
  const definitionFindings = validateResearchProjectDefinition(
    input.controls.definition,
    input.target,
    format,
  );
  const courseId = definitionFindings.every(({ status }) => status === "pass")
    ? readResearchProjectNtulearnCourseId(input.controls.definition)
    : undefined;
  const expected = [
    ...universalStructure,
    ...input.contract.profiles[profile],
    ...(courseId === undefined ? [] : [["NTULearn", "directory"] as const]),
  ];
  const findings: ResearchFinding[] = [
    identityFinding(input),
    ...requiredPathFindings(
      input.inventory,
      universalStructure,
      "RP-UNIVERSAL-001",
      "Universal structure applies to every Research project.",
    ),
    ...requiredPathFindings(
      input.inventory,
      input.contract.profiles[profile],
      "RP-PROFILE-STRUCTURE-001",
      `The configured ${profile} profile derives this structure.`,
    ),
    rootPlacementFinding(input.inventory, expected),
    ...profileCategoryFindings(input.inventory, expected),
    mountArtifactFinding(input.inventory),
    ...definitionFindings,
    importMirrorFinding(input.inventory, courseId),
    ...validateResearchProjectProfile({
      source: input.controls.profile,
      definition: input.controls.definition,
      target: input.target,
    }),
    profileEvidenceFinding(input.controls.profile),
    agentsRouterFinding(input.controls.agents),
    claudeFinding(input.controls.claude),
    pinnedDocumentsFinding(input),
    contextFinding(input.controls.context, input.target.folder),
    closedHomeFinding(
      input.inventory,
      "00 Project Admin",
      universalStructure,
      "RP-ADMIN-001",
      "Project Admin contains exactly the seven universal controls.",
    ),
    closedHomeFinding(
      input.inventory,
      "docs",
      input.contract.universalStructure,
      "RP-DOCS-001",
      "docs contains the four pinned procedures and its ADR home.",
    ),
    validateResearchProjectSourceRegister(input.controls.sourceRegister),
    validateResearchProjectSourcePlacement({
      source: input.controls.sourceRegister,
      inventory: input.inventory,
      profile,
    }),
    validateResearchProjectTaskRegister(input.controls.taskRegister),
    validateResearchProjectTaskProvenance({
      taskRegister: input.controls.taskRegister,
      sourceRegister: input.controls.sourceRegister,
      claims: input.controls.claims,
      deliverableRegister: input.controls.deliverableRegister,
      inventory: input.inventory,
    }),
    validateResearchProjectMap({
      source: input.controls.researchMap,
      sourceRegister: input.controls.sourceRegister,
      questions: input.controls.questions,
      inventory: input.inventory,
    }),
    validateResearchProjectMeetings({
      inventory: input.inventory,
      schedule: input.controls.schedule,
      meetingNotes: input.controls.meetingNotes,
    }),
    validateResearchProjectClaims(input.controls.claims),
    validateResearchProjectQuestions(input.controls.questions),
    validateResearchProjectDeliverableRegister(
      input.controls.deliverableRegister,
      profile,
    ),
    fixedPathCaseFinding(input.inventory, expected),
    latexFinding(input.inventory),
    monitoringFinding(input.target),
  ];
  addScopedFindings(findings, input);
  const applicable = applicableResearchRuleIds(input.contract);
  const selected = findings.filter(({ ruleId }) => applicable.has(ruleId));
  for (const ruleId of applicable) {
    if (!selected.some((finding) => finding.ruleId === ruleId)) {
      selected.push(outsideStructuralAudit(ruleId));
    }
  }
  for (const entry of selected) {
    const name = Object.entries(researchProjectControlPaths).find(
      ([, path]) => path === entry.path,
    )?.[0] as keyof typeof researchProjectControlPaths | undefined;
    if (name !== undefined) entry.path = paths[name];
  }
  selected.sort((left, right) =>
    left.ruleId === right.ruleId
      ? left.path.localeCompare(right.path)
      : left.ruleId.localeCompare(right.ruleId),
  );
  return {
    outcome: outcomeFor(selected),
    findings: selected,
    contractVersion: readContractVersion(input.controls.definition),
    proposedOperations: proposedOperations(
      input.inventory,
      input.contract,
      profile,
      format,
    ),
  };
}

function identityFinding(input: {
  target: ResolvedResearchProject;
  inventory: ResearchProjectInventory;
}): ResearchFinding {
  const matches = input.inventory.projectKey === input.target.key;
  return finding(
    "RP-ROOT-001",
    matches ? "pass" : "fail",
    ".",
    matches
      ? `Inventory and configured target use exact key ${input.target.key} and folder ${input.target.folder}.`
      : `Inventory key is ${input.inventory.projectKey}; configured key is ${input.target.key}.`,
    "Inventory must belong to the exact configured Research project.",
  );
}

function requiredPathFindings(
  inventory: ResearchProjectInventory,
  required: ReadonlyArray<readonly [string, "directory" | "file"]>,
  ruleId: "RP-UNIVERSAL-001" | "RP-PROFILE-STRUCTURE-001",
  applicability: string,
): ResearchFinding[] {
  if (required.length === 0) {
    return [
      finding(
        ruleId,
        "pass",
        ".",
        "This profile derives no additional path.",
        applicability,
      ),
    ];
  }
  const entries = new Map(
    inventory.entries.map((entry) => [entry.path, entry]),
  );
  return required.map(([path, kind]) => {
    const entry = entries.get(path);
    const matches = entry?.kind === kind;
    return finding(
      ruleId,
      matches ? "pass" : "fail",
      path,
      entry === undefined
        ? `Inventory has no entry at ${path}.`
        : matches
          ? `Inventory contains the required ${kind} at ${path}.`
          : `Inventory identifies ${path} as ${entry.kind}; required kind is ${kind}.`,
      applicability,
    );
  });
}

function importMirrorFinding(
  inventory: ResearchProjectInventory,
  courseId: string | undefined,
): ResearchFinding {
  const mirror = inventory.entries.find(({ path }) => path === "NTULearn");
  const allowed =
    mirror === undefined ||
    (courseId !== undefined && mirror.kind === "directory");
  return finding(
    "RP-IMPORTS-001",
    allowed ? "pass" : "fail",
    "NTULearn",
    mirror === undefined
      ? courseId === undefined
        ? "Project has no declared NTULearn mirror."
        : `Course ${courseId} is declared; its importer may create NTULearn on first sync.`
      : allowed
        ? `NTULearn is the ordinary importer-owned directory for declared course ${courseId}.`
        : "NTULearn requires an ordinary directory and a valid v4 binding for the exact configured project.",
    "An optional mirror is admitted only by the project Definition. Importer configuration and live completeness require separate readback.",
  );
}

function rootPlacementFinding(
  inventory: ResearchProjectInventory,
  expected: ReadonlyArray<readonly [string, "directory" | "file"]>,
): ResearchFinding {
  const rootPaths = new Set(
    expected.filter(([path]) => !path.includes("/")).map(([path]) => path),
  );
  const unclassified = inventory.entries
    .filter(({ path }) => !path.includes("/") && !rootPaths.has(path))
    .sort((left, right) => left.path.localeCompare(right.path));
  const transient = unclassified.filter(
    ({ path, kind }) => kind === "directory" && ["build", "tmp"].includes(path),
  );
  const unexpected = unclassified.filter(
    ({ path, kind }) =>
      !(kind === "directory" && ["build", "tmp"].includes(path)),
  );
  if (unexpected.length === 0) {
    return finding(
      "RP-ROOT-002",
      transient.length === 0 ? "pass" : "warning",
      ".",
      transient.length === 0
        ? "Inventory contains no unclassified Research-project root entry."
        : `Inventory contains advisory generated-output roots: ${transient.map(({ path }) => path).join(", ")}. They are not seeded academic structure or evidence.`,
      "Root placement applies to every Research project.",
    );
  }
  const unknownDirectory = unexpected.find(({ kind }) => kind === "directory");
  return finding(
    "RP-ROOT-002",
    unknownDirectory === undefined ? "fail" : "requires-decision",
    unknownDirectory?.path ?? unexpected[0]?.path ?? ".",
    `Inventory contains unclassified root entries: ${unexpected.map(({ path, kind }) => `${kind} ${path}`).join(", ")}.`,
    "Loose content is an error; an unknown root directory requires classification.",
  );
}

function profileCategoryFindings(
  inventory: ResearchProjectInventory,
  expected: ReadonlyArray<readonly [string, "directory" | "file"]>,
): ResearchFinding[] {
  const expectedPaths = new Set(
    expected.filter(([, kind]) => kind === "directory").map(([path]) => path),
  );
  return ["30 Deliverables", "90 Resources"].flatMap((home) =>
    inventory.entries
      .filter(
        ({ path, kind }) =>
          kind === "directory" &&
          path.startsWith(`${home}/`) &&
          !path.slice(home.length + 1).includes("/") &&
          !expectedPaths.has(path),
      )
      .map(({ path }) =>
        finding(
          "RP-ROOT-002",
          "fail",
          path,
          `Inventory contains a first-level category not derived by the selected profile: ${path}.`,
          "Additional first-level Deliverable and Resource directories require a profile-derived path; permitted interiors remain open to nesting.",
        ),
      ),
  );
}

function mountArtifactFinding(
  inventory: ResearchProjectInventory,
): ResearchFinding {
  const visible = inventory.entries.filter(({ path, kind, size }) => {
    if (path.includes("/") || kind !== "file") return false;
    return path.startsWith(".") || (path === "Icon\r" && size === 0);
  });
  return finding(
    "RP-ROOT-003",
    visible.length === 0 ? "pass" : "fail",
    visible[0]?.path ?? ".",
    visible.length === 0
      ? "No mount artifact appears as project content; adapter exclusions remain preserved."
      : `Mount artifacts were not excluded from inventory: ${visible.map(({ path }) => path).join(", ")}.`,
    "Mounted inventory omits only dot-named files and a zero-byte Finder icon.",
  );
}

function profileEvidenceFinding(source: string | undefined): ResearchFinding {
  const hasEvidenceLanguage =
    source !== undefined &&
    /Evidence/u.test(source) &&
    /Known Gaps/u.test(source);
  return finding(
    "RP-PROFILE-002",
    hasEvidenceLanguage ? "manual-review" : "requires-decision",
    researchProjectControlPaths.profile,
    hasEvidenceLanguage
      ? "Profile exposes evidence and Known Gaps; factual accuracy remains a human review."
      : "Profile does not expose both evidence and Known Gaps for human review.",
    "Structural audit exposes, but does not settle, Profile fact authority.",
  );
}

function agentsRouterFinding(source: string | undefined): ResearchFinding {
  const expected = [
    "# What this folder is",
    "## Start here",
    "## Routes",
    "## Stable identities",
    "## Safety",
    "## Updating these instructions",
  ];
  const headings = source?.match(/^#{1,2} .+$/gmu) ?? [];
  const routes = [
    "Meeting cycle",
    "Sources",
    "Learning",
    "Exercises",
    "Research",
    "Deliverables",
    "Tasks",
    "Maintenance",
  ];
  const matches =
    JSON.stringify(headings) === JSON.stringify(expected) &&
    routes.every((route) => source?.includes(`**${route}**`));
  return finding(
    "RP-AGENTS-001",
    matches ? "pass" : "fail",
    researchProjectControlPaths.agents,
    matches
      ? "AGENTS has the six router sections and all eight routes."
      : "AGENTS does not match the required router surface.",
    "The local router is required in every Research project.",
  );
}

function claudeFinding(source: string | undefined): ResearchFinding {
  const expected =
    "# Claude Code\n\nRead `AGENTS.md` completely before working in this research-project folder.\n";
  return finding(
    "RP-AGENTS-002",
    source === expected ? "pass" : "fail",
    researchProjectControlPaths.claude,
    source === expected
      ? "CLAUDE.md contains only the canonical AGENTS pointer."
      : "CLAUDE.md differs from the canonical AGENTS pointer.",
    "CLAUDE.md is a pointer, never an independent instruction copy.",
  );
}

function pinnedDocumentsFinding(input: {
  contract: ResearchProjectContract;
  target: ResolvedResearchProject;
  controls: ResearchProjectControls;
}): ResearchFinding {
  const different = researchProjectSharedControlPaths.filter((path) => {
    const sources =
      input.controls.recordFormat === "json" ||
      readContractVersion(input.controls.definition) === 4
        ? input.contract.seedFiles
        : (input.contract.legacySeedFiles ?? input.contract.seedFiles);
    const template = sources[path];
    const expected =
      template === undefined
        ? undefined
        : renderResearchProjectTemplate(
            template,
            input.target.folder,
            input.controls.recordFormat ??
              (readContractVersion(input.controls.definition) === 4
                ? "json"
                : "legacy-yaml"),
          );
    return (
      expected === undefined ||
      input.controls.sharedControls?.[path] !== expected
    );
  });
  return finding(
    "RP-AGENTS-004",
    different.length === 0 ? "pass" : "fail",
    different.length === 0
      ? researchProjectControlPaths.agents
      : (different[0] ?? researchProjectControlPaths.agents),
    different.length === 0
      ? "Every shared control is byte-identical to its interpolated seed source."
      : `Shared controls differ from seed sources: ${different.join(", ")}.`,
    "Pinned Research-project documents carry the contract's own text.",
  );
}

function contextFinding(
  source: string | undefined,
  folder: string,
): ResearchFinding {
  const expected = `# ${folder} — context`;
  const matches =
    source?.startsWith(`${expected}\n`) === true &&
    /^## \S/mu.test(source) &&
    source.includes("70 Research/GLOSSARY.md");
  return finding(
    "RP-CONTEXT-001",
    matches ? "pass" : "fail",
    researchProjectControlPaths.context,
    matches
      ? "CONTEXT has the exact project heading and points subject language to the Research glossary."
      : `CONTEXT must start ${expected}, contain a project-language section and point subject definitions to 70 Research/GLOSSARY.md.`,
    "Every Research project has a project-organisational glossary.",
  );
}

function closedHomeFinding(
  inventory: ResearchProjectInventory,
  home: string,
  structure: ReadonlyArray<readonly [string, "directory" | "file"]>,
  ruleId: "RP-ADMIN-001" | "RP-DOCS-001",
  explanation: string,
): ResearchFinding {
  const prefix = `${home}/`;
  const expected = new Set(
    structure
      .map(([path]) => path)
      .filter(
        (path) =>
          path.startsWith(prefix) && !path.slice(prefix.length).includes("/"),
      ),
  );
  const actual = inventory.entries
    .map(({ path }) => path)
    .filter(
      (path) =>
        path.startsWith(prefix) && !path.slice(prefix.length).includes("/"),
    );
  const unexpected = actual.filter((path) => !expected.has(path));
  return finding(
    ruleId,
    unexpected.length === 0 ? "pass" : "fail",
    unexpected[0] ?? home,
    unexpected.length === 0
      ? `${home} has no unclassified direct child.`
      : `${home} has unclassified direct children: ${unexpected.join(", ")}.`,
    explanation,
  );
}

function fixedPathCaseFinding(
  inventory: ResearchProjectInventory,
  expected: ReadonlyArray<readonly [string, "directory" | "file"]>,
): ResearchFinding {
  const paths = inventory.entries.map(({ path }) => path);
  const variants = expected.flatMap(([path]) =>
    paths.some(
      (candidate) =>
        candidate !== path && candidate.toLowerCase() === path.toLowerCase(),
    )
      ? [path]
      : [],
  );
  return finding(
    "RP-NAMING-001",
    variants.length === 0 ? "pass" : "fail",
    variants[0] ?? ".",
    variants.length === 0
      ? "No fixed path has a case variant."
      : `Fixed paths have case variants: ${variants.join(", ")}.`,
    "Fixed Research-project paths use exact spelling and case.",
  );
}

function latexFinding(inventory: ResearchProjectInventory): ResearchFinding {
  const rootBuild = inventory.entries.find(({ path }) => path === "build");
  return finding(
    "RP-LATEX-001",
    rootBuild === undefined ? "pass" : "warning",
    rootBuild?.path ?? ".scratch",
    rootBuild === undefined
      ? "No project-root build directory is present; .scratch remains the disposable root."
      : "A project-root build directory is advisory generated output; it is not seeded, registered or promoted.",
    "Canonical LaTeX and its reviewed PDF stay in their meeting or Research workspace; generated output carries no academic authority.",
  );
}

function monitoringFinding(target: ResolvedResearchProject): ResearchFinding {
  return finding(
    "RP-AUDIT-003",
    target.status === "active" ? "pass" : "not-applicable",
    ".",
    target.status === "active"
      ? `Configured Research project ${target.key} is active and eligible for monitoring.`
      : `Configured Research project ${target.key} is inactive and therefore read-only.`,
    "Monitoring selection follows configured Research-project status.",
  );
}

function addScopedFindings(
  findings: ResearchFinding[],
  input: {
    contract: ResearchProjectContract;
    target: ResolvedResearchProject;
    controls: ResearchProjectControls;
  },
): void {
  findings.push(
    finding(
      "RP-AGENTS-003",
      "not-applicable",
      "AGENTS.md",
      "Structural audit observes pinned instructions; instruction-edit approval is a separate operation.",
      "This rule applies when a document agents read is changed.",
    ),
    finding(
      "RP-INTEGRITY-001",
      input.controls.contributionAndAiUse?.includes(
        "The Owner authors the mathematics",
      ) === true
        ? "manual-review"
        : "requires-decision",
      researchProjectControlPaths.contributionAndAiUse,
      "The standing authorship boundary is present; adopted-assistance rows require human review.",
      "Structural audit checks the control surface, not human understanding.",
    ),
    finding(
      "RP-SOURCES-003",
      "manual-review",
      "70 Research",
      "Claim-to-source locators and authority conflicts require content review.",
      "Structural audit does not judge mathematical source support.",
    ),
    finding(
      "RP-RESEARCH-002",
      "manual-review",
      "70 Research",
      "Durable research-pass quality requires human review.",
      "Structural audit does not judge mathematical completion.",
    ),
    finding(
      "RP-RESEARCH-003",
      "manual-review",
      ".scratch",
      "Agent-authored candidate mathematics and Owner adoption require human review.",
      "Structural audit does not infer authorship from file placement.",
    ),
    finding(
      "RP-RESEARCH-004",
      "manual-review",
      "20 Supervisor Meetings",
      "Meeting-note evidence and Owner confirmation require human review.",
      "Structural audit does not judge meeting prose.",
    ),
    finding(
      "RP-DELIVERABLES-002",
      "manual-review",
      "30 Deliverables",
      "Deliverable authorship, feedback attribution and submission evidence require human review.",
      "Structural audit does not judge assessed prose.",
    ),
    finding(
      "RP-DELIVERABLES-003",
      "pass",
      researchProjectControlPaths.deliverableRegister,
      "Definition holds no task progress or exact deadline; dedicated registers remain separate.",
      "Deliverable state, Tasks and Calendar have separate authorities.",
    ),
    finding(
      "RP-NAMING-002",
      "manual-review",
      ".",
      "Draft and programme-mandated content names require content review.",
      "Structural audit checks fixed names, not every open-interior content name.",
    ),
    finding(
      "RP-NAMING-003",
      "pass",
      ".scratch",
      "The fixed-path audit does not govern exempt scratch, build or template interiors.",
      "Naming exemptions remain outside fixed-path enforcement.",
    ),
    finding(
      "RP-CALENDAR-001",
      "not-applicable",
      researchProjectControlPaths.definition,
      "The closed Definition carries no date or Calendar field; live milestone authority is external.",
      "Calendar confirmation is verified at proposal and promotion boundaries.",
    ),
    finding(
      "RP-AUDIT-001",
      "pass",
      ".",
      "Planner emits typed rule findings with evidence and applicability.",
      "Every structural audit uses the contract finding vocabulary.",
    ),
    finding(
      "RP-AUDIT-002",
      "pass",
      ".",
      "Planner checks identity, structure, closed homes, controls and pinned files without judging mathematics.",
      "Structural audit is bounded to contract-observable evidence.",
    ),
    finding(
      "RP-SEED-001",
      "not-applicable",
      ".",
      "Research and Owner confirmation precede the seed planner; structural audit cannot prove them.",
      "This rule applies while preparing a seed request.",
    ),
    finding(
      "RP-SEED-002",
      "not-applicable",
      ".",
      "Additive execution, conflict handling and journalling are enforced by the mounted executor.",
      "This rule applies while previewing or applying a seed plan.",
    ),
    finding(
      "RP-TRANSITION-001",
      readContractVersion(input.controls.definition) === input.contract.version
        ? "not-applicable"
        : readContractVersion(input.controls.definition) === 3
          ? "warning"
          : "requires-decision",
      researchProjectControlPaths.definition,
      readContractVersion(input.controls.definition) === input.contract.version
        ? `Definition targets current contract version ${input.contract.version}; no transition is being planned.`
        : readContractVersion(input.controls.definition) === 3
          ? "Retained v3 remains readable with unbound semantics; migrate explicitly to v4 before declaring an importer."
          : `Definition must be migrated explicitly to contract version ${input.contract.version}; preview the projected state and write the Definition last.`,
      "This rule applies to a pre-contract or earlier-version project.",
    ),
  );
}

function proposedOperations(
  inventory: ResearchProjectInventory,
  contract: ResearchProjectContract,
  profile: ResearchProjectProfile,
  format: "json" | "legacy-yaml",
): ProposedResearchConformanceOperation[] {
  const present = new Set(inventory.entries.map(({ path }) => path));
  return [
    ...researchProjectStructureForFormat(
      contract.universalStructure,
      format,
    ).map(([path, kind]) => [path, kind, "RP-UNIVERSAL-001"] as const),
    ...contract.profiles[profile].map(
      ([path, kind]) => [path, kind, "RP-PROFILE-STRUCTURE-001"] as const,
    ),
  ]
    .filter(([path]) => !present.has(path))
    .map(
      ([path, kind, ruleId]): ProposedResearchConformanceOperation => ({
        kind: kind === "directory" ? "create-directory" : "create-file",
        path,
        ruleId,
      }),
    )
    .sort((left, right) => left.path.localeCompare(right.path));
}

function assertUsableContract(contract: ResearchProjectContract): void {
  const rules = applicableResearchRuleIds(contract);
  if (
    contract.version !== supportedResearchContractVersion ||
    contract.ruleIds.length === 0 ||
    rules.size !== contract.ruleIds.length ||
    contract.universalStructure.length === 0 ||
    contract.profiles.generic === undefined ||
    contract.profiles.ureca === undefined
  ) {
    throw new TypeError(
      "Research conformance planning requires a complete contract.",
    );
  }
}

function outsideStructuralAudit(
  ruleId: ResearchContractRuleId,
): ResearchFinding {
  return finding(
    ruleId,
    "not-applicable",
    ".",
    "This rule has no structural-audit assertion for the selected evidence.",
    "The rule applies at its own operation or human-review boundary.",
  );
}

function finding(
  ruleId: ResearchContractRuleId,
  status: ResearchFinding["status"],
  path: string,
  evidence: string,
  explanation: string,
): ResearchFinding {
  return {
    ruleId,
    enforcement: researchEnforcementForRule(ruleId),
    status,
    severity:
      status === "fail"
        ? "error"
        : status === "requires-decision"
          ? "decision"
          : status === "warning" || status === "manual-review"
            ? "warning"
            : "information",
    path,
    evidence,
    explanation,
    applicability: explanation,
  };
}

function outcomeFor(
  findings: readonly ResearchFinding[],
): ResearchAuditResult["outcome"] {
  if (findings.some(({ status }) => status === "requires-decision")) {
    return "requires-decision";
  }
  return findings.some(({ status }) => status === "fail")
    ? "deviation"
    : "conformant";
}

function readYamlRecord(
  source: string | undefined,
): Record<string, unknown> | undefined {
  if (source === undefined) return undefined;
  const parsed = readControlDocument(source);
  return "problems" in parsed || !isRecord(parsed.value)
    ? undefined
    : parsed.value;
}

function readContractVersion(
  source: string | undefined,
): number | "unavailable" {
  const value = readYamlRecord(source);
  return typeof value?.contract_version === "number" &&
    Number.isInteger(value.contract_version) &&
    value.contract_version > 0
    ? value.contract_version
    : "unavailable";
}
