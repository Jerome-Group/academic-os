import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { createJourneyEvidenceRoot } from "./teaching-journey-evidence.js";

export const CHECK_PROFILE_TIMEOUT_MS = 900_000;
const DEFAULT_PROCESS_TIMEOUT_MS = 480_000;
const DEFAULT_DIAGNOSTIC_BYTES = 16 * 1024;
const PRIVATE_LOG_BYTES = 512 * 1024;

export const checkProfiles = {
  fast: [
    "format:check",
    "lint",
    "cheatsheet-runtime:check",
    "learn-runtime:check",
    "config:check",
  ],
  tests: ["test"],
  privacy: ["privacy:check"],
  templates: ["templates:check"],
  coverage: ["rule-coverage:check"],
  full: [
    "config:check",
    "format:check",
    "lint",
    "cheatsheet-runtime:check",
    "learn-runtime:check",
    "test",
    "templates:check",
  ],
} as const;
export type CheckProfile = keyof typeof checkProfiles;

const syntheticCheatsheetAction = "synthetic cheatsheet journey";
function fullStageTimeoutMs(action: string): number {
  return action === "test"
    ? 3 * CHECK_PROFILE_TIMEOUT_MS
    : DEFAULT_PROCESS_TIMEOUT_MS;
}

export const FULL_CHECK_PROFILE_TIMEOUT_MS = checkProfiles.full.reduce(
  (total, script) => total + fullStageTimeoutMs(script),
  0,
);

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
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  diagnosticBytes?: number;
}): Promise<ProcessEvidence> {
  const started = performance.now();
  return await new Promise((resolve) => {
    const child = spawn(input.executable, input.arguments, {
      ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
      env: { ...process.env, ...input.env, NODE_OPTIONS: "" },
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
  const profileTimeoutMs = CHECK_PROFILE_TIMEOUT_MS;
  const stageTimeoutMs = (action: string) =>
    profile === "full"
      ? fullStageTimeoutMs(action)
      : Math.max(1, profileTimeoutMs - (performance.now() - started));
  const diagnosticsOptions =
    profile === "full" && retainPrivateLog
      ? { diagnosticBytes: PRIVATE_LOG_BYTES }
      : {};
  for (const script of checkProfiles[profile])
    results.push(
      await observeProcess({
        action: `npm run ${script}`,
        executable: "npm",
        // These two standalone commands build in npm pre-hooks. This process
        // already runs from the compiled checkout under test.
        arguments:
          script === "rule-coverage:check" || script === "test"
            ? ["run", "--ignore-scripts", script]
            : ["run", script],
        cwd: root,
        timeoutMs: stageTimeoutMs(script),
        ...(script === "test" || script === "rule-coverage:check"
          ? {
              env: {
                ACADEMIC_OS_REQUIRE_TEST_TEX: profile === "tests" ? "" : "1",
              },
            }
          : {}),
        ...diagnosticsOptions,
      }),
    );
  if (profile === "templates")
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

const workflowTests = {
  discovery: {
    areas: [
      "capabilities",
      "commands",
      "privacy",
      "support",
      "config",
      "verification",
    ],
    cli: /^(argument-safety|offering-readiness-cli|module-inspect-cli)\.test\.js$/u,
  },
  imports: {
    areas: ["imports", "curation"],
    cli: /^(imports-(status|preflight|file|register)|module-profile|research-filing)-cli\.test\.js$/u,
  },
  recovery: {
    areas: ["mounted", "seed", "pinned", "drive", "observation"],
    cli: /^(audit|cohort-audit|research-project|pinned-refresh|seed|journal-ownership)-cli\.test\.js$/u,
  },
  services: {
    areas: ["calendar", "tasks", "operations", "launchd", "finish"],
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
    areas: ["routine", "textbooks", "papers", "dashboard"],
    cli: /^(routine-.+|textbooks-.+)-cli\.test\.js$/u,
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
  retainPrivateLog = false,
): Promise<ProcessEvidence[]> {
  const files = await workflowTestFiles(root, workflow);
  if (files.length === 0) return [];
  const teaching = workflow === "teaching";
  const options = retainPrivateLog
    ? { diagnosticBytes: PRIVATE_LOG_BYTES }
    : {};
  return [
    await observeProcess({
      ...options,
      action: `synthetic workflow ${workflow}`,
      env: {
        ACADEMIC_OS_REQUIRE_TEST_TEX: teaching ? "1" : "",
        ACADEMIC_OS_TEST_JOURNEY_ROOT: teaching
          ? await createJourneyEvidenceRoot()
          : "",
        ACADEMIC_OS_TEST_RECORDER_ONLY: "",
      },
      executable: process.execPath,
      arguments: [
        "--test",
        "--test-reporter",
        new URL("./workflow-test-reporter.js", import.meta.url).href,
        "--test-concurrency=2",
        ...files,
      ],
      cwd: root,
    }),
  ];
}
