import {
  retiredTaskOperationMessage,
  retiredTaskOperations,
} from "../commands/tasks-operate-command.js";
import { createPublicationTools } from "../controls-publication/tools.js";
import {
  createModuleActivityTools,
  moduleActivityActions,
} from "../module-activity/actions.js";
import { verificationCliUsage } from "../module-verification/compile-command.js";
import { checkProfiles } from "./checks.js";

const buildPrerequisite =
  "built runtime from npm ci && npm run build; macOS compilation requires Xcode Command Line Tools (/usr/bin/xcrun clang)";
const replayAccountingPrerequisite =
  "64-bit arm64 or x64; Node 24 with V8 13, or Node 25/26 with V8 14, for bounded mixed-ledger replay";
const publicationCliArguments = {
  "create-generated-candidate":
    "--request <request-id> --identity <identity.json>",
  "publish-generation":
    "--request <request-id> --candidate <candidate-id> --bundle <bundle> (--expect-absent | --expected-head <sha256>)",
  "inspect-candidate":
    "--candidate <candidate-id> [--generation <generation-id>]",
};
const namedPlacementPreparationArguments =
  "--request <id> --source-candidate <id> --candidate <id> --packet <private-json> --template-acceptance <private-json> --template-acceptance-sha256 <digest> --operation <ordinal> --operation-sha256 <digest> [--subtree [--preserve-paired-source-metadata]]";
const namedPlacementCliArguments = {
  prepare: namedPlacementPreparationArguments,
  apply: `${namedPlacementPreparationArguments} --approval <private-json>`,
  retry: "--request <id> [--preserve-paired-source-metadata]",
  inspect: "--request <id> --settlement-sha256 <digest> [--source-metadata]",
};
const nativeSourceCommands = {
  "create-native-source": "--request <request-id> --source-key <source-key>",
  "retry-native-source": "--request <request-id>",
  "inspect-native-source":
    "(--request <request-id> | --candidate <candidate-id>)",
};
const nativeSourceTools = {
  controls_create_native_source: "create-native-source",
  controls_retry_native_source: "retry-native-source",
  controls_inspect_native_source: "inspect-native-source",
} satisfies Record<string, keyof typeof nativeSourceCommands>;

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

function nativeSourceCapability(
  operation: keyof typeof nativeSourceCommands,
  endpoint: Pick<
    Capability,
    "id" | "surface" | "invocation" | "implementation" | "usage"
  >,
): Capability {
  const inspect = operation === "inspect-native-source";
  const retry = operation === "retry-native-source";
  const sourcePrerequisites = retry
    ? [
        "active host deployment, source-slot policy and copy headroom for unsettled retries only",
      ]
    : [
        "physically claimed host deployment and private source-slot policy",
        "current open-file and filesystem headroom for the native copy",
      ];
  return {
    ...endpoint,
    prerequisites: [
      replayAccountingPrerequisite,
      "supported Darwin host and private local account anchor",
      ...(inspect ? [] : sourcePrerequisites),
    ],
    reads: inspect
      ? ["retained native request or candidate and physically owned evidence"]
      : [
          "installed source-slot policy, private source and retained acquisition evidence",
          "current descriptor limits and available blocks on the held destination and ledger filesystems",
        ],
    writes: inspect
      ? []
      : [
          "private native copy, preservation evidence, receipt and publication ledger",
        ],
    riskFlags: [
      inspect ? "read-owned-native-source" : "writes-private-native-source",
    ],
    preview: null,
    tests: [
      "test/controls-publication/native-source.test.ts",
      "test/controls-publication/native.test.ts",
      "test/controls-publication/publication-journey.test.ts",
    ],
    status: "supported",
    health: "not-observed",
    result:
      (endpoint.surface === "mcp"
        ? "MCP content text contains the strict result. isError marks refusal or recovery. "
        : "") +
      (inspect
        ? "Reports an absent, pending or immutable source-only candidate."
        : "Returns an immutable migration-source receipt or explicit refusal or recovery.") +
      (retry
        ? " A durable intent can recover an access-time-only change before the first source seal. A settled retry reads the owned receipt without reopening the source policy or allocating a new attempt."
        : ""),
  };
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

const moduleVerificationPrerequisites = [
  "Node 24",
  buildPrerequisite,
  "fixed installed release and independently accepted synthetic snapshot manifest",
];
const moduleVerificationTests = [
  "test/module-verification/compile-structure.test.ts",
  "test/operations/transport-json.test.ts",
];
const moduleVerificationRunPrerequisites = [
  ...moduleVerificationPrerequisites,
  "fixed private run owner outside the synthetic installation and its exclusions",
  "fixed installed TeX recipe and tools for build checks",
];
const moduleVerificationRunEffects = [
  "owned private run evidence and temporary build files",
];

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
    id: "module verification kit drive",
    surface: "script",
    invocation:
      "node .agents/skills/verify/run.mjs drive --manifest-sha256 <retained-digest> --input <run-packet-file|->",
    prerequisites: [
      ...moduleVerificationRunPrerequisites,
      "extracted kit and manifest digest retained from compilation",
    ],
    reads: [
      "extracted kit, exact run packet and independent installed authority",
    ],
    writes: moduleVerificationRunEffects,
    riskFlags: ["writes-state"],
    preview: "doctor checks the extracted kit without creating a run",
    implementation: "src/module-verification/portable-entry.ts",
    tests: moduleVerificationTests,
    status: "supported",
    health: "not-observed",
    result:
      "Returns the installed runner's JSON protocol after checking that the physical export and supplied kit match. Exit 2 marks failed or unmet checks, a refusal, an interruption, or proof requiring local retrieval.",
  },
  {
    ...cli("module verification compile", [], [], null, [
      ...moduleVerificationTests,
      "test/controls-publication/verification-acquisition.test.ts",
      "test/controls-publication/native-named-placement-preparation.test.ts",
    ]),
    invocation:
      "node dist/src/cli.js module verification compile --input <snapshot-file|->",
    implementation: "src/module-verification/compile-command.ts",
    usage: [verificationCliUsage.compile],
    prerequisites: [
      "Node 24 and fixed installed Verification release",
      "independently accepted synthetic snapshot manifest, exact held native acquisition, or current settled generated publication with receipt and generation manifest",
    ],
    reads: [
      "fixed synthetic Contract 8 or 9 snapshot, or exact supplied Contract 9 bytes checked through native acquisition or selected publication",
    ],
    result:
      "Deterministic structural kit or refusal as JSON. Acquisition compilation binds direct supplied bytes and excludes local collector and accepted judgment claims. Compilation writes no files or readiness records.",
  },
  {
    ...cli(
      "module verification run",
      moduleVerificationRunEffects,
      [
        "Node 24 and exact installed release",
        "fixed synthetic authority or current held acquisition and the separately installed acquired-run owner",
        "fixed installed TeX recipe and tools for supported synthetic build checks",
      ],
      null,
      [
        ...moduleVerificationTests,
        "test/controls-publication/verification-acquired-run.test.ts",
      ],
    ),
    invocation:
      "node dist/src/cli.js module verification run --input <run-packet-file|->",
    implementation: "src/module-verification/compile-command.ts",
    usage: [verificationCliUsage.run],
    reads: [
      "exact snapshot and compiled kit, current acquisition when supplied, scoped run owner, and any permitted fixed recipe",
    ],
    riskFlags: ["writes-state"],
    result:
      "Returns observed checks or a refusal as JSON. Writes private proof and emits independent review requests. Exit 2 marks failed or unmet checks, a refusal, an interruption, or proof requiring local retrieval.",
  },
  {
    id: "module verification retained run",
    surface: "script",
    invocation:
      "node dist/src/module-verification/retained-run-command.js --run-directory <path> --claim <sha256> --proof <sha256> [--review-contexts | --candidate-readiness]",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "fixed installed run owner and independently retained claim and proof digests",
    ],
    reads: [
      "owned run claim, proof, input, results, teardown and evidence index",
      "fixed individual review custody when requested",
      "current fixed fixture, release and evaluation for candidate readiness",
      "fixed ordinary checker custody for a mathematical formal-artifact requirement",
    ],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/module-verification/retained-run-command.ts",
    tests: [
      "test/module-verification/compile-structure.test.ts",
      "test/module-verification/individual-review-contexts.test.ts",
    ],
    status: "supported",
    health: "not-observed",
    result:
      "Reports retained run bindings, accepted individual contexts or isolated candidate readiness. Exit 2 marks a refusal or unmet prerequisites.",
  },
  {
    id: "module verification evaluation status",
    surface: "script",
    invocation:
      "node dist/src/module-verification/evaluation-status-command.js",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "fixed installed verification release",
    ],
    reads: [
      "installed release and independently installed evaluation selector and bound evidence",
    ],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/module-verification/evaluation-status-command.ts",
    tests: ["test/module-verification/evaluation-invocation.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Reports accepted, missing, stale, or refused evaluation custody for the installed release as JSON. The receipt applies to the returned kit bindings. Candidate readiness requires separate run and individual review evidence.",
  },
  {
    ...cli(
      "learning exercise",
      [],
      ["native Source Map with module-level exercise_sets"],
      null,
      ["test/cli/learning-exercise-cli.test.ts"],
    ),
    invocation:
      "node dist/src/cli.js learning exercise --root <module-root> --target <block> --json",
    implementation: "src/commands/learning-exercise-command.ts",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "ordinary Module root with a readable native Source Map and materialized exercise sources",
    ],
    reads: ["Source Map", "exact exercise sources"],
    result:
      "Exact tutorial-pattern exercise target, declared multi-unit scope and source checksums; no coverage or task writes.",
  },
  ...moduleActivityActions.map(
    (action): Capability => ({
      id: action.cli.join(" "),
      surface: "cli",
      invocation: `node dist/src/cli.js ${action.cli.join(" ")} --input <packet.json> --json`,
      usage: [
        `Usage: academic-os ${action.cli.join(" ")} --input <packet.json|-> [--json]`,
      ],
      prerequisites: [...action.prerequisites],
      reads: ["selected and portable exact Module control closure"],
      writes: [...action.effects],
      riskFlags: action.id.endsWith("close")
        ? ["writes-state", "generated-candidate-only"]
        : [],
      preview: null,
      implementation: "src/module-activity/actions.ts",
      tests: [
        "test/module-activity/module-activity.test.ts",
        "test/module-activity/journey.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result: `Strict ${action.input} to ${action.output}; actual CLI/MCP schema validated output; generated control evidence only.`,
    }),
  ),
  ...Object.entries(publicationCliArguments).map(
    ([operation, arguments_]): Capability => ({
      id: `controls ${operation}`,
      surface: "cli",
      invocation: `node dist/src/cli.js controls ${operation} ${arguments_} --json`,
      usage: [
        `Usage: academic-os controls ${operation} ${arguments_} [--json]`,
      ],
      prerequisites: [
        replayAccountingPrerequisite,
        "npm ci && npm run build",
        "supported Darwin account, private local Application Support anchor and native addon",
        "generated candidate admission for publish and inspect",
        ...(operation === "publish-generation"
          ? [
              "complete version 1 Contract 8 bundle or version 2 initial Contract 9 bundle with --expect-absent",
              "version 3 initial Contract 9 with --expect-absent binds one exact retained Evidence member from a native source admitted by the same owner",
              "version 3 native member uses an owner-private 0700 directory chain and a one-link 0600 regular file",
              "version 4 initial Contract 9 binds every settled named placement of the same candidate under the held owner",
            ]
          : []),
      ],
      reads: [
        "exact supplied identity or complete publication bundle",
        "host-owned publication catalog and physical claims",
      ],
      writes:
        operation === "inspect-candidate"
          ? []
          : [
              "private generated candidates, immutable generations, retained bytes, publication ledger and receipts",
            ],
      riskFlags: [
        operation === "inspect-candidate"
          ? "read-owned-generated-controls"
          : "writes-private-generated-controls",
      ],
      preview: null,
      implementation: "src/controls-publication/command.ts",
      tests: [
        "test/controls-publication/publication.test.ts",
        "test/controls-publication/contract9-generated-genesis.test.ts",
        "test/controls-publication/contract9-native-evidence.test.ts",
        "test/controls-publication/native-named-placement-preparation.test.ts",
        "test/controls-publication/named-artifact-controls.test.ts",
        "test/controls-publication/bootstrap-request.test.ts",
        "test/controls-publication/capacity.test.ts",
        "test/controls-publication/replay-capacity.test.ts",
        "test/controls-publication/native.test.ts",
        "test/controls-publication/durability.test.ts",
        "test/controls-publication/import-boundary.test.ts",
        "test/controls-publication/publication-journey.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "Generated candidates only. Complete module-data graph or explicit refusal/recovery. Other workflows, migration and conformance remain not-implemented. No arbitrary target admission.",
    }),
  ),
  ...Object.keys(nativeSourceCommands).map((key) => {
    const operation = key as keyof typeof nativeSourceCommands;
    const arguments_ = nativeSourceCommands[operation];
    return nativeSourceCapability(operation, {
      id: `controls ${operation}`,
      surface: "cli",
      invocation: `node dist/src/cli.js controls ${operation} ${arguments_} --json`,
      usage: [
        `Usage: academic-os controls ${operation} ${arguments_} [--json]`,
      ],
      implementation: "src/controls-publication/command.ts",
    });
  }),
  {
    ...cli("controls prepare-named-placement", [], [], null, [
      "test/controls-publication/native-named-placement-preparation.test.ts",
      "test/controls-publication/native-named-placement-source-metadata.test.ts",
      "test/controls-publication/native-named-placement-paired-writer.test.ts",
    ]),
    invocation: `node dist/src/cli.js controls prepare-named-placement ${namedPlacementCliArguments.prepare} --json`,
    usage: [
      `Usage: academic-os controls prepare-named-placement ${namedPlacementCliArguments.prepare} [--json]`,
    ],
    implementation: "src/controls-publication/command.ts",
    prerequisites: [
      buildPrerequisite,
      "installed named placement signer and native source policy in a private publication catalog",
      "same-owner admitted native copy, isolated generated candidate with a vacant name, and exact historical plan template",
    ],
    reads: [
      "bounded historical packet and exact acceptance template",
      "current native source receipt and sealed representation, signer and policy, and private destination claims",
    ],
    result:
      "Unadmitted signer-bound descriptor and rebound packet for a depth-three file or its complete bounded subtree. Explicit paired preparation requires one sealed quarantine and last-use member and binds all ordinary siblings.",
  },
  {
    ...cli(
      "controls apply-named-placement",
      [
        "owner-private stage, one exclusive generated-candidate subtree, and exact ledger settlement",
      ],
      [],
      "controls prepare-named-placement",
      [
        "test/controls-publication/native-named-placement-preparation.test.ts",
        "test/controls-publication/native-named-placement-paired-writer.test.ts",
      ],
    ),
    invocation: `node dist/src/cli.js controls apply-named-placement ${namedPlacementCliArguments.apply} --json`,
    usage: [
      `Usage: academic-os controls apply-named-placement ${namedPlacementCliArguments.apply} [--json]`,
    ],
    implementation:
      "src/controls-publication/native-named-placement-command.ts",
    prerequisites: [
      buildPrerequisite,
      "exact file or complete subtree preparation and signed approval from the installed host signer",
      "current same-owner native source, exact prior settlement prefix and vacant top-level destination",
      "explicit paired selection and exact signed paired binding for metadata-preserving placement",
    ],
    result:
      "Places the exact owned subtree and settles its typed receipt, or reports a scoped refusal or recoverable pending state.",
  },
  ...(["retry", "inspect"] as const).map((operation) => ({
    ...cli(
      `controls ${operation}-named-placement`,
      operation === "retry"
        ? ["original authorized pending stage or settlement"]
        : [],
      [],
      null,
      [
        "test/controls-publication/native-named-placement-preparation.test.ts",
        "test/controls-publication/native-named-placement-source-metadata.test.ts",
        "test/controls-publication/native-named-placement-paired-writer.test.ts",
      ],
    ),
    invocation: `node dist/src/cli.js controls ${operation}-named-placement ${namedPlacementCliArguments[operation]} --json`,
    usage: [
      `Usage: academic-os controls ${operation}-named-placement ${namedPlacementCliArguments[operation]} [--json]`,
    ],
    implementation:
      "src/controls-publication/native-named-placement-command.ts",
    prerequisites: [
      buildPrerequisite,
      "same owner and exact retained named placement request",
    ],
    result:
      operation === "retry"
        ? "Resumes the original named placement or returns its exact settled receipt. A paired request requires explicit paired selection on retry."
        : "Read-only verification of the current claimed files and retained operations for the exact settlement digest. Source metadata inspection reads the signed member's held native manifest without current file data.",
  })),
  {
    ...cli("module validate", [], [], null, [
      "test/controls/module-data.test.ts",
      "test/controls/module-verification.test.ts",
      "test/controls/decision-scope-cli.test.ts",
      "test/controls/fragment-hash-cli.test.ts",
      "test/controls/native-data-validation.test.ts",
      "test/controls/module-inspect-cli.test.ts",
    ]),
    invocation:
      "node dist/src/cli.js module validate --root <candidate-module-root> --json",
    implementation: "src/commands/module-inspect-command.ts",
    prerequisites: [
      "Node >=24",
      "npm ci && npm run build",
      "complete isolated candidate with a Contract 8 or 9 head and module-data generation schema 2",
    ],
    reads: [
      "safe candidate control bytes; selected byte hashes; closed module graph",
    ],
    result:
      "Structural module data validation or refusal, including verification and learning-records module-data:2. Complete Contract 9 graphs report Context rule applicability. Candidate verification remains unimplemented. Structural validation has no runtime, grading, mathematical correctness or evaluation coverage. Read-only.",
  },
  {
    ...cli("migration records", [], [], null, [
      "test/migration/module-records-cli.test.ts",
    ]),
    invocation:
      "node dist/src/cli.js migration records --root <module-root> [--canonical-definition --source-sha256 <sha256> --identity <file>] --json",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "physical readable Module root",
    ],
    reads: [
      "exact legacy Module controls and candidate path presence",
      "explicit Module identity bytes for canonical Definition preview",
    ],
    result:
      "Read-only JSON conversion preview. Canonical Definition mode binds an exact legacy digest and Module identity to an unadmitted payload, proposed archive locator and unresolved citations.",
  },
  {
    ...cli("migration preview-context", [], [], null, [
      "test/migration/context-preview-cli.test.ts",
    ]),
    invocation:
      "node dist/src/cli.js migration preview-context (--config <private-config> --semester <key> --module <code> [--candidate <file> [--records]] | --archive-input <private-packet> --input-sha256 <digest> --release-sha256 <digest> --acceptance-sha256 <digest> --context-proposal-sha256 <digest>) --json",
    implementation: "src/commands/migration-preview-context-command.ts",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "configured preview requires one Module with readable Context and legacy or selected records",
      "selected Contract 9 authority for --candidate",
      "a validated candidate with complete coverage for --records",
      "archive mode requires exact sealed archive acceptance, retained Context and Definition, detached selected records and independently retained review proposal digest",
    ],
    reads: [
      "Module authority, offering and exact Context bytes",
      "exact private candidate bytes when --candidate is provided",
      "archive mode reads one sealed private packet and checked publication runtime closure",
    ],
    result:
      "Previews exact Context byte spans or validates a typed candidate. With --records, emits a versioned unadmitted record proposal for a complete candidate. Archive mode qualifies the exact reviewed Terms and Decisions against witnessed archive bytes and a detached snapshot. Both paths are read-only.",
  },
  {
    ...cli("migration check-context-transition", [], [], null, [
      "test/migration/context-preview-cli.test.ts",
    ]),
    invocation:
      "node dist/src/cli.js migration check-context-transition --config <private-config> --semester <key> --module <code> --candidate <file> --plan <file> --destination-root <private-module-root> --json",
    implementation: "src/commands/migration-context-transition-command.ts",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "current selected Contract 9 Context proposal",
      "complete canonical graph in an isolated owner-private mode 0700 root outside the configured Drive",
      "versioned plan with the expected head, accepted decision digests, and retained original evidence IDs",
    ],
    reads: [
      "exact selected offering, record digests and Context proposal",
      "destination graph, decision records, historical records and each retained Context byte interval",
    ],
    result:
      "Checks an exact proposed transition and returns its plan digest with unadmitted authority. Performs no publication or writes.",
  },
  {
    ...cli("migration plan-native-artifacts", [], [], null, [
      "test/migration/native-artifact-plan-cli.test.ts",
    ]),
    implementation: "src/commands/migration-plan-native-artifacts-command.ts",
    invocation:
      "node dist/src/cli.js migration plan-native-artifacts --input <private-json> --source-sha256 <digest> --destination-sha256 <digest> --json",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "complete private version 1 or 2 source and destination observations",
      "accepted naming inputs and any version 2 retention decisions",
      "independently retained source and destination observation digests",
    ],
    reads: ["exact private JSON packet only"],
    result:
      "Emits a canonical unadmitted artifact migration plan. Version 2 includes reserved-control archive and exact-path retention dispositions. Exit 2 refuses incomplete, stale or unresolved inputs. Opens only the packet.",
  },
  {
    ...cli("migration project-historical-controllers", [], [], null, [
      "test/migration/historical-controller-projection-cli.test.ts",
      "test/migration/historical-archive-evidence-join-cli.test.ts",
    ]),
    implementation: "src/commands/migration-historical-controllers-command.ts",
    invocation:
      "node dist/src/cli.js migration project-historical-controllers --input <private-json> --input-sha256 <digest> --release-sha256 <digest> --acceptance-sha256 <digest> [--governing-pin-sha256 <digest>] --json",
    prerequisites: [
      "complete built publication runtime with its checked release digest",
      "independently sealed version 2 plan input, archival acceptance record and native source receipt",
      "exact retained Definition, Profile and Curation bytes",
      "joined mode also requires the exact governing shared Preferences pin and archived local-overlay absence",
    ],
    reads: [
      "one private packet and the current publication runtime closure",
      "joined mode also reads the governing seed template",
    ],
    result:
      "Private unadmitted controller projection with exact plan and archive byte bindings. Curation events await source and artifact custody. The optional join binds independently qualified shared Preferences, one combined Evidence control and exact retained-original dependencies to the same archive.",
  },
  {
    ...cli("migration project-historical-preferences", [], [], null, [
      "test/migration/historical-preferences-projection-cli.test.ts",
    ]),
    implementation: "src/commands/migration-historical-preferences-command.ts",
    invocation:
      "node dist/src/cli.js migration project-historical-preferences --input <private-json> --input-sha256 <digest> --release-sha256 <digest> --acceptance-sha256 <digest> --governing-pin-sha256 <digest> --json",
    prerequisites: [
      "checked publication runtime and independently retained release digest",
      "sealed isolated archive plan, acceptance, receipt and shared Preferences pin",
      "independent governing pin SHA-256 and absent local overlay in the accepted archive",
    ],
    reads: [
      "one private packet, current publication runtime closure and governing seed template",
    ],
    result:
      "Private unadmitted Preferences and Evidence controls with SHA-256 versioning and exact retained and shared dependency bindings.",
  },
  {
    ...cli(
      "migration stage-textbook",
      ["private immutable staging bytes, intent and receipt"],
      [],
      "migration records",
      ["test/migration/textbook-stage-cli.test.ts"],
    ),
    invocation:
      "node dist/src/cli.js migration stage-textbook --root <module-root> --stage-dir <private-directory> --source-sha256 <preview-sha256> --candidate-sha256 <preview-sha256> --json",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "ordinary private mode 0700 stage directory outside the Module and repository",
      "local state with reliable SQLite filesystem locking",
      "source and candidate checksums from the compiled conversion preview",
    ],
    reads: [
      "exact Textbook Register source, candidate path presence and staging records",
    ],
    usage: [
      "academic-os migration stage-textbook --root <module-root> --stage-dir <private-directory> --source-sha256 <preview-sha256> --candidate-sha256 <preview-sha256> --json",
    ],
    result:
      "Durable private Textbook Register staging receipt or refusal. No Module writes or activation.",
  },
  {
    ...cli(
      "migration stage-records",
      ["private exact originals, candidates and immutable activation plan"],
      [],
      "migration records",
      ["test/migration/record-activation-cli.test.ts"],
    ),
    invocation:
      "node dist/src/cli.js migration stage-records --config <private-config> --semester <key> --module <code> --json",
    implementation: "src/commands/migration-activate-records-command.ts",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "one exact configured Module; private state outside the Drive mount",
      "reliable SQLite filesystem locking",
    ],
    reads: [
      "coherent legacy control bytes, metadata, optional presence and offering; conflicting authority paths",
    ],
    result:
      "Private immutable plan digest or refusal. Module controls stay untouched; consumer parity and live rollout remain separate.",
  },
  {
    ...cli(
      "migration apply-records",
      [
        "exclusive immutable Module records and first selector; private intent and before/after receipt",
      ],
      [],
      "migration stage-records",
      ["test/migration/record-activation-cli.test.ts"],
    ),
    invocation:
      "node dist/src/cli.js migration apply-records --config <private-config> --semester <key> --module <code> --plan-sha256 <confirmed-digest> --json",
    implementation: "src/commands/migration-activate-records-command.ts",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "exact retained stage and confirmed plan digest",
      "unchanged configured Module sources and optional absence",
      "shared Module mutation owner available",
    ],
    reads: [
      "private original and candidate bytes, plan, fresh Module authorities, metadata and offering",
    ],
    result:
      "Verified first selection, exact repeat or refusal. Existing names and legacy YAML are preserved. This does not establish consumer or provider parity.",
  },
  {
    ...cli(
      "module records retire-yaml",
      [
        "independent durable originals backup; recoverable mounted retirement of four legacy YAML paths; private plan and receipt",
      ],
      [
        "valid selected JSON and byte-exact immutable lineage for every existing YAML",
        "independent canonical backup filesystem",
        "Darwin/Linux with a working C compiler for exclusive mounted moves",
        "shared Module record owner",
      ],
      "module records retire-yaml --stage",
      ["test/migration/retire-module-yaml-cli.test.ts"],
    ),
    riskFlags: [
      "writes-state",
      "academic-content",
      "requires-target-authorization",
    ],
    implementation: "src/commands/module-record-retire-yaml-command.ts",
    invocation:
      "node dist/src/cli.js module records retire-yaml --config <path> --semester <key> --module <code> --backup-root <absolute-directory> --apply --plan-sha256 <staged-digest> --json",
    result:
      "Exact staged YAML originals are backed up independently and moved into mounted recovery. Apply returns current with no recovery artifacts when the staged plan has no legacy YAML. Selected JSON stays unchanged. Changed or unproven lineage refuses.",
  },
  ...["stage", "apply"].map(
    (operation): Capability => ({
      ...cli(
        `module workspace ${operation}`,
        operation === "stage"
          ? ["private immutable workspace plan and missing template candidates"]
          : [
              "exclusive missing learning workspace entries; private intents, identity claims and receipt",
            ],
        ["exact configured selected Module; shared Module mutation owner"],
        operation === "apply" ? "module workspace stage" : null,
        ["test/migration/learning-workspace-cli.test.ts"],
      ),
      implementation: "src/commands/module-workspace-command.ts",
      usage: [
        "Usage: academic-os module workspace <stage|apply> --config <path> --semester <key> --module <code> [--plan-sha256 <digest>] [--json]",
      ],
      invocation: `node dist/src/cli.js module workspace ${operation} --config <path> --semester <key> --module <code>${operation === "apply" ? " --plan-sha256 <confirmed-digest>" : ""} --json`,
      result:
        "Template-only additive completion for an existing selected Module. Preserves existing files, Definition and selector; changed identity or unclaimed interrupted directory refuses. This does not upgrade native schema or activate a contract version.",
    }),
  ),
  ...["preview", "apply"].map(
    (operation): Capability => ({
      ...cli(
        `module records ${operation}`,
        operation === "apply"
          ? [
              "private intent and receipt; immutable candidate and selected record pointer",
            ]
          : [],
        [
          "approved current selector and candidate digests",
          "shared Module mutation owner",
        ],
        operation === "apply" ? "module records preview" : null,
        ["test/migration/selected-record-update-cli.test.ts"],
      ),
      implementation: "src/commands/module-record-update-command.ts",
      usage: [
        `academic-os module records ${operation} --config <path> --semester <key> --module <code> --role <definition|source-map|textbook-register> --candidate <path> --expected-selector-sha256 <digest> --candidate-sha256 <digest> --json`,
      ],
      invocation: `node dist/src/cli.js module records ${operation} --config <path> --semester <key> --module <code> --role <definition|source-map|textbook-register> --candidate <path> --expected-selector-sha256 <digest> --candidate-sha256 <digest> --json`,
      result:
        "Validated one-role selection, exact repeat or refusal. Other selected roles and prior immutable records remain; ordinary Textbook append preserves existing extractions. Task writes use their provider-aware action.",
    }),
  ),
  {
    ...cli("migration read-records", [], [], null, [
      "test/migration/selected-module-records-cli.test.ts",
    ]),
    invocation:
      "node dist/src/cli.js migration read-records --root <module-root> --json",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "physical readable Module root",
    ],
    reads: [
      "authority files and only exact immutable records selected by digest",
    ],
    usage: ["academic-os migration read-records --root <module-root> --json"],
    result:
      "Reports selected records and Source Map unit order, a legacy or canonical authority, or structured refusal.",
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
    reads: [
      "Module authority and exact selected generated controls or immutable records, or a valid legacy Source Map",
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
      "Returns the authoritative Source Map, ordered units and digest. Generated maps include availability and the locations of referenced artifacts.",
  },
  {
    id: "migration inventory",
    surface: "cli",
    invocation:
      "node dist/src/cli.js migration inventory --root <physical-root> --json [--log <private-new-file>]",
    prerequisites: [
      "Node >=24",
      buildPrerequisite,
      "macOS native adapter built with Xcode Command Line Tools",
      "physical quiescent readable root; no dataless entries or external hardlink aliases",
    ],
    reads: [
      "complete raw native membership; regular-file bytes; raw symlink targets; native ACL/xattr payloads and stat metadata",
    ],
    writes: [
      "optional explicit new private log outside source and repository; filesystem access times may advance",
    ],
    riskFlags: ["native-content-read"],
    preview: null,
    implementation: "src/commands/migration-inventory-command.ts",
    tests: [
      "test/migration/native-inventory.test.ts",
      "test/migration/native-inventory-cli.test.ts",
    ],
    status: "supported",
    health: "not-observed",
    result:
      "Versioned two-pass non-atomic observation; observed exits 0, incomplete/refused exits 2. No migration, admission or preservation equality claim. Other platforms explicitly unsupported.",
    options: {
      "--root":
        "Physical root; ancestor symlinks and cross-device entries refuse",
      "--log":
        "New absolute file in an existing private owner directory outside source/repository",
    },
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
    id: "naming plan",
    surface: "cli",
    invocation:
      "node dist/src/cli.js naming plan --input <private-json> --json",
    prerequisites: [
      "Node >=24 with Unicode >=16 normalization",
      buildPrerequisite,
      "schema-valid accepted metadata and complete occupied set",
    ],
    reads: ["private naming request JSON"],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/commands/naming-plan-command.ts",
    tests: [
      "test/naming/resolve-artifact-names.test.ts",
      "test/naming/naming-plan-cli.test.ts",
      "test/naming/unicode-data.test.ts",
    ],
    status: "supported",
    health: "not-observed",
    result:
      "Resolved, unresolved or refused proposal; unresolved/refused exit 2. Admission stays unavailable pending contract 8 activation; no writes.",
  },
  {
    ...cli("module inspect", [], [], null, [
      "test/controls/read-controls.test.ts",
      "test/controls/native-data-validation.test.ts",
      "test/controls/module-inspect-cli.test.ts",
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
    reads: [
      "safe mounted controls, including Contract 8 and 9 heads and immutable canonical references",
    ],
    result:
      "Reports detected control shape, exact selected byte hashes and typed data. Complete Contract 9 graphs report Context rule applicability. Identity-only reads have partial coverage. Refusals exit 2. Read-only.",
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
        "test/controls/module-inspect-cli.test.ts",
        "test/controls-publication/contract9-generated-genesis.test.ts",
      ],
    ),
    result:
      "Mounted audits report complete selected Contract 9 Modules with partial coverage and scoped physical findings. Exit 2 denotes partial coverage alone. Cohorts keep precedence for operational failures, decisions and known deviations. The structural result leaves history, repair planning and nonstructural domain checks unavailable. Legacy and selected four-record audits retain full coverage. Research v4 selects five strict JSON controls through the canonical JSON Definition. Present invalid JSON authority fails closed, and mixed active names report stage or retirement drift. Research v4 audits admit an optional ordinary NTULearn mirror only for a valid declared course and matching project identity. Retained v3 remains readable without an import binding. Structural audit does not prove importer configuration or live completeness.",
  },
  cli(
    "seed",
    [
      "private seed journal/staging",
      "private journal ownership storage with --apply",
      "mounted content with --apply",
    ],
    [
      "approved profile and definition; new Module seed selects canonical JSON records",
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
  cli(
    "repair",
    [
      "private recovery journal",
      "private journal ownership storage with --apply",
      "Google Drive and mounted content with --apply",
    ],
    [
      "approved ID-bound plan; complete inventory; independent byte and Drive recoveries",
      "legacy Module control authority observed in Drive and on the mount",
      "local same-host private state with reliable SQLite filesystem locking",
    ],
    "omit --apply",
    [
      "test/cli/repair-cli.test.ts",
      "test/repair/google-drive-repair-client.test.ts",
      "test/repair/inventory-local-artifacts.test.ts",
      "test/repair/resume-repair.test.ts",
      "test/repair/repair-journal-ownership.test.ts",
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
    "curation migrate",
    [
      "private curation journal with --apply",
      "mounted register content with --apply",
    ],
    [],
    "omit --apply",
    [
      "test/cli/curation-migrate-cli.test.ts",
      "test/cli/curation-completion-cli.test.ts",
      "test/cli/curation-register-ownership-cli.test.ts",
    ],
  ),
  cli(
    "curation rederive",
    [
      "private curation journal with --apply",
      "mounted register content with --apply",
    ],
    [],
    "omit --apply",
    [
      "test/curation/plan-curation-rederivation.test.ts",
      "test/cli/curation-completion-cli.test.ts",
      "test/cli/curation-register-ownership-cli.test.ts",
    ],
  ),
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
  cli("textbooks sweep", ["private shelf review sheet"], [], null, [
    "test/textbooks/plan-shelf-sweep.test.ts",
    "test/cli/textbooks-migrate-cli.test.ts",
  ]),
  cli(
    "textbooks migrate",
    [
      "mounted independent book renames, index proposals and permanent captured originals with --apply",
      "private canonical per-Shelf intent/outcome journal and mutation ownership",
    ],
    [
      "reviewed migration sheet",
      "configured canonical private state root outside Drive; reliable local SQLite locking",
      "actual append requires cc and native exclusive rename, exchange and directory sync on Darwin/Linux",
      "no atomic checksum-conditional movement or protection against arbitrary source/capture/root substitution; partial runs remain fenced",
    ],
    "omit --apply",
    [
      "test/textbooks/open-file-shelf.test.ts",
      "test/textbooks/shelf-preservation-process.test.ts",
      "test/cli/textbooks-preservation-cli.test.ts",
      "test/cli/textbooks-migrate-cli.test.ts",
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
        "test/cli/textbooks-migrate-cli.test.ts",
      ],
    ),
    invocation:
      "node dist/src/cli.js textbooks reconcile --config <private-config> --run <run-id> --json",
  },
  {
    ...cli(
      "routine morning",
      [
        "mounted maintenance content for writable maintenance authorities",
        "private logs, journals, and generated Contract 9 structural observations",
        "GitHub repair issues and protected pull requests for eligible repository repairs",
        "clean primary checkout rollout after verified merge",
        "ordinary expired artifacts removed unless --retain-artifacts",
      ],
      [
        "fully resolved configured cohort selection; empty active Module lists are supported",
        "configured Codex and gh paths; scheduled Google read credentials for writable Task Registers",
        "generated Contract 9 targets require a complete current selection and mounted inventory",
        "bundled rg on the session PATH; supported package metadata or flat installation",
        "canonical docs/agents/safe-drive-testing.md in the repository installation",
        "separately authorized live scope and verified backups",
      ],
      null,
      [
        "test/cli/routine-morning-cli.test.ts",
        "test/routine/codex-module-session.test.ts",
        "test/routine/observe-maintenance-curation.test.ts",
        "test/routine/codex-search-path.test.ts",
        "test/routine/cohort-prelude.test.ts",
        "test/routine/file-routine-artifacts.test.ts",
        "test/routine/maintenance-safety-evidence.test.ts",
        "test/routine/morning-session-prompt.test.ts",
        "test/routine/run-morning-routine.test.ts",
        "test/routine/weekly-review.test.ts",
        "test/routine/weekly-publication-subprocess.test.ts",
        "test/routine/weekly-publication-admission.test.ts",
        "test/routine/gh-morning-issue.test.ts",
        "test/routine/repository-repair.test.ts",
        "test/routine/repository-repair-conclusion.test.ts",
        "test/routine/repository-repair-checkout.test.ts",
        "test/routine/file-weekly-evidence.test.ts",
        "test/routine/gh-weekly-repository-history.test.ts",
      ],
    ),
    options: {
      "--retain-artifacts":
        "Exclusive private run directory and report; skips ordinary retention purge.",
      "--modules-only":
        "Refresh active Module task mirrors only. Write the private scoped report and skip shared shelf writes and repository repair.",
      "--model":
        "gpt-6.1-sol; pair with --reasoning-effort; scoped invocation.",
      "--reasoning-effort":
        "low|medium|high|xhigh|max|ultra; pair with --model.",
    },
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
    "register",
    "install-native-source-policy",
    "retry-native-source-policy",
  ])
    actions.push({
      id: `host deployment ${operation}`,
      surface: "script",
      invocation: `node scripts/deploy-native-source-policy.mjs ${operation} ${operation === "retry-native-source-policy" ? "--request <request-id>" : "--input <absolute-private-json>"}`,
      prerequisites: [
        replayAccountingPrerequisite,
        buildPrerequisite,
        "deliberate trusted host deployment",
        "explicit registered versioned configuration set and available local roots",
      ],
      reads: [
        "actual account and host",
        "fixed physically claimed deployment registration",
        "registered configuration bytes and root ancestry",
        "known local cloud, runtime and repository roots",
        "private enclosure and snapshot ancestry",
      ],
      writes: [
        "host-owned deployment registration, immutable policy generations, selectors, installation receipts and the existing mixed publication ledger",
      ],
      riskFlags: [
        "trusted-host-deployment-only",
        "writes-private-source-read-permission",
      ],
      preview: null,
      implementation: "src/controls-publication/host-deployment-command.ts",
      tests: [
        "test/controls-publication/native-policy.test.ts",
        "test/controls-publication/native-policy-boundary.test.ts",
        "test/controls-publication/replay-capacity.test.ts",
        "test/controls-publication/runtime-consistency.test.ts",
        "test/controls-publication/native-policy-admission.test.ts",
        "test/controls-publication/generated-pending-host.test.ts",
        "test/controls-publication/packaged-policy.test.ts",
        "test/controls-publication/policy-roots.test.ts",
        "test/controls-publication/host-results.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "Establishes registered-deployment coverage and private source read permission.",
    });
  actions.push({
    id: "controls inspect-external-catalog",
    surface: "script",
    invocation:
      "node <enrolled-standalone>/publication.mjs inspect-external-catalog",
    prerequisites: [
      "trusted installer-built publication probe enrollment",
      "canonical separately owned APFS runtime and empty catalog on verified external backing",
    ],
    reads: [
      "installed release inventory",
      "account, backing and catalog metadata",
      "mandatory native exclusions",
    ],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/controls-publication/external-catalog.ts",
    tests: ["test/controls-publication/external-catalog.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Verifies the externally backed empty catalog without opening a gate or granting publication authority.",
  });
  for (const action of [
    "plan-external-catalog-bootstrap",
    "bootstrap-external-catalog",
  ] as const) {
    const planning = action === "plan-external-catalog-bootstrap";
    actions.push({
      id: `controls ${action}`,
      surface: "script",
      invocation: `node <enrolled-standalone>/publication.mjs ${action}`,
      prerequisites: [
        "separate installer-bound external APFS catalog role",
        "preprovisioned private publication ledger, empty namespace and standard SQLite gate",
        ...(planning
          ? []
          : ["exact preview starter and native metadata digests"]),
      ],
      reads: [
        "installed release and mounted backing",
        "standard SQLite gate and physically bound bootstrap scope",
      ],
      writes: planning
        ? []
        : ["exact canonical namespace reservation and claim in pinned ledger"],
      riskFlags: planning ? [] : ["writes-private-catalog-bootstrap"],
      preview: planning ? null : "controls plan-external-catalog-bootstrap",
      implementation: "src/controls-publication/external-catalog-bootstrap.ts",
      tests: ["test/controls-publication/external-catalog.test.ts"],
      status: "supported",
      health: "not-observed",
      result: planning
        ? "Returns the exact starter and native metadata digests under the attested gate."
        : "Settles the fixed two-row prefix and rereads it using ordinary publication replay.",
    });
  }
  for (const action of [
    "plan-enrolled-source-policy",
    "install-enrolled-source-policy",
  ] as const) {
    const planning = action === "plan-enrolled-source-policy";
    actions.push({
      id: `host deployment ${action}`,
      surface: "script",
      invocation: `node <enrolled-standalone>/host-deployment.mjs ${action}`,
      prerequisites: [
        "exact external catalog bootstrap and attested existing SQLite gate",
        "sealed single source-slot recipe and registered Ed25519 approval signer",
        ...(planning ? [] : ["matching fixed policy observation seals"]),
      ],
      reads: [
        "registered private configuration, exclusion and source ancestry",
        "owned catalog starter prefix",
      ],
      writes: planning
        ? []
        : ["fresh ordinary deployment registration and native source policy"],
      riskFlags: planning ? [] : ["writes-private-source-read-permission"],
      preview: planning ? null : "host deployment plan-enrolled-source-policy",
      implementation: "src/controls-publication/enrolled-source-policy.ts",
      tests: [
        "test/controls-publication/native-named-placement-signer.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result: planning
        ? "Measures the exact admitted Bootstrap scope, deployment inputs and one native source slot."
        : "Settles the installed registration, native policy and signer readback under the attested owner.",
    });
  }
  for (const action of [
    "plan-enrolled-native-source",
    "acquire-enrolled-native-source",
    "inspect-enrolled-native-source",
  ] as const) {
    const mutates = action === "acquire-enrolled-native-source";
    actions.push({
      id: `controls ${action}`,
      surface: "script",
      invocation: `node <enrolled-standalone>/publication.mjs ${action}`,
      prerequisites: [
        "separate installed native acquisition role",
        "fixed private source slot, active registration and exact held policy ledger",
        ...(mutates ? ["matching read-only native representation seal"] : []),
      ],
      reads: [
        "attested owner, prior ledger and exact native source representation",
      ],
      writes: mutates
        ? ["one ordinary native acquisition under the pinned catalog"]
        : [],
      riskFlags: mutates ? ["writes-private-native-source-copy"] : [],
      preview: mutates ? "controls plan-enrolled-native-source" : null,
      implementation: "src/controls-publication/enrolled-native-plan.ts",
      tests: ["test/controls-publication/native-source.test.ts"],
      status: "supported",
      health: "not-observed",
      result:
        "Uses the ordinary bounded native source service with an installer-fixed request.",
    });
  }
  for (const action of [
    "plan-enrolled-generated-candidate",
    "create-enrolled-generated-candidate",
    "inspect-enrolled-generated-candidate",
  ] as const) {
    const mutates = action === "create-enrolled-generated-candidate";
    actions.push({
      id: `controls ${action}`,
      surface: "script",
      invocation: `node <enrolled-standalone>/publication.mjs ${action}`,
      prerequisites: [
        "separate installed generated candidate role",
        "attested external catalog and exact admitted source and ledger prefix",
        "fixed generated identity and request",
      ],
      reads: ["held native source receipt and physical candidate claims"],
      writes: mutates
        ? ["one empty generated candidate and its ordinary ownership records"]
        : [],
      riskFlags: mutates ? ["writes-private-generated-scaffold"] : [],
      preview: mutates ? "controls plan-enrolled-generated-candidate" : null,
      implementation:
        "src/controls-publication/enrolled-generated-candidate.ts",
      tests: ["test/controls-publication/external-catalog.test.ts"],
      status: "supported",
      health: "not-observed",
      result: "Uses ordinary generated genesis under the enrolled owner.",
    });
  }
  for (const action of [
    "prepare-enrolled-named-placement",
    "apply-enrolled-named-placement",
    "retry-enrolled-named-placement",
    "inspect-enrolled-named-placement",
  ] as const) {
    const mutates = action.startsWith("apply-") || action.startsWith("retry-");
    actions.push({
      id: `controls ${action}`,
      surface: "script",
      invocation: `node <enrolled-standalone>/publication.mjs ${action} --group <1-6>`,
      prerequisites: [
        "separate installed named placement role with ordered groups",
        "exact admitted source, vacant or owned destination, and held ledger prefix",
        ...(mutates ? ["matching signer-bound approval for this group"] : []),
      ],
      reads: [
        "pinned accepted plan, source custody, physical claims, and exact group settlement",
      ],
      writes: mutates
        ? ["one staged and exclusively promoted private placement group"]
        : [],
      riskFlags: mutates ? ["writes-private-named-placements"] : [],
      preview: mutates ? "controls prepare-enrolled-named-placement" : null,
      implementation: "src/controls-publication/enrolled-named-placement.ts",
      tests: [
        "test/controls-publication/external-catalog.test.ts",
        "test/controls-publication/native-named-placement-preparation.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "Prepares, streams, resumes, or reads back the exact enrolled source and destination group under the ordinary owner.",
    });
  }
  for (const action of [
    "inspect-enrolled-contract9-generation",
    "publish-enrolled-contract9-generation",
  ] as const) {
    const mutates = action.startsWith("publish-");
    actions.push({
      id: `controls ${action}`,
      surface: "script",
      invocation: `node <enrolled-standalone>/publication.mjs ${action}`,
      prerequisites: [
        "separate installed publication role with a fixed Contract 9 V4 bundle",
        "registered catalog, admitted candidate and exact settlement prefix",
      ],
      reads: ["pinned generation bundle, selected head and owned ledger"],
      writes: mutates
        ? ["initial private Contract 9 generation and receipt"]
        : [],
      riskFlags: mutates ? ["writes-private-generated-controls"] : [],
      preview: mutates
        ? "controls inspect-enrolled-contract9-generation"
        : null,
      implementation:
        "src/controls-publication/enrolled-generated-publication.ts",
      tests: ["test/controls-publication/contract9-generated-genesis.test.ts"],
      status: "supported",
      health: "not-observed",
      result:
        "Publishes or inspects the fixed initial generation using the ordinary publication owner.",
    });
  }
  for (const action of [
    "compile-enrolled-verification",
    "run-enrolled-verification",
  ] as const) {
    const runsChecks = action.startsWith("run-");
    actions.push({
      id: `controls ${action}`,
      surface: "script",
      invocation: `node <enrolled-standalone>/publication.mjs ${action} --input <packet>`,
      prerequisites: [
        "separate installed Verification role bound to the selected generation",
        "exact registered catalog and private Verification evidence owner",
      ],
      reads: [
        "current selected controls, physical placement custody and exact Verification release",
      ],
      writes: runsChecks ? ["owned private Verification run evidence"] : [],
      riskFlags: runsChecks ? ["writes-verification-evidence"] : [],
      preview: runsChecks ? "controls compile-enrolled-verification" : null,
      implementation: "src/commands/module-verification-enrolled-entry.ts",
      tests: [
        "test/controls-publication/external-catalog.test.ts",
        "test/controls-publication/verification-acquired-run.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "Qualifies the fixed selection through a read-only catalog and compiles or runs its Verification kit.",
    });
  }
  actions.push({
    id: "controls publication standalone",
    surface: "script",
    invocation:
      "npm run controls-publication:standalone -- <absolute-output-directory>",
    prerequisites: [
      "npm ci && npm run build",
      "unchanged built source bindings",
      "production native addon on supported Darwin",
    ],
    reads: [
      "built release manifest",
      "shared source and production native artifact",
    ],
    writes: ["standalone package under the explicit output directory"],
    riskFlags: ["writes-release-artifact"],
    preview: null,
    implementation: "scripts/build-control-publication-standalone.mjs",
    tests: [
      "test/controls-publication/standalone-package.test.ts",
      "test/controls-publication/publication-journey.test.ts",
      "test/controls-publication/packaged-policy.test.ts",
    ],
    status: "supported",
    health: "not-observed",
    result:
      "Standalone CLI with the host release identity and production addon. Package creation loads no publication authority or Module target.",
  });
  for (const tool of createPublicationTools()) {
    const nativeOperation =
      nativeSourceTools[tool.name as keyof typeof nativeSourceTools];
    if (nativeOperation) {
      actions.push(
        nativeSourceCapability(nativeOperation, {
          id: tool.name,
          surface: "mcp",
          invocation: `tools/call ${tool.name}`,
          implementation: "src/controls-publication/tools.ts",
        }),
      );
      continue;
    }
    actions.push({
      id: tool.name,
      surface: "mcp",
      invocation: `tools/call ${tool.name}`,
      prerequisites: [
        "supported Darwin host and private local account anchor",
        replayAccountingPrerequisite,
        "generated candidate admission for publication and inspection",
      ],
      reads: [
        "schema-validated exact publication bytes",
        "owned catalog and current physical identities",
      ],
      writes:
        tool.name === "controls_inspect_candidate"
          ? []
          : ["private generated candidate publication data and ledger"],
      riskFlags: ["generated-candidates-only"],
      preview: null,
      implementation: "src/controls-publication/tools.ts",
      tests: [
        "test/controls-publication/publication-journey.test.ts",
        "test/controls-publication/publication-schema.test.ts",
        "test/controls-publication/capacity.test.ts",
        "test/controls-publication/replay-capacity.test.ts",
        "test/controls-publication/native.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result:
        "MCP content text contains the strict generated result schema; isError marks refusal or recovery. Complete graph and immutable evidence or explicit refusal/recovery. No historical or live target admission.",
    });
  }
  actions.push({
    id: "module_verification_compile",
    surface: "mcp",
    invocation: "tools/call module_verification_compile",
    prerequisites: moduleVerificationPrerequisites,
    reads: [
      "supplied synthetic snapshot and fixed installed release and manifest",
    ],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/module-verification/compile-tool.ts",
    tests: moduleVerificationTests,
    status: "supported",
    health: "not-observed",
    result:
      "structuredContent and JSON text in content carry the same kit or refusal as CLI compilation. isError marks a refusal. Registered where the fixture authority is installed.",
  });
  actions.push({
    id: "module_verification_run",
    surface: "mcp",
    invocation: "tools/call module_verification_run",
    prerequisites: moduleVerificationRunPrerequisites,
    reads: [
      "exact snapshot, compiled kit, installed run owner and tool recipe",
    ],
    writes: moduleVerificationRunEffects,
    riskFlags: ["writes-state"],
    preview: null,
    implementation: "src/module-verification/run-tool.ts",
    tests: moduleVerificationTests,
    status: "supported",
    health: "not-observed",
    result:
      "structuredContent and JSON text in content carry the same check and proof protocol as the CLI. isError marks failed or unmet checks, a refusal, an interruption, or proof requiring local retrieval. Registered where the fixture and run owner are installed.",
  });
  for (const action of moduleActivityActions) {
    const tool = createModuleActivityTools().find(
      (tool) => tool.name === action.mcp,
    );
    if (!tool) throw new Error("Missing Module activity action handler.");
    actions.push({
      id: action.mcp,
      surface: "mcp",
      invocation: `tools/call ${action.mcp}`,
      prerequisites: [...action.prerequisites],
      reads: ["exact selected or retained Module control bytes"],
      writes: [...action.effects],
      riskFlags: action.id.endsWith("close")
        ? ["generated-candidates-only", "writes-state"]
        : [],
      preview: null,
      implementation: "src/module-activity/actions.ts",
      tests: [
        "test/module-activity/module-activity.test.ts",
        "test/module-activity/journey.test.ts",
      ],
      status: "supported",
      health: "not-observed",
      result: `${action.output} with actual outputSchema, validated structuredContent and explicit refusal or recovery.`,
    });
  }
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
    id: "naming_plan",
    surface: "mcp",
    invocation: "MCP tools/call naming_plan",
    prerequisites: [
      "configured Operations server",
      "schema-valid accepted naming JSON and complete occupied set",
    ],
    reads: ["request JSON supplied by caller"],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/operations/naming-tools.ts",
    tests: ["test/naming/naming-mcp.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Same complete-set proposal as naming plan; unresolved/refused are isError results. Admission stays unavailable pending contract 8 activation.",
  });
  actions.push({
    id: "module_read_records",
    surface: "mcp",
    invocation: "MCP tools/call module_read_records",
    prerequisites: [
      "configured Operations server; Tailnet reachability; exact Module target",
    ],
    reads: ["Module authority files and exact selected immutable records"],
    writes: [],
    riskFlags: [],
    preview: null,
    implementation: "src/operations/module-records-tool.ts",
    tests: ["test/migration/selected-module-records-cli.test.ts"],
    status: "supported",
    health: "not-observed",
    result:
      "Same authority, digests and Source Map order as migration read-records. Refusals return isError.",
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
        ...(["publication", "publication-formal", "full", "tests"].includes(
          profile,
        )
          ? [replayAccountingPrerequisite]
          : []),
        ...(profile === "full" ||
        profile === "templates" ||
        profile === "coverage"
          ? ["TeX Live and Poppler for rendered artifact checks"]
          : []),
        ...(["formal", "publication-formal", "full"].includes(profile)
          ? [
              "Java 21 via JAVA or PATH; pinned TLC download or TLA2TOOLS_JAR",
              "clean committed checkout; covered-source hashes match the checked-in formal binding",
            ]
          : []),
        ...(profile === "publication-formal"
          ? [
              "Darwin; Apple clang and current Node N-API headers; private local fixture evidence parent",
              "follow .agents/skills/control-publication/SKILL.md",
            ]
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
        ...(["coverage", "full", "formal", "publication-formal"].includes(
          profile,
        )
          ? ["test/capabilities/workflow-checks.test.ts"]
          : []),
      ],
      status: "supported",
      health: "not-observed",
      result:
        profile === "publication-formal"
          ? "Local bounded publication and native admission models with expected abstract counterexamples, guarded compiled fault schedules and exact byte readbacks. Native account and filesystem behavior remain runtime premises."
          : profile === "formal"
            ? "Local source-bound guarded seed, journal, repair and curation execution. Bounded models require expected counterexamples. Compiled schedules check contention, interruption, refusal and exact readback. Same-host canonical-state assumptions apply."
            : profile === "coverage"
              ? "Local exact Module and Research rule evidence from compiled recorder suites plus current formal source bindings."
              : "Local per-check exit, duration, bounded output count/hash; full includes all compiled tests, privacy checks and guarded seed ownership verification.",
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
