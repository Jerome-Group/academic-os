import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, sep } from "node:path";

export const CHECK_PROFILE_TIMEOUT_MS = 900_000;
const DEFAULT_PROCESS_TIMEOUT_MS = 480_000;
const DISCOVERY_WORKFLOW_TIMEOUT_MS = 1_500_000;
const DISCOVERY_TEST_CONCURRENCY = 6;
const DEFAULT_DIAGNOSTIC_BYTES = 16 * 1024;
const PRIVATE_FULL_DIAGNOSTIC_BYTES = 512 * 1024;

export const checkProfiles = {
  fast: [
    "format:check",
    "lint",
    "build",
    "cheatsheet-runtime:check",
    "learn-runtime:check",
    "controls:check",
    "config:check",
  ],
  tests: ["test"],
  privacy: ["privacy:check"],
  templates: ["templates:check"],
  coverage: ["rule-evidence:check"],
  formal: ["seed-ownership:check"],
  publication: ["controls-publication:check"],
  "module-activity": ["module-activity:check"],
  "publication-formal": ["control-publication:check"],
  full: [
    "controls:check",
    "config:check",
    "format:check",
    "lint",
    "cheatsheet-runtime:check",
    "learn-runtime:check",
    "rule-coverage:check",
    "templates:check",
    "seed-ownership:check",
  ],
} as const;
export type CheckProfile = keyof typeof checkProfiles;

const syntheticCheatsheetAction = "synthetic cheatsheet journey";
function fullStageTimeoutMs(action: string): number {
  return action === "rule-coverage:check" || action === "seed-ownership:check"
    ? 3 * CHECK_PROFILE_TIMEOUT_MS
    : DEFAULT_PROCESS_TIMEOUT_MS;
}

export const FULL_CHECK_PROFILE_TIMEOUT_MS = checkProfiles.full.reduce(
  (total, script) => total + fullStageTimeoutMs(script),
  fullStageTimeoutMs(syntheticCheatsheetAction),
);

const checkProfileTimeouts: Partial<Record<CheckProfile, number>> = {
  formal: fullStageTimeoutMs("seed-ownership:check"),
  "publication-formal": 4 * CHECK_PROFILE_TIMEOUT_MS,
};

export interface ProcessEvidence {
  action: string;
  outcome: "passed" | "failed" | "timed-out" | "unavailable";
  exitCode: number | null;
  durationMs: number;
  outputBytes: number;
  outputSha256: string;
  privateDiagnosticsSha256?: string;
}

type ProcessDiagnostics = {
  stdout: string;
  stderr: string;
  truncated: boolean;
};

const diagnostics = new WeakMap<object, ProcessDiagnostics>();

export function digestProcessDiagnostics(captured: ProcessDiagnostics): string {
  return createHash("sha256")
    .update(
      JSON.stringify([captured.stdout, captured.stderr, captured.truncated]),
    )
    .digest("hex");
}
export function privateProcessDiagnostics(value: unknown): object | undefined {
  return typeof value === "object" && value !== null
    ? diagnostics.get(value)
    : undefined;
}

export async function observeProcess(input: {
  action: string;
  executable: string;
  arguments: string[];
  cwd?: string;
  timeoutMs?: number;
  diagnosticBytes?: number;
}): Promise<ProcessEvidence> {
  const started = performance.now();
  return await new Promise((resolve) => {
    const child = spawn(input.executable, input.arguments, {
      ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
      env: { ...process.env, NODE_OPTIONS: "" },
    });
    const hash = createHash("sha256");
    let outputBytes = 0;
    let timedOut = false;
    let unavailable = false;
    const limit = input.diagnosticBytes ?? DEFAULT_DIAGNOSTIC_BYTES;
    const streams = { stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) };
    let truncated = false;
    for (const [name, stream] of [
      ["stdout", child.stdout],
      ["stderr", child.stderr],
    ] as const)
      stream.on("data", (chunk: Buffer) => {
        hash.update(chunk);
        outputBytes += chunk.length;
        const previous = streams[name];
        const length = previous.length + chunk.length;
        if (length > limit) truncated = true;
        streams[name] = Buffer.concat([
          previous.subarray(Math.max(0, length - limit)),
          chunk.subarray(Math.max(0, chunk.length - limit)),
        ]);
      });
    const timeout = setTimeout(() => {
      timedOut = true;
      if (process.platform !== "win32" && child.pid !== undefined) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
      } else child.kill("SIGKILL");
    }, input.timeoutMs ?? DEFAULT_PROCESS_TIMEOUT_MS);
    child.on("error", () => {
      unavailable = true;
    });
    child.on("close", (exitCode) => {
      clearTimeout(timeout);
      const captured = {
        stdout: streams.stdout.toString("utf8"),
        stderr: streams.stderr.toString("utf8"),
        truncated,
      };
      const evidence: ProcessEvidence = {
        action: input.action,
        outcome: unavailable
          ? "unavailable"
          : timedOut
            ? "timed-out"
            : exitCode === 0
              ? "passed"
              : "failed",
        exitCode,
        durationMs: Math.round(performance.now() - started),
        outputBytes,
        outputSha256: hash.digest("hex"),
        ...(input.diagnosticBytes === undefined
          ? {}
          : { privateDiagnosticsSha256: digestProcessDiagnostics(captured) }),
      };
      diagnostics.set(evidence, captured);
      resolve(evidence);
    });
  });
}

export async function runChecks(
  profile: CheckProfile,
  root: string,
  retainPrivateLog = false,
): Promise<ProcessEvidence[]> {
  const results: ProcessEvidence[] = [];
  const started = performance.now();
  const profileTimeoutMs =
    checkProfileTimeouts[profile] ?? CHECK_PROFILE_TIMEOUT_MS;
  const stageTimeoutMs = (action: string) =>
    profile === "full"
      ? fullStageTimeoutMs(action)
      : Math.max(1, profileTimeoutMs - (performance.now() - started));
  const diagnosticsOptions =
    profile === "full" && retainPrivateLog
      ? { diagnosticBytes: PRIVATE_FULL_DIAGNOSTIC_BYTES }
      : {};
  for (const script of checkProfiles[profile])
    results.push(
      await observeProcess({
        action: `npm run ${script}`,
        executable: "npm",
        arguments: ["run", script],
        cwd: root,
        timeoutMs: stageTimeoutMs(script),
        ...diagnosticsOptions,
      }),
    );
  if (profile === "templates" || profile === "full")
    results.push(
      await observeProcess({
        action: syntheticCheatsheetAction,
        executable: process.execPath,
        arguments: ["scripts/synthetic-cheatsheet-journey.mjs"],
        cwd: root,
        timeoutMs: stageTimeoutMs(syntheticCheatsheetAction),
        ...diagnosticsOptions,
      }),
    );
  return results;
}

const controlsPublicationArea = "controls-publication";

const workflowTests = {
  "module-activity": {
    areas: ["module-activity"],
    cli: /^$/u,
  },
  "module-verification": {
    areas: ["module-verification"],
    cli: /^$/u,
  },
  discovery: {
    areas: [
      "capabilities",
      "commands",
      "privacy",
      "support",
      "controls",
      controlsPublicationArea,
      "config",
      "naming",
      "migration",
    ],
    cli: /^(argument-safety|offering-readiness-cli)\.test\.js$/u,
  },
  imports: {
    areas: ["imports"],
    cli: /^imports-(status|preflight)-cli\.test\.js$/u,
  },
  recovery: {
    areas: ["mounted", "repair", "seed", "pinned", "drive", "observation"],
    cli: /^(audit|cohort-audit|research-project|pinned-refresh|repair|seed|journal-ownership)-cli\.test\.js$/u,
  },
  services: {
    areas: ["calendar", "tasks", "operations", "launchd"],
    cli: /^(calendar-.+|tasks-.+|research-tasks)-cli\.test\.js$/u,
  },
  teaching: {
    areas: [
      "learning-materials",
      "skills",
      "cheatsheet",
      "conformance",
      "seed-templates",
    ],
    cli: /^learning-(materials|exercise)-cli\.test\.js$/u,
  },
  maintenance: {
    areas: ["routine", "textbooks", "curation"],
    cli: /^(routine-.+|textbooks-.+|curation-.+)-cli\.test\.js$/u,
  },
};

export const verificationWorkflows = Object.keys(workflowTests);

export async function workflowTestFiles(
  root: string,
  workflow: string,
): Promise<string[]> {
  const selected = Object.entries(workflowTests).find(
    ([name]) => name === workflow,
  )?.[1];
  if (selected === undefined) throw new Error("Unknown verification workflow.");
  const files: string[] = [];
  for (const area of selected.areas) {
    const path = join(root, "dist/test", area);
    for (const file of await readdir(path, { recursive: true }))
      if (file.endsWith(".test.js")) files.push(join(path, file));
  }
  for (const file of await readdir(join(root, "dist/test/cli")))
    if (selected.cli.test(file)) files.push(join(root, "dist/test/cli", file));
  return [...new Set(files)].sort();
}

export async function runWorkflowChecks(
  root: string,
  workflow: string,
): Promise<ProcessEvidence[]> {
  const files = await workflowTestFiles(root, workflow);
  const stages =
    workflow === "discovery"
      ? discoveryStages(root, files)
      : [{ name: workflow, files }];
  const deadline =
    workflow === "discovery"
      ? performance.now() + DISCOVERY_WORKFLOW_TIMEOUT_MS
      : undefined;
  // Recovery includes the complete mounted seed and subprocess barriers.
  const recoveryTimeoutMs = workflow === "recovery" ? 20 * 60_000 : undefined;
  const concurrency =
    workflow === "discovery"
      ? Math.min(availableParallelism(), DISCOVERY_TEST_CONCURRENCY)
      : 4;
  const results: ProcessEvidence[] = [];
  for (const stage of stages) {
    const action = `synthetic workflow ${stage.name}`;
    const timeoutMs =
      deadline === undefined
        ? recoveryTimeoutMs
        : Math.floor(deadline - performance.now());
    if (timeoutMs !== undefined && timeoutMs <= 0) {
      results.push(discoveryBudgetExpired(action));
      continue;
    }
    results.push(
      await observeProcess({
        action,
        executable: process.execPath,
        arguments: [
          "--test",
          "--test-reporter",
          new URL("./workflow-test-reporter.js", import.meta.url).href,
          `--test-concurrency=${concurrency}`,
          ...stage.files,
        ],
        cwd: root,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      }),
    );
  }
  if (workflow === "teaching")
    results.push(
      await observeProcess({
        action: "synthetic cheatsheet journey",
        executable: process.execPath,
        arguments: ["scripts/synthetic-cheatsheet-journey.mjs"],
        cwd: root,
      }),
    );
  return results;
}

function discoveryBudgetExpired(action: string): ProcessEvidence {
  const result: ProcessEvidence = {
    action,
    outcome: "timed-out",
    exitCode: null,
    durationMs: 0,
    outputBytes: 0,
    outputSha256: createHash("sha256").digest("hex"),
  };
  diagnostics.set(result, {
    stdout: "",
    stderr: "Stage not started because the Discovery budget expired.",
    truncated: false,
  });
  return result;
}

function discoveryStages(root: string, files: string[]) {
  const publicationDirectory = `${join(root, "dist/test", controlsPublicationArea)}${sep}`;
  const { core, publication } = Object.groupBy(files, (file) =>
    file.startsWith(publicationDirectory) ? "publication" : "core",
  );
  if (core === undefined || publication === undefined)
    throw new Error("Discovery requires compiled core and publication tests.");
  return [
    { name: "discovery core", files: core },
    { name: "discovery controls-publication", files: publication },
  ];
}
