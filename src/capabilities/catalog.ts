import {
  retiredTaskOperationMessage,
  retiredTaskOperations,
} from "../commands/tasks-operate-command.js";
import { checkProfiles } from "./checks.js";

const buildPrerequisite = "built runtime from npm ci && npm run build";
export interface Capability {
  id: string;
  surface: "cli" | "cheatsheet" | "mcp" | "script" | "quality";
  invocation: string;
  prerequisites: string[];
  reads: string[];
  writes: string[];
  riskFlags: string[];
  preview: string | null;
  implementation: string;
  tests: string[];
  status: "supported";
  health: "not-observed";
  result: string;
  usage?: string[];
  options?: Record<string, string>;
}

function cli(
  id: string,
  writes: string[],
  prerequisites: string[] = [],
  preview: string | null = null,
  tests: string[] = [],
): Capability {
  const stem = id.replaceAll(" ", "-");
  const operation =
    id.startsWith("tasks ") &&
    ["create", "change", "complete", "cancel"].includes(id.split(" ")[1] ?? "")
      ? "tasks-operate"
      : stem;
  return {
    id,
    surface: "cli",
    invocation: `node dist/src/cli.js ${id} --config <private-config> --json`,
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "valid private target configuration",
      ...prerequisites,
    ],
    reads: [
      "configured target controls/state",
      ...(prerequisites.some((p) => p.includes("Google"))
        ? ["configured Google service"]
        : []),
    ],
    writes,
    riskFlags: [
      ...new Set([
        ...(writes.length ? ["writes-state"] : []),
        ...(writes.some((w) => w.includes("removed"))
          ? ["retention-purge"]
          : []),
        ...(writes.some((w) => w.includes("Google") || w.includes("GitHub"))
          ? ["external-write", "requires-target-authorization"]
          : []),
        ...(writes.some((w) => w.includes("content"))
          ? ["academic-content", "requires-target-authorization"]
          : []),
      ]),
    ],
    preview,
    implementation: `src/commands/${operation}-command.ts`,
    tests: tests.length ? tests : [`test/cli/${operation}-cli.test.ts`],
    status: "supported",
    health: "not-observed",
    result:
      "JSON with --json; legacy action-specific outcome and exit codes; operational errors exit 2. See implementation and mapped tests.",
  };
}

export const cliCapabilities: Capability[] = [
  {
    id: "schema",
    surface: "cli",
    invocation: "bin/academic-os schema",
    usage: ["bin/academic-os schema"],
    prerequisites: [
      "Node >=24 and Python >=3.11",
      "Academic OS source checkout",
    ],
    reads: ["repository schema, feature map and formal case inventory"],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "scripts/repository-profile.py",
    tests: ["test/capabilities/capabilities.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Returns the resolved repository profile and required check names as JSON.",
  },
  {
    id: "repo-verify",
    surface: "cli",
    invocation:
      "bin/academic-os repo-verify --base <full-base-sha> --output <fresh-private-directory>",
    usage: [
      "bin/academic-os repo-verify --base <full-base-sha> --output <fresh-private-directory>",
    ],
    prerequisites: [
      "clean committed checkout containing the supplied base",
      "verified external storage, Python >=3.11, Node >=24 and Java 21",
    ],
    options: {
      "--host-runtime":
        "Execute the selected native cases on an ordinary host.",
      "--land":
        "Verify exact local and selected host reports before the protected squash.",
      "--template-tree":
        "Use the independently reviewed starter tree for adoption or an approved baseline update.",
      "--pull-request":
        "Select the reviewed GitHub PR for the squash preflight.",
      "--reviewed-head": "Bind the squash to the independently reviewed head.",
      "--local-report":
        "Read the passing portable report and its retained check logs.",
      "--host-report":
        "Read the passing native report when the portable report requires it.",
    },
    reads: [
      "exact candidate tree, protected base and repository proof policy",
      "current GitHub rules and revision-bound evidence for --land",
    ],
    writes: [
      "private check logs and report.json",
      "protected GitHub squash commit with --land --apply",
    ],
    riskFlags: [
      "writes-private-evidence",
      "external-write",
      "requires-target-authorization",
    ],
    preview: "Verification and --land without --apply are read-only on GitHub.",
    implementation: "scripts/repository-profile.py",
    tests: ["test/capabilities/capabilities.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Writes the candidate proof report and exits nonzero on failed or incomplete checks.",
  },
  {
    id: "repo-models",
    surface: "cli",
    invocation:
      "bin/academic-os repo-models --output <fresh-private-directory> [--subsystem <id>]",
    usage: [
      "bin/academic-os repo-models --output <fresh-private-directory> [--subsystem <id>]",
    ],
    prerequisites: [
      "clean committed checkout",
      "verified external storage, Node >=24, Python >=3.11 and Java 21",
    ],
    reads: ["registered model configurations and pinned TLC"],
    writes: ["private model logs and results.json"],
    riskFlags: ["writes-private-evidence"],
    preview: null,
    implementation: "scripts/check-repository-models.mjs",
    tests: ["test/capabilities/capabilities.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Runs normal and expected-failure configurations and records observed exits and log digests.",
  },
  {
    id: "learn read-source-map",
    surface: "script",
    invocation:
      '/usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>"',
    prerequisites: [
      "macOS with built-in JavaScript for Automation and Foundation",
      "copied learn skill and a physical readable Module root",
    ],
    reads: ["Module Definition and ordered Source Map JSON"],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/learn/source-map.mjs",
    tests: [
      "test/skills/learn-source-map.test.ts",
      "test/skills/learn-boundary.test.ts",
    ],
    status: "supported",
    health: "not-observed",
    result: "Returns the authoritative Source Map, ordered units and digest.",
  },
  {
    ...cli("config validate", [], [], null, [
      "test/config/configuration-boundary.test.ts",
      "test/config/configuration-cli.test.ts",
    ]),
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "readable configuration file",
    ],
    reads: ["configuration bytes"],
    result:
      "Validated local, cohort or service shape and format version only; no path, credential or provider payload; validation failure exits 2.",
  },
  {
    ...cli("module inspect", [], [], null, [
      "test/cli/module-inspect-cli.test.ts",
      "test/config/configuration-boundary.test.ts",
      "test/config/configuration-cli.test.ts",
    ]),
    invocation:
      "node dist/src/cli.js module inspect --root <module-root> --json",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "physical module root or explicit configured target",
    ],
    reads: ["four Module JSON records"],
    result:
      "Reports validated records and their SHA-256 digests. Refusals exit 2.",
    options: {
      "--root": "Portable physical module root; exclusive with --config",
      "--config":
        "Private config; academic config also requires --semester and --module",
    },
  },
  {
    ...cli(
      "audit",
      ["private audit observation history for full audit paths"],
      ["Drive API inventory additionally requires read credentials"],
      null,
      [
        "test/cli/audit-cli.test.ts",
        "test/cli/cohort-audit-cli.test.ts",
        "test/cli/research-project-cli.test.ts",
        "test/mounted/research-project-authority.test.ts",
        "test/skills/research-project-boundary.test.ts",
        "test/cli/module-inspect-cli.test.ts",
      ],
    ),
    result:
      "Reports contract findings and comparison with a compatible prior audit for the selected Module, cohort or Research project.",
  },
  cli(
    "seed",
    [
      "private seed journal/staging",
      "private journal ownership storage with --apply",
      "mounted content with --apply",
    ],
    [
      "approved profile and definition; seed writes four JSON records",
      "containment and exclusive publication",
      "local same-host private state with reliable SQLite filesystem locking",
    ],
    "omit --apply",
    [
      "test/cli/seed-cli.test.ts",
      "test/cli/research-project-cli.test.ts",
      "test/cli/journal-ownership-cli.test.ts",
      "test/mounted/journal-mutation-owner.test.ts",
    ],
  ),
  {
    ...cli(
      "pinned refresh",
      ["private backups/journal", "mounted pinned content with --apply"],
      [
        "complete selected cohort coverage before Module apply",
        "active Research project before Research shared-control apply",
      ],
      "omit --apply",
      ["test/cli/pinned-refresh-cli.test.ts"],
    ),
    usage: [
      "academic-os pinned refresh --config <private-config> [--semester <id>] [--document <pinned-path>] [--apply] --json",
      "academic-os pinned refresh --config <private-config> --research-project <key> [--apply] --json",
    ],
    options: {
      "--semester":
        "Select a configured Module cohort. Defaults to the active cohort.",
      "--document": "Select one exact pinned Module path, such as AGENTS.md.",
      "--apply":
        "Retain original bytes and apply the selected pinned replacements.",
    },
  },
  cli(
    "calendar setup",
    ["private calendar state", "Google Calendar with --apply"],
    ["Google Calendar write credentials"],
    "omit --apply",
  ),
  cli(
    "calendar refresh",
    ["private calendar mirror and retained recovery snapshots"],
    ["Google Calendar read credentials"],
    null,
    [
      "test/cli/calendar-refresh-cli.test.ts",
      "test/cli/calendar-refresh-binding-cli.test.ts",
    ],
  ),
  cli(
    "calendar propose",
    ["private proposal state"],
    [
      "proposal input; current calendar evidence; Google Calendar read credentials",
    ],
    null,
    [
      "test/cli/calendar-propose-cli.test.ts",
      "test/cli/calendar-occupancy-cli.test.ts",
      "test/cli/calendar-refresh-binding-cli.test.ts",
    ],
  ),
  cli(
    "calendar promote",
    [
      "Google Calendar events",
      "private proposal state/mirror and journal ownership storage",
    ],
    [
      "proposal ID; fresh conflict checks; Google Calendar read and write credentials",
      "local same-host private state with reliable SQLite filesystem locking for receipt append",
    ],
    null,
    [
      "test/cli/calendar-promote-cli.test.ts",
      "test/cli/calendar-occupancy-cli.test.ts",
      "test/calendar/promotion-journal-ownership.test.ts",
    ],
  ),
  cli(
    "tasks provision",
    ["private task state", "Google Tasks list with --apply"],
    ["exact Module or Research-project target; Google Tasks write credentials"],
    "omit --apply",
    [
      "test/cli/tasks-provision-cli.test.ts",
      "test/cli/research-tasks-cli.test.ts",
    ],
  ),
  cli(
    "tasks refresh",
    [
      "mounted task register content",
      "private per-target refresh receipts",
      "private versioned Task recovery history",
    ],
    ["Google Tasks read credentials"],
    null,
    [
      "test/cli/tasks-refresh-cli.test.ts",
      "test/cli/research-tasks-cli.test.ts",
    ],
  ),
  ...retiredTaskOperations.map(
    (action): Capability => ({
      ...cli(
        `tasks ${action}`,
        [],
        [
          "retired direct-write alias; use tasks apply-plan and a fresh tasks refresh token",
        ],
        null,
        [
          "test/cli/tasks-operate-cli.test.ts",
          "test/cli/research-tasks-cli.test.ts",
        ],
      ),
      invocation: `node dist/src/cli.js tasks ${action} --json`,
      usage: [`Usage: academic-os tasks ${action} [--json]`],
      result: retiredTaskOperationMessage,
    }),
  ),
  {
    ...cli(
      "tasks apply-plan",
      [
        "Google Tasks",
        "mounted task register content",
        "private operation/lifecycle journals, recovery history and refresh receipts",
      ],
      [
        "immutable TaskExecutionPlan v1; fresh snapshot; canonical private state; Google Tasks read/write credentials",
      ],
      null,
      [
        "test/cli/tasks-apply-plan-cli.test.ts",
        "test/cli/tasks-recovery-cli.test.ts",
        "test/cli/research-tasks-cli.test.ts",
      ],
    ),
    invocation:
      "node dist/src/cli.js tasks apply-plan --config <private-config> --plan <private-plan.json> --json",
  },
  cli(
    "tasks publish-completion-catalog",
    ["private completion catalog and original source acquisition evidence"],
    [
      "configured private source file; pinned producer; exact environment/account/source identity; no provider calls",
    ],
    null,
    ["test/operations/configured-module-completion.test.ts"],
  ),
  cli(
    "tasks record-lifecycle",
    ["private owner lifecycle evidence"],
    ["exact terminal owner decision JSON; no provider mutation"],
    null,
    ["test/cli/tasks-apply-plan-cli.test.ts"],
  ),
  cli(
    "tasks recovery",
    [],
    ["configured private recovery history; no provider calls"],
    null,
    [
      "test/cli/tasks-recovery-cli.test.ts",
      "test/operations/configured-direct-task-recovery.test.ts",
    ],
  ),
  cli(
    "tasks restore",
    [
      "Google Tasks with --apply",
      "task register",
      "private recovery and lifecycle receipts",
    ],
    [
      "exact task-restore/1 plan; owner approval reference; fresh snapshot; native timing limitation acknowledged",
    ],
    "omit --apply",
    ["test/cli/tasks-recovery-cli.test.ts"],
  ),
  cli(
    "tasks status",
    [],
    ["private refresh receipts; no provider access"],
    null,
    ["test/cli/tasks-apply-plan-cli.test.ts"],
  ),
  cli(
    "textbooks catch-up",
    [
      "mounted shelf index content, permanent captured originals and exact owned probe metadata with --apply",
      "private canonical per-Shelf journal and same-host mutation ownership",
    ],
    [
      "configured canonical private state root outside Drive; reliable local SQLite locking",
      "actual append requires cc and native exclusive rename, exchange and directory sync on Darwin/Linux; preview and no-op need no compiler",
      "same-host coordination requires the same canonical state root; no distributed or cross-state-root locking",
    ],
    "omit --apply",
    [
      "test/cli/textbooks-catch-up-cli.test.ts",
      "test/cli/textbooks-preservation-cli.test.ts",
      "test/textbooks/open-file-shelf.test.ts",
      "test/textbooks/shelf-preservation-process.test.ts",
    ],
  ),
  {
    ...cli(
      "textbooks reconcile",
      [],
      [
        "exact --run ID in the canonical private Shelf journal",
        "observe-only exact-pair readback; no automatic rollback, exchange retry, late-edit merge or capture cleanup",
        "configured-mount, power-loss and Drive-sync recovery require separate evidence",
      ],
      null,
      [
        "test/textbooks/shelf-preservation-process.test.ts",
        "test/cli/textbooks-preservation-cli.test.ts",
      ],
    ),
    invocation:
      "node dist/src/cli.js textbooks reconcile --config <private-config> --run <run-id> --json",
  },
  {
    ...cli(
      "routine morning",
      ["private SQLite index and latest morning report"],
      ["configured cohort, readable local controls and private state"],
      null,
      ["test/routine/run-morning-routine.test.ts"],
    ),
    options: {
      "--rebuild": "Discard derived observations and recheck current records.",
    },
    result:
      "Changed controls, open work due today or overdue, pending decisions and coverage failures. Leaves provider state unchanged.",
  },
  {
    ...cli(
      "routine repository-repair",
      [
        "private retained check/repair evidence",
        "isolated repository checkout",
        "fast-forward of the configured dedicated clean main checkout during a fresh repair",
        "GitHub issues and protected pull requests",
        "clean primary repository rollout",
      ],
      [
        "configured Codex and gh executables",
        "clean current main checkout for repair; detached current main baseline checks only; macOS Codex sandbox; available repository checks",
        "repo repair/merge authority; strict required checks and fresh independent review",
      ],
      "--check-only",
      [
        "test/routine/repository-repair.test.ts",
        "test/routine/repository-repair-conclusion.test.ts",
        "test/routine/repository-repair-checkout.test.ts",
        "test/cli/routine-repository-repair-cli.test.ts",
      ],
    ),
    riskFlags: [
      "writes-state",
      "external-write",
      "requires-target-authorization",
      "protected-merge",
      "bounded-agent-dispatch",
      "sandbox-external-reads",
    ],
    reads: [
      "public repository source and pinned dependency baseline",
      "private repair checkpoint and check evidence",
      "GitHub issue/PR/check/protection evidence",
    ],
    result:
      "Versioned JSON; 0 healthy or verified merged/rolled out, 1 blocked/busy/unchanged unresolved, 2 invalid request. Evidence paths are private; model serving identity is unverified.",
    options: {
      "--check-only":
        "Run isolated sandboxed repository checks; zero model dispatch and GitHub mutations; retain private evidence.",
    },
  },
  {
    ...cli("routine repository-status", [], [], null, [
      "test/cli/routine-repository-status-cli.test.ts",
      "test/routine/repository-repair-state.test.ts",
    ]),
    reads: ["private repository repair checkpoint and verification receipts"],
    result:
      "Versioned JSON; 0 observed healthy or verified merge/rollout, 1 attention, 2 unobserved or invalid request. Read-only; no model, provider or GitHub calls.",
  },
  {
    ...cli(
      "imports status",
      [],
      ["optional importer-owned receipt; absence is unavailable evidence"],
      null,
      [
        "test/cli/imports-status-cli.test.ts",
        "test/imports/run-import-status.test.ts",
      ],
    ),
    result:
      "Versioned JSON; 0 current, 1 attention, 2 invalid or unreadable evidence, including an empty active Module cohort. No credentials, provider calls or writes.",
  },
  {
    ...cli(
      "imports preflight",
      [],
      [
        "explicit NTULearn configuration and absolute checkout root",
        "existing safe private state root; no state is read or written",
      ],
    ),
    invocation:
      "node dist/src/cli.js imports preflight --config <private-config> --ntulearn-config <filename> --ntulearn-root <absolute-checkout> --json",
    reads: [
      "active cohort Module Definitions and mounted path metadata",
      "NTULearn courses JSON and destination path metadata",
    ],
    result:
      "Versioned JSON; 0 ready, 1 known route findings with complete evidence, 2 unobserved or invalid request. No credentials, provider calls or writes. Site-to-Module identity, live provider visibility and later sync safety remain unverified.",
    options: {
      "--ntulearn-config":
        "Required JSON filename; relative filenames resolve against --ntulearn-root.",
      "--ntulearn-root":
        "Required absolute checkout root; relative destinations resolve here. Checkout code is never executed.",
    },
  },
  {
    ...cli(
      "learning exercise",
      [],
      ["Module Source Map and exercise materials"],
      null,
      ["test/cli/learning-exercise-cli.test.ts"],
    ),
    invocation:
      "node dist/src/cli.js learning exercise --root <module-root> --target <block> --json",
    reads: ["Module Source Map and referenced exercise files"],
    result:
      "Returns the target block, units in teaching order and verified source digests.",
  },
  {
    ...cli("learning materials", [], [], null, [
      "test/cli/learning-materials-cli.test.ts",
      "test/learning-materials/run-learning-materials.test.ts",
    ]),
    result:
      "Versioned JSON; 0 available, 1 gaps, 2 invalid or incomplete evidence, including an empty active Module cohort. No filesystem or provider writes.",
  },
  {
    ...cli("offering readiness", []),
    reads: ["active Module controls, mounted inventory and importer receipts"],
    result:
      "Local-only readiness; 0 ready, 1 attention, 2 unobserved or invalid request. Live Google access, task freshness, destination preflight and learning mastery remain unverified. No filesystem or provider writes.",
    options: {
      "--max-age-hours":
        "Positive receipt freshness window in hours; defaults to 36. Applies only to import receipts.",
    },
  },
];

export function capabilityIndex(actionId?: string) {
  const actions = [...cliCapabilities];
  for (const operation of [
    "schema",
    "doctor",
    "present-references",
    "preservation",
    "regeneration-check",
    "prepare",
    "audit",
    "fit",
    "verify",
    "package-review",
  ]) {
    actions.push({
      id: `cheatsheet ${operation}`,
      surface: "cheatsheet",
      invocation: `node dist/src/cheatsheet/cli.js ${operation} (see schema for arguments)`,
      prerequisites: [
        buildPrerequisite,
        ...(["schema", "doctor"].includes(operation)
          ? []
          : ["synthetic fixture or explicitly authorized Module"]),
        ...(["verify", "package-review"].includes(operation)
          ? [
              "latexmk and Poppler executables",
              "kpsewhich distribution resource discovery",
            ]
          : []),
      ],
      reads: ["schema", "doctor"].includes(operation)
        ? []
        : ["Module context, sources, manifest and release evidence"],
      writes: ["package-review"].includes(operation)
        ? [
            "explicit local destination; retained claim/partial evidence after interrupted publication",
            "isolated temporary compilation/rendering",
          ]
        : operation === "verify"
          ? [
              "isolated temporary compilation/rendering; optional exclusive retained build-evidence directory",
            ]
          : [],
      riskFlags: ["schema", "doctor"].includes(operation)
        ? []
        : operation === "package-review"
          ? ["academic-content", "requires-destination-authorization"]
          : ["academic-content"],
      preview: null,
      implementation: "src/cheatsheet/cli.ts",
      tests: [
        "test/cheatsheet/authoring-package.test.ts",
        "test/cheatsheet/portable-release.test.ts",
        "test/cheatsheet/package-publication.test.ts",
        "test/cheatsheet/prepare.test.ts",
        "test/cheatsheet/measurement-evidence.test.ts",
        "test/cheatsheet/layout-evidence.test.ts",
        "test/cheatsheet/authoring-evidence.test.ts",
        "test/cheatsheet/references-revision.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "JSON; schema exposes inputs; semantic/mathematical review remains separate evidence.",
    });
  }
  actions.push({
    id: "module_read_records",
    surface: "mcp",
    invocation: "MCP tools/call module_read_records",
    prerequisites: [
      "configured Operations server; Tailnet reachability; exact Module target",
    ],
    reads: ["four Module JSON records"],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/operations/module-records-tool.ts",
    tests: ["test/cli/module-inspect-cli.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Same record digests and Source Map order as module inspect. Refusals return isError.",
  });
  for (const prefix of ["tasks", "research_tasks"])
    for (const operation of ["create", "change", "complete", "read_register"]) {
      actions.push({
        id: `${prefix}_${operation}`,
        surface: "mcp",
        invocation: `MCP tools/call ${prefix}_${operation}`,
        prerequisites: [
          "configured Operations server; Tailnet reachability; exact target",
        ],
        reads: ["configured target/task state", "Google Tasks provider"],
        writes:
          operation === "read_register"
            ? [
                "mounted task register, private freshness evidence and recovery history",
              ]
            : [
                "Google Tasks",
                "mounted task register",
                "private operation/lifecycle journals, recovery history and refresh receipts",
              ],
        riskFlags:
          operation === "read_register"
            ? ["writes-state", "mounted-write"]
            : [
                "writes-state",
                "external-write",
                "requires-target-authorization",
              ],
        preview: null,
        implementation: "src/operations/task-plan-tools.ts",
        tests: [
          "test/operations/task-tools.test.ts",
          "test/operations/research-task-tools.test.ts",
          "test/operations/task-plan-tools.test.ts",
          "test/operations/task-client-instructions.test.ts",
          "test/operations/configured-direct-task-recovery.test.ts",
          "test/cli/tasks-apply-plan-cli.test.ts",
          "test/cli/tasks-recovery-cli.test.ts",
        ],
        status: "supported",
        health: "not-observed",
        result:
          operation === "read_register"
            ? "MCP JSON text and isError. Configured refresh retains prior history and a freshness receipt."
            : "MCP JSON text and isError. Direct calls retain prior state before sending and park when capture fails. Optional exact plans retain their operation journal.",
      });
    }
  actions.push({
    id: "tasks_final_study",
    surface: "mcp",
    invocation: "MCP tools/call tasks_final_study",
    prerequisites: [
      "configured Operations server, exact Module and final paper",
    ],
    reads: [
      "curated Finals inventory",
      "past-paper Learning records",
      "Google Tasks and Task register",
    ],
    writes: [
      "mounted Task register and freshness evidence",
      "exact Google task on accepted switch or review completion",
    ],
    riskFlags: [
      "writes-state",
      "external-write",
      "requires-target-authorization",
    ],
    preview: "action=inspect pulls the live list without changing Google Tasks",
    implementation: "src/operations/final-study-tool.ts",
    tests: ["test/operations/final-study-tool.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "MCP content containing JSON text and isError. Reports include the resolved paper and sources, the Task-register entry on readback, or a failure outcome.",
  });
  for (const name of ["tasks_apply_plan", "tasks_sync_capabilities"])
    actions.push({
      id: name,
      surface: "mcp",
      invocation: `MCP tools/call ${name}`,
      prerequisites:
        name === "tasks_apply_plan"
          ? ["exact task-plan/1 target and fresh mutation snapshot"]
          : ["configured Operations server; Tailnet reachability"],
      reads:
        name === "tasks_apply_plan"
          ? ["Google Tasks", "private lifecycle/journal"]
          : [],
      writes:
        name === "tasks_apply_plan"
          ? [
              "Google Tasks",
              "mounted register",
              "private operation/lifecycle journals, recovery history and refresh receipts",
            ]
          : [],
      riskFlags:
        name === "tasks_apply_plan"
          ? ["external-write", "writes-state", "requires-target-authorization"]
          : [],
      preview: null,
      implementation: "src/operations/task-plan-tools.ts",
      tests: [
        "test/operations/task-plan-tools.test.ts",
        "test/tasks/task-execution.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        name === "tasks_apply_plan"
          ? "MCP JSON text and isError; exact-plan result. Conflicts never silently replan."
          : "MCP content containing JSON text and isError; direct operations by default, requiresPlan false; optional exact-plan support and date-only/notes capability.",
    });
  for (const name of [
    "tasks_completion_capabilities",
    "tasks_discover_completion",
    "tasks_prepare_completion",
  ]) {
    const observes = name !== "tasks_completion_capabilities";
    actions.push({
      id: name,
      surface: "mcp",
      invocation: `MCP tools/call ${name}`,
      prerequisites: [
        "configured Operations server",
        ...(observes
          ? [
              "configured private catalog; pinned producer; exact module/list/task; original current authority",
            ]
          : []),
      ],
      reads: observes
        ? ["Google Tasks", "configured private source catalog"]
        : [],
      writes: observes
        ? [
            "mounted register, private recovery snapshots and refresh receipt",
            ...(name === "tasks_prepare_completion"
              ? ["private immutable prepared packet and acquisition evidence"]
              : []),
          ]
        : [],
      riskFlags: observes
        ? ["writes-state", "requires-target-authorization"]
        : [],
      preview: null,
      implementation: "src/operations/module-completion-tools.ts",
      tests: [
        "test/operations/module-completion-tools.test.ts",
        "test/operations/configured-module-completion.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "MCP content containing JSON text and isError; status, code or retained original producer call; optional source integration availability; no task mutation.",
    });
  }
  for (const name of [
    "calendar-refresh",
    "state-refresh",
    "morning-routine",
    "operations-server",
  ]) {
    actions.push({
      id: `schedule ${name}`,
      surface: "script",
      invocation: `node scripts/install-${name}-launchd.mjs --config <private-config> [--dry-run] | --remove`,
      prerequisites: [
        "macOS user session; built runtime; valid private configuration",
      ],
      reads: ["private configuration"],
      writes: ["user LaunchAgent; scheduled or resident process"],
      riskFlags: [
        "host-configuration",
        "schedules-future-writes",
        "requires-target-authorization",
      ],
      preview: "--dry-run",
      implementation: `scripts/install-${name}-launchd.mjs`,
      tests: [
        "test/launchd/install-launchd-job.test.ts",
        "test/launchd/plan-launchd-job.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "JSON dry-run preview; installation reports action-specific text.",
    });
  }
  actions.push({
    id: "operations serve",
    surface: "script",
    invocation:
      "node dist/src/operations/run-operations-server.js <private-config>",
    prerequisites: ["Tailnet address; private Tasks credentials/configuration"],
    reads: ["configuration; credentials"],
    writes: ["Tailnet-only listening socket; serves authorized task writes"],
    riskFlags: [
      "network-server",
      "external-write",
      "requires-target-authorization",
    ],
    preview: null,
    implementation: "src/operations/run-operations-server.ts",
    tests: [
      "test/operations/serve-operations.test.ts",
      "test/operations/tailnet-address.test.ts",
    ],
    status: "supported",
    health: "not-observed",
    result:
      "startup text; exit 64 for missing configuration, 1 for startup failure",
  });
  for (const [id, file] of [
    ["credentials authorize", "authorize-google-credentials.mjs"],
    ["calendar local setup", "setup-calendar-local.sh"],
  ])
    actions.push({
      id: id ?? "",
      surface: "script",
      invocation: `${file?.endsWith(".sh") ? "bash" : "node"} scripts/${file} (see owned script usage)`,
      prerequisites: [
        "interactive Owner authorization; reviewed OAuth scope/client; explicit private credential destination",
      ],
      reads: ["OAuth client configuration; interactive consent"],
      writes: ["private credentials and possibly host calendar configuration"],
      riskFlags: [
        "credential-provisioning",
        "interactive-consent",
        "requires-separate-authorization",
        "not-run-by-capability-checks",
      ],
      preview: null,
      implementation: `scripts/${file}`,
      tests: [],
      status: "supported",
      health: "not-observed",
      result:
        "Legacy interactive script; no synthetic coverage currently mapped. Never invoked by capability verification.",
    });
  for (const operation of ["index", "health", "check", "verify"])
    actions.push({
      id: `capabilities ${operation}`,
      surface: "cli",
      invocation: `node dist/src/cli.js capabilities ${operation} --json`,
      prerequisites: [buildPrerequisite],
      reads: ["owned command metadata", "local tool or test evidence"],
      writes: ["check", "verify"].includes(operation)
        ? [
            "compiled repository artifacts; synthetic temporary fixtures; optional explicit private log",
          ]
        : ["optional explicit private log"],
      riskFlags: ["synthetic-only"],
      preview: null,
      implementation: "src/capabilities/command.ts",
      tests: [
        "test/capabilities/capabilities.test.ts",
        "test/capabilities/workflow-checks.test.ts",
        "test/cli/argument-safety.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "Versioned JSON; exit 0 success, 1 failed verification, 2 unavailable or invalid request. Child output is bounded hash/count evidence, never raw logs.",
    });
  for (const profile of Object.keys(checkProfiles))
    actions.push({
      id: `quality ${profile}`,
      surface: "quality",
      invocation: `node dist/src/cli.js capabilities check --profile ${profile} --json`,
      prerequisites: [
        buildPrerequisite,
        ...(profile === "full" ||
        profile === "templates" ||
        profile === "coverage"
          ? ["TeX Live and Poppler for rendered artifact checks"]
          : []),
      ],
      reads: ["repository source/tests/templates"],
      writes: [
        "dist; synthetic temporary fixtures and private verification evidence",
      ],
      riskFlags: ["synthetic-only"],
      preview: null,
      implementation: "src/capabilities/checks.ts",
      tests: [
        "test/capabilities/capabilities.test.ts",
        "test/capabilities/build-provenance.test.ts",
        "test/capabilities/workflow-checks.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        profile === "coverage"
          ? "Local exact Module and Research rule evidence from compiled recorder suites plus current formal source bindings."
          : "Reports the exit code, duration, output size and digest. Full runs the compiled tests once, including privacy and recovery.",
    });
  return {
    schemaVersion: 1,
    outcome: "indexed",
    discovery: "node dist/src/cli.js capabilities index --json",
    health: "node dist/src/cli.js capabilities health --json",
    verification:
      "node dist/src/cli.js capabilities check --profile <profile> --json",
    actions:
      actionId === undefined
        ? actions
        : actions.filter(({ id }) => id === actionId),
    invariants: [
      "catalogued availability is not live health",
      "local tool presence does not prove scheduled maintenance recovery",
      "live writes require exact target authorization",
      "synthetic verification does not establish mathematical or semantic correctness",
    ],
  };
}
