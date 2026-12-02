import { lstat, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  cheatsheetExecutables,
  findCheatsheetExecutable,
} from "../cheatsheet/toolchain.js";
import { parseArgumentTokens } from "../commands/argument-tokens.js";
import { loadLocalConfig, resolveRoutineConfig } from "../config/index.js";
import { OperationalError } from "../mounted/index.js";
import { inspectRoutineExecutables } from "../routine/index.js";
import { type Capability, capabilityIndex } from "./catalog.js";
import {
  type CheckProfile,
  checkProfiles,
  observeProcess,
  privateProcessDiagnostics,
  runChecks,
  runWorkflowChecks,
  verificationWorkflows,
} from "./checks.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const usage = `Usage: academic-os capabilities index|health|check|verify [index: --action <exact-id>] [health: --config <private-config>] [--profile ${Object.keys(checkProfiles).join("|")}] [--workflow ${verificationWorkflows.join("|")}] [--log <private-new-file>] [--json]`;

async function indexActions(actions: Capability[]) {
  const sourceReads = new Map<string, Promise<string>>();
  return Promise.all(
    actions.map(async (action) => ({
      ...action,
      usage: await usageForAction(action, sourceReads),
      verification: {
        status: action.tests.length > 0 ? "mapped" : "untested",
        evidence: action.tests,
        scope: "mapping only; run checks for current evidence",
      },
    })),
  );
}

async function usageForAction(
  action: Capability,
  sourceReads: Map<string, Promise<string>>,
): Promise<string[]> {
  if (action.usage !== undefined) return action.usage;
  if (action.id.startsWith("capabilities ")) return [usage];
  const sourcePath = resolve(root, action.implementation);
  if (action.id.startsWith("schedule "))
    return [
      `Usage: node ${sourcePath} --config <absolute-path> [--dry-run]\n       node ${sourcePath} --remove`,
    ];
  let sourceRead = sourceReads.get(sourcePath);
  if (sourceRead === undefined) {
    sourceRead = readFile(sourcePath, "utf8");
    sourceReads.set(sourcePath, sourceRead);
  }
  const source = await sourceRead;
  return [...source.matchAll(/Usage:[^"`\n]+| {2}cheatsheet-tool [^`\n]+/g)]
    .map((match) => match[0])
    .filter(
      (line) =>
        (!action.id.startsWith("tasks ") ||
          line.includes(`academic-os ${action.id} `)) &&
        (!action.id.startsWith("module ") ||
          line.includes(`academic-os ${action.id} `)) &&
        (!action.id.startsWith("cheatsheet ") ||
          line.includes(
            `cheatsheet-tool ${action.id.slice("cheatsheet ".length)}`,
          )),
    );
}

export async function runCapabilitiesCommand(
  arguments_: string[],
): Promise<void> {
  const operation = arguments_[1];
  if (!["index", "health", "check", "verify"].includes(operation ?? ""))
    throw new OperationalError("invalid-arguments", usage);
  const { values } = parseArgumentTokens({
    arguments: [operation ?? "", ...arguments_.slice(2)],
    command: operation ?? "",
    valueFlags: ["--profile", "--workflow", "--log", "--config", "--action"],
    booleanFlags: ["--json"],
    usage,
  });
  if (
    (operation !== "index" && values.has("--action")) ||
    (operation !== "check" && values.has("--profile")) ||
    (operation !== "verify" && values.has("--workflow")) ||
    (operation !== "health" && values.has("--config"))
  )
    throw new OperationalError("invalid-arguments", usage);
  const log = values.get("--log");
  const excludedLogRoots: string[] = [];
  if (log !== undefined) await validateLogDestination(log);
  let result: object;
  if (operation === "index") {
    const index = capabilityIndex();
    const actionId = values.get("--action");
    const actions =
      actionId === undefined
        ? index.actions
        : index.actions.filter(({ id }) => id === actionId);
    if (actionId !== undefined && actions.length === 0)
      throw new OperationalError(
        "invalid-arguments",
        "Unknown action ID. Read capabilities index --json for exact IDs.",
      );
    result = {
      ...index,
      actions: await indexActions(actions),
      profiles: checkProfiles,
      workflows: verificationWorkflows,
      exitCodes: {
        capabilities: {
          0: "success",
          1: "observed check failure",
          2: "invalid invocation or unavailable operation",
        },
      },
    };
  } else if (operation === "health") {
    let configuredExecutables: object | undefined;
    const configPath = values.get("--config");
    if (configPath !== undefined) {
      const config = await loadLocalConfig(configPath);
      configuredExecutables = {
        tools: await inspectRoutineExecutables(resolveRoutineConfig(config)),
        scope:
          "configured executable filesystem access only; scheduler recovery unverified",
      };
      if (typeof config.driveMount === "string") {
        excludedLogRoots.push(config.driveMount);
        if (log !== undefined)
          await validateLogDestination(log, excludedLogRoots);
      }
    }
    const tools = await Promise.all(
      [
        "node",
        "npm",
        "java",
        "codex",
        "gh",
        "latexmk",
        "kpsewhich",
        "pdfinfo",
        "pdffonts",
        "pdftotext",
        "pdftoppm",
        "pdftohtml",
      ].map((executable) =>
        observeProcess({
          action: executable,
          executable:
            executable === "java"
              ? (process.env.JAVA ?? "java")
              : cheatsheetExecutables.some((name) => name === executable)
                ? (findCheatsheetExecutable(executable) ?? executable)
                : executable,
          arguments:
            executable === "latexmk"
              ? ["-norc", "--version"]
              : [
                  executable === "java"
                    ? "-version"
                    : executable.startsWith("pdf")
                      ? "-v"
                      : "--version",
                ],
          timeoutMs: 3000,
        }),
      ),
    );
    const nativeCompiler =
      process.platform === "darwin"
        ? await observeProcess({
            action: "native-inventory-compiler",
            executable: "/usr/bin/xcrun",
            arguments: ["clang", "--version"],
            timeoutMs: 3000,
          })
        : undefined;
    if (nativeCompiler !== undefined) tools.push(nativeCompiler);
    result = {
      schemaVersion: 1,
      outcome: "observed",
      tools,
      nativeInventory: {
        rebuild:
          nativeCompiler === undefined
            ? "unsupported-platform"
            : nativeCompiler.outcome === "passed"
              ? "compiler-observed"
              : "compiler-unavailable",
        scope:
          "Compiler invocation establishes rebuild readiness only. A previously built bound native adapter requires no compiler at runtime.",
      },
      ...(configuredExecutables === undefined ? {} : { configuredExecutables }),
      unverified: [
        "credentials and authorization",
        "live Drive/Tasks/Calendar/MCP status",
        "scheduled host PATH and launchd state",
        "maintenance recovery",
        "source freshness",
        "mathematical and visual artifact quality",
      ],
      evidenceScope:
        configPath === undefined
          ? "local executable invocation only; no config, credentials or live services read"
          : "private configuration and configured executable filesystem access; local version invocation; no credentials or live services read",
    };
  } else {
    const profile = values.get("--profile") ?? "fast";
    const workflow = values.get("--workflow") ?? "discovery";
    if (
      !Object.hasOwn(checkProfiles, profile) ||
      !verificationWorkflows.includes(workflow)
    )
      throw new OperationalError("invalid-arguments", usage);
    const checks =
      operation === "check"
        ? await runChecks(profile as CheckProfile, root, log !== undefined)
        : await runWorkflowChecks(root, workflow);
    const passed = checks.every((check) => check.outcome === "passed");
    result = {
      schemaVersion: 1,
      outcome: passed ? "passed" : "failed",
      ...(operation === "check" ? { profile } : { workflow }),
      checks,
      coveredChecks:
        profile === "full"
          ? {
              tests: "rule-coverage:check runs every compiled test",
              privacy: "privacy tests are part of that same test run",
              contract:
                "coverage asserts behavioral rule evidence from that run",
            }
          : profile === "coverage"
            ? {
                tests:
                  "rule-evidence:check runs compiled tests with rule evidence",
                contract:
                  "coverage asserts exact Module and Research rule evidence and formal source bindings",
              }
            : {},
      evidenceScope:
        "repository-owned checks and synthetic fixtures; no live recovery or semantic correctness claim",
    };
    if (!passed) process.exitCode = 1;
  }
  if (log !== undefined) {
    const destination = resolve(log);
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
    await validateLogDestination(log, excludedLogRoots);
    await writeFile(
      destination,
      `${JSON.stringify(
        result,
        (_key, value: unknown) => {
          const diagnostic = privateProcessDiagnostics(value);
          return diagnostic === undefined
            ? value
            : { ...(value as object), privateDiagnostics: diagnostic };
        },
        2,
      )}\n`,
      {
        flag: "wx",
        mode: 0o600,
      },
    );
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

async function validateLogDestination(
  log: string,
  excludedRoots: string[] = [],
): Promise<void> {
  const destination = resolve(log);
  const protectedRoots = [
    await realpath(root),
    ...(await Promise.all(
      excludedRoots.map(async (path) => {
        try {
          return await realpath(path);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT")
            return resolve(path);
          throw error;
        }
      }),
    )),
  ];
  const within = relative(root, destination);
  if (
    !isAbsolute(log) ||
    (!within.startsWith("../") && within !== ".." && !isAbsolute(within))
  )
    throw new OperationalError(
      "invalid-arguments",
      "Logs require an absolute private destination outside the repository.",
    );
  for (const excludedRoot of excludedRoots) {
    const excludedWithin = relative(resolve(excludedRoot), destination);
    if (
      !excludedWithin.startsWith("../") &&
      excludedWithin !== ".." &&
      !isAbsolute(excludedWithin)
    )
      throw new OperationalError(
        "invalid-arguments",
        "Logs must remain outside configured academic mounts.",
      );
  }
  for (let path = destination; ; path = dirname(path)) {
    try {
      const entry = await lstat(path);
      const canonical = await realpath(path);
      const canonicalDestination = resolve(
        canonical,
        relative(path, destination),
      );
      const protectedDestination = protectedRoots.some((protectedRoot) => {
        const within = relative(protectedRoot, canonicalDestination);
        return (
          !within.startsWith("../") && within !== ".." && !isAbsolute(within)
        );
      });
      if (
        path === destination ||
        (!entry.isDirectory() && !entry.isSymbolicLink()) ||
        protectedDestination
      )
        throw new OperationalError(
          "invalid-arguments",
          "Log paths must be new and resolve outside the repository and configured academic mounts.",
        );
    } catch (error) {
      if (
        !(error instanceof Error && "code" in error && error.code === "ENOENT")
      )
        throw error;
    }
    if (dirname(path) === path) break;
  }
}
