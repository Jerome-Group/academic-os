import { assessmentUsage } from "../commands/assessment-command.js";
import { dashboardUsage } from "../commands/dashboard-command.js";
import { papersUsage } from "../commands/papers-command.js";
import {
  retiredTaskOperationMessage,
  retiredTaskOperations,
} from "../commands/tasks-operate-command.js";
import {
  finishUsage,
  importsUsage,
  tasksApplyPlanUsage,
  tasksProvisionUsage,
} from "../commands/usage.js";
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

const finishWrites = [
  "numbered academic content record in the selected target",
  "private Finish receipts and effort ledger",
  "exact Google Task and mounted register when an eligible effect is requested",
];
const finishTests = [
  "test/operations/finish-tool.test.ts",
  "test/finish/configured.test.ts",
  "test/finish/records.test.ts",
  "test/skills/finish-attempt.test.ts",
  "test/skills/finish-boundary.test.ts",
  "test/skills/finish-local-effort.test.ts",
];

export const cliCapabilities: Capability[] = [
  {
    ...cli(
      "dashboard",
      [
        "Selected imports, filing and local NTULearn login on approved Run now requests",
      ],
      ["academic configuration with active targets"],
      null,
      [
        "test/dashboard/dashboard.test.ts",
        "test/dashboard/manual.test.ts",
        "test/dashboard/activity.test.ts",
      ],
    ),
    invocation:
      "bin/academic-os dashboard status --config <private-config> --json",
    reads: [
      "Local status receipts, approved course identities, filing decisions and weekly usage",
    ],
    usage: dashboardUsage,
    result:
      "Redacted status or a local server. An approved Run now request pulls and verifies the selected sites.",
  },
  {
    ...cli(
      "papers",
      [
        "private paper index and objects",
        "eligible Module content and provenance",
      ],
      [],
      "papers file",
      ["test/papers/papers.test.ts"],
    ),
    invocation:
      "bin/academic-os papers status --config <private-config> --json",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "private papers directory, Python 3 for refresh, Poppler and Tesseract for issued covers",
    ],
    reads: [
      "configured archive for refresh only",
      "immutable local paper index, Module controls and final questions",
    ],
    usage: papersUsage,
    result:
      "JSON. Preview by default. Apply a verified mirror or file locally. Exit 2 on failure and 3 for unresolved filings.",
  },
  {
    ...cli(
      "assessment",
      ["private Module assessment checkpoint"],
      [],
      "assessment plan",
      ["test/skills/assessment.test.ts"],
    ),
    invocation:
      "bin/academic-os assessment inspect <absolute-module-root> [case]",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "exact Module directory and Definition",
    ],
    reads: [
      "Module Definition, requested files and private assessment history",
    ],
    usage: assessmentUsage,
    result:
      "JSON. Inspect or review the exact checkpoint before finish. Exit 2 on refused input or a stale plan.",
  },
  {
    ...cli(
      "finish",
      finishWrites,
      [
        "exact Module or Research identity; configured Google Tasks for a provider effect",
      ],
      'request action="inspect"',
      finishTests,
    ),
    invocation:
      "bin/academic-os finish --config <private-config> --request <json-file> --json",
    usage: finishUsage,
    options: {
      "--request": "Ordinary UTF-8 JSON file with unique keys, up to 1 MiB.",
      "--start":
        "Inspect one exact work cursor with live workspace controls and its matching prior record.",
      "--schema":
        "Print the full, compact draft-7 request schema without loading configuration.",
      "--action": "With --schema, show only the selected Finish action.",
      "--inline": "With --schema, expand and indent the full schema.",
    },
    result:
      "JSON reports inspected or applied (exit 0), pending or conflict with evidence and next step (exit 2). Inspect accepts taskId for an exact Task and recordCursor for an exact work scope.",
  },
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
    id: "repo-history",
    surface: "cli",
    invocation: "bin/academic-os repo-history review --all",
    usage: [
      "bin/academic-os repo-history review --changes --all",
      "bin/academic-os repo-history list --archived --scope <scope>",
      "bin/academic-os repo-history progress --name <case>",
    ],
    prerequisites: [
      "Owner-authorized private history directory",
      "Python >=3.11 and Node >=24",
    ],
    reads: [
      "Local or configured active and archived Codex profiles, private native trial evidence",
    ],
    writes: [
      "Private conversation revisions, case links and evaluation judgments",
    ],
    riskFlags: ["requires-target-authorization", "writes-private-evidence"],
    preview:
      "Use list for the last successful snapshots without contacting any host.",
    implementation: "scripts/evaluation-history.py",
    tests: ["test/verification/evaluation-history.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Find new conversations and compare reviewed native trials against specific evidence revisions.",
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
      '/usr/bin/osascript -l JavaScript "<learn-skill-directory>/scripts/read-source-map.js" "<module-root>" [--personal | --week <1..13> | --target <name> | --lesson <name>]',
    prerequisites: [
      "macOS with built-in JavaScript for Automation and Foundation",
      "copied learn skill and a physical readable Module root",
    ],
    reads: [
      "ordered Source Map JSON, lesson controls, bounded numbered records, explicit personal Definition or one Media Gallery week",
    ],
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
    result:
      "Returns the Source Map and digest with optional target selection, checked live lesson controls and prior record paths or a personal Definition, or dated transcript paths for one week.",
  },
  {
    id: "learn verify-artifacts",
    surface: "script",
    invocation:
      'node "<learn-skill-directory>/scripts/verify-artifacts.mjs" --help',
    prerequisites: [
      "Node >=24, TeX Live and Poppler for preparation, and Python >=3.9 for publication",
      "copied learn skill and verified private mounted scratch",
    ],
    reads: [
      "trusted TeX sources, recorded inputs, reviewed output and destination PDFs",
    ],
    writes: ["private teaching review evidence", "new academic content PDFs"],
    riskFlags: [
      "writes-private-evidence",
      "academic-content",
      "requires-target-authorization",
    ],
    preview:
      "check writes candidate PDFs and review evidence to private scratch only. readback is read-only.",
    implementation: "skills/learn/scripts/verify-artifacts.mjs",
    tests: ["test/skills/teaching-artifacts.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "check returns prepared, review-only or failed. publish only creates missing destinations or confirms identical bytes. readback confirms existing reviewed bytes and recorded inputs.",
  },
  {
    id: "research-project find-candidates",
    surface: "script",
    invocation:
      'skills/research-project/scripts/find-candidates.zsh [--current | --learning-chat | --exercise-chat | --local "<project identity>"]',
    prerequisites: [
      "macOS zsh",
      "copied Research skill and a supported Drive mount",
    ],
    reads: [
      "Research roots, candidate control metadata and live standard Research chat controls",
    ],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "skills/research-project/scripts/find-candidates.zsh",
    tests: ["test/skills/research-project-boundary.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Lists candidates, finds an exact local or current root, or batches a current standard root with live chat controls. Ambiguous named or broken current routes exit 2. A refused control batch exits nonzero.",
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
    ...cli(
      "module profile",
      [
        "private evidence cache and recovery checkpoints",
        "active Module Profile, supported Definition folders and topics on apply",
      ],
      ["current issued materials or local course outline"],
      "module profile --preview",
      ["test/cli/module-profile-cli.test.ts"],
    ),
    invocation:
      "node dist/src/cli.js module profile --config <private-config> [--module <code>] (--preview | --apply) --json",
    result:
      "Cited updates for active Modules with evidence, changes and unresolved conflicts. Gaps exit 2.",
  },
  {
    ...cli("module inspect", [], [], null, [
      "test/cli/module-inspect-cli.test.ts",
      "test/config/configuration-boundary.test.ts",
      "test/config/configuration-cli.test.ts",
    ]),
    invocation:
      "node dist/src/cli.js module inspect --root <module-root> [--personal] --json",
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
      "--personal":
        "Requires --root. Identify an explicitly selected personal Module from its validated Definition.",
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
      [
        "private backups/journal and original inodes",
        "mounted pinned content with --apply",
      ],
      [
        "complete selected cohort coverage before Module apply",
        "active Research project before Research shared-control apply",
      ],
      "omit --apply",
      ["test/cli/pinned-refresh-cli.test.ts"],
    ),
    usage: [
      "academic-os pinned refresh --config <private-config> [--semester <id>] [--document <pinned-path>] [--apply [--recovery-root <private-path>]] --json",
      "academic-os pinned refresh --config <private-config> --research-project <key> [--apply [--recovery-root <private-path>]] --json",
    ],
    options: {
      "--semester":
        "Select a configured Module cohort. Defaults to the active cohort.",
      "--document": "Select one exact pinned Module path, such as AGENTS.md.",
      "--recovery-root":
        "Retain displaced files in an owned private directory outside Drive on the same filesystem. Defaults to the state root.",
      "--apply":
        "Retain original bytes and apply the selected pinned replacements.",
    },
  },
  cli(
    "calendar setup",
    ["private calendar state", "Google Calendar with --apply"],
    ["Google Calendar write credentials"],
    "omit --apply",
    ["test/cli/calendar-state-root-cli.test.ts"],
  ),
  cli(
    "calendar refresh",
    ["private calendar mirror and retained recovery snapshots"],
    ["Google Calendar read credentials"],
    null,
    [
      "test/cli/calendar-refresh-cli.test.ts",
      "test/cli/calendar-refresh-forward-cli.test.ts",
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
  {
    ...cli(
      "tasks provision",
      ["private task state", "Google Tasks list with --apply"],
      [
        "exact Module or Research-project target; Google Tasks read and write credentials",
        "local private state with reliable SQLite filesystem locking for --apply",
      ],
      "omit --apply",
      [
        "test/cli/tasks-provision-cli.test.ts",
        "test/cli/research-tasks-cli.test.ts",
        "test/tasks/provision-task-list.test.ts",
      ],
    ),
    invocation: tasksProvisionUsage.replace(
      "Usage: academic-os",
      "bin/academic-os",
    ),
    usage: [tasksProvisionUsage],
    options: {
      "--semester": "Select the configured semester with --module.",
      "--module": "Select the exact Module with --semester.",
      "--research-project":
        "Select the exact Research project instead of a Module.",
      "--apply": "Bind the verified list ID and create a list if needed.",
      "--recover-list-id":
        "With --apply and --owner-evidence, recover the original create by exact owner-verified list ID.",
      "--owner-evidence":
        "With --apply and --recover-list-id, cite the owner's verification of the original create.",
    },
  },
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
      ...cli(`tasks ${action}`, [], ["retired direct-write alias"], null, [
        "test/cli/tasks-operate-cli.test.ts",
        "test/cli/research-tasks-cli.test.ts",
      ]),
      invocation: `node dist/src/cli.js tasks ${action} --json`,
      usage: [`Usage: academic-os tasks ${action} [--json]`],
      result: retiredTaskOperationMessage(action),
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
    invocation: tasksApplyPlanUsage.replace(
      "Usage: academic-os",
      "bin/academic-os",
    ),
    usage: [tasksApplyPlanUsage],
    options: {
      "--plan": "Immutable TaskExecutionPlan v1 JSON file with unique keys.",
      "--timing":
        "Planned or evidenced actual effort JSON for the native Task timing handoff.",
      "--reconcile-create":
        "Exact taskId and ownerRef JSON for an unknown create. Replay the original immutable plan.",
    },
  },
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
      [
        "private SQLite index and latest morning report",
        "Module copies, teaching links, transcripts and curation decisions only with explicit scheduled imports",
      ],
      ["configured cohort, readable local controls and private state"],
      null,
      [
        "test/routine/run-morning-routine.test.ts",
        "test/cli/imports-file-cli.test.ts",
      ],
    ),
    options: {
      "--rebuild": "Discard derived observations and recheck current records.",
    },
    result:
      "Changed controls, open work due today or overdue, pending decisions and coverage failures. Leaves provider state unchanged.",
  },
  {
    ...cli(
      "imports status",
      [],
      [
        "private coursesPath, libraryRoot and explicit course bindings, optional schedulePath",
      ],
      null,
      ["test/cli/imports-status-cli.test.ts", "test/imports/schedule.test.ts"],
    ),
    implementation: "src/commands/imports-command.ts",
    usage: [importsUsage("status")],
    reads: [
      "Module and Research bindings, schedule, receipts, manifests and source bytes",
    ],
    result:
      "0 current, 1 attention, 2 unknown coverage or invalid evidence. Read-only local evidence.",
  },
  {
    ...cli(
      "imports file",
      [
        "private filing index and recovery state",
        "Module copies, Profile, Definition, Source Map, Curation Register and Media Gallery unless previewing",
      ],
      [
        "verified private course collection, explicit bindings and local academic records",
      ],
      "imports file --preview",
      ["test/cli/imports-file-cli.test.ts", "test/curation/gallery.test.ts"],
    ),
    implementation: "src/commands/imports-command.ts",
    usage: [importsUsage("file")],
    reads: ["verified site editions, project evidence and academic decisions"],
    invocation:
      "node dist/src/cli.js imports file --config <private-config> [--site <key>] [--preview] [--decisions <review.json>] --json",
    result:
      "0 verified, 2 gaps, 1 command failure. Reports files, notices, transcript paths, Research citation checks and unresolved evidence.",
  },
  {
    ...cli(
      "imports register",
      [
        "private evidence index, Curation Register, Source Map, lecture feed and verified companion notes unless previewing",
      ],
      [
        "private active semester, enrolled lecture bindings and lectureSourcesPath",
      ],
      "imports register --preview",
      ["test/cli/imports-register-cli.test.ts"],
    ),
    implementation: "src/commands/imports-command.ts",
    usage: [importsUsage("register")],
    reads: [
      "local lecture PDFs, Module controls and optional saved note checks",
    ],
    invocation:
      "node dist/src/cli.js imports register --config <private-config> [--preview] --json",
    result:
      "0 verified or 2 for gaps. Reports current editions, new registrations, linked annotations, reviews and unresolved files.",
  },
  {
    ...cli(
      "imports preflight",
      [],
      [
        "private coursesPath, libraryRoot and explicit course bindings, optional schedulePath",
      ],
      null,
      ["test/cli/imports-preflight-cli.test.ts"],
    ),
    implementation: "src/commands/imports-command.ts",
    usage: [importsUsage("preflight")],
    reads: [
      "Module and Research bindings, course routes and destination paths",
    ],
    result:
      "0 ready, 1 routing gaps, 2 unknown coverage or invalid evidence. No upstream requests or writes.",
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
      "Local-only readiness; 0 ready, 1 attention, 2 unobserved or invalid request. Live Google access, task freshness and learning mastery remain unverified. No filesystem or provider writes.",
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
    id: "cheatsheet locate",
    surface: "cheatsheet",
    invocation:
      "node skills/cheatsheet/scripts/cheatsheet-tool.mjs locate (see schema for arguments)",
    prerequisites: [
      "Node.js 24 or later and the installed cheatsheet helper",
      "pdfinfo and pdftotext, plus pdftoppm for PNGs",
      "synthetic fixture or explicitly authorized Module",
    ],
    reads: ["PDF at expected SHA-256 and optional release manifest"],
    writes: [
      "optional exclusive crop in new explicitly supplied external scratch directory",
    ],
    riskFlags: ["academic-content"],
    preview: null,
    implementation: "src/cheatsheet/locate.ts",
    tests: ["test/cheatsheet/locate.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "JSON; extracted-text matches with page and available column. Review the printed method in the source PDF.",
  });
  actions.push({
    id: "academic_finish",
    surface: "mcp",
    invocation: "MCP tools/call academic_finish with request_json",
    usage: [
      'academic_finish(request_json: string, workspace_context?: "start")',
      'For discovery, send {"action":"schema","for":"commit"} as request_json.',
    ],
    prerequisites: [
      "configured Operations server; Tailnet reachability; exact Module or Research identity for activity requests",
    ],
    reads: [
      "configured Definition, prior records, private Finish receipts and exact Task readback when configured",
      "live workspace controls for the exact work cursor when workspace_context is start",
    ],
    writes: finishWrites,
    riskFlags: [
      "academic-content",
      "external-write",
      "writes-state",
      "requires-target-authorization",
    ],
    preview: 'request action="inspect"',
    implementation: "src/operations/finish-tool.ts",
    tests: finishTests,
    status: "supported",
    health: "not-observed",
    result:
      "JSON text with an outcome, evidence and next steps. Inspect accepts taskId for an exact Task and recordCursor for an exact work scope. Pending and conflict carry isError: true.",
  });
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
        implementation: "src/operations/task-tools.ts",
        tests: [
          "test/operations/task-tools.test.ts",
          "test/operations/research-task-tools.test.ts",
          "test/operations/task-client-instructions.test.ts",
          "test/operations/configured-direct-task-recovery.test.ts",
          "test/cli/tasks-apply-plan-cli.test.ts",
          "test/cli/tasks-recovery-cli.test.ts",
        ],
        status: "supported",
        health: "not-observed",
        result:
          operation === "read_register"
            ? "MCP JSON text and isError. Optional task_id filters returned rows. The entire register is refreshed and retains its prior history and freshness receipt."
            : operation === "create"
              ? "MCP JSON text and isError. Recover an unknown POST by repeating the original arguments with reconcile_create_json and the exact owner-confirmed Task ID. Recovery sends no new POST."
              : "MCP JSON text and isError. Direct calls retain prior state before sending and park when capture fails.",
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
      "curated Finals inventory and Source Map editions for legacy names",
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
  actions.push({
    id: "tasks_apply_plan",
    surface: "mcp",
    invocation: "MCP tools/call tasks_apply_plan",
    prerequisites: [
      "immutable plan and exact operation ID; fresh snapshot for first send",
    ],
    reads: ["Google Tasks", "private lifecycle/journal"],
    writes: [
      "Google Tasks for eligible first sends",
      "mounted register",
      "private operation/lifecycle journals, recovery history and refresh receipts",
    ],
    riskFlags: [
      "external-write",
      "writes-state",
      "requires-target-authorization",
    ],
    preview: null,
    implementation: "src/operations/task-plan-tools.ts",
    tests: [
      "test/operations/task-plan-tools.test.ts",
      "test/cli/tasks-apply-plan-cli.test.ts",
      "test/tasks/task-execution.test.ts",
    ],
    status: "supported",
    health: "not-observed",
    result:
      "MCP JSON text and isError. New Module completion uses the direct call. Existing sent plans reconcile without resending.",
  });
  for (const name of [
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
        ...(name === "state-refresh"
          ? ["test/launchd/state-refresh-launchd.test.ts"]
          : []),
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
    prerequisites: [
      "Tailnet address; private cohort configuration; optional Tasks credentials",
    ],
    reads: ["configuration; credentials"],
    writes: [
      "Tailnet-only listening socket; serves Finish and configured Tasks operations",
    ],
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
      "live writes require exact target authorization",
      "synthetic verification does not establish mathematical or semantic correctness",
    ],
  };
}
