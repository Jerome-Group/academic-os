import { posix } from "node:path";
import { isRecord, nonEmptyString } from "../conformance/value-shape.js";
import type { CheckedFormalRecord } from "../controls/generated/module-verification-1.js";
import { readBinding } from "./evaluation-bytes.js";
import {
  distributionBinding,
  readLeanInspection,
  requireDirectImports,
} from "./evaluation-checkers.js";
import type { FixedAcceptanceFiles } from "./fixed-acceptance-files.js";
import {
  type Binding,
  binding,
  malformed,
  readJson,
  requireBinding,
  valueBinding,
} from "./packets.js";

const steps = [
  { name: "version", args: ["--version"] },
  { name: "kernel", args: ["-o", "Candidate.olean", "Candidate.lean"] },
  { name: "imports", args: ["--deps", "Inspect.lean"] },
  { name: "inspect", args: ["Inspect.lean"] },
] as const;

export function readOrdinaryObject(
  files: FixedAcceptanceFiles,
  expected: Binding,
  subject: string,
) {
  const raw = files.read(expected);
  const value = readJson(raw);
  if (!isRecord(value)) malformed("Invalid " + subject + ".");
  requireBinding(subject, valueBinding(value), binding(raw));
  return value;
}

function absolute(path: unknown): path is string {
  return (
    nonEmptyString(path) &&
    posix.isAbsolute(path) &&
    posix.normalize(path) === path
  );
}

export function requireOrdinaryCheckerProof(input: {
  files: FixedAcceptanceFiles;
  source: Binding;
  record: CheckedFormalRecord;
}) {
  const { files, source, record } = input;
  const transcript = readOrdinaryObject(
    files,
    record.transcript,
    "ordinary checker transcript",
  );
  const authority = readOrdinaryObject(
    files,
    readBinding(transcript.authority),
    "ordinary checker authority",
  );
  const distribution = readJson(files.read(record.importManifest));
  if (
    authority.protocol !== "module-verification-ordinary-lean-authority/1" ||
    authority.recipe !== record.recipe ||
    authority.version !== record.version ||
    authority.axiomPolicy !== record.axiomPolicy ||
    !isRecord(distribution) ||
    distribution.protocol !== "tool-distribution-closure/1" ||
    !absolute(distribution.root) ||
    !Array.isArray(distribution.entries) ||
    transcript.protocol !==
      "module-verification-ordinary-checker-transcript/1" ||
    !absolute(transcript.workspace) ||
    !Array.isArray(transcript.commands) ||
    transcript.commands.length !== steps.length
  )
    malformed("Invalid ordinary Lean authority, distribution or transcript.");
  requireBinding(
    "ordinary checker distribution",
    record.importManifest,
    readBinding(authority.distribution),
  );
  requireBinding(
    "ordinary checker binary",
    record.binary,
    readBinding(authority.binary),
  );
  requireBinding(
    "ordinary checker binary distribution entry",
    record.binary,
    distributionBinding(distribution.entries, "bin/lean"),
  );
  requireBinding(
    "ordinary checker source",
    source,
    readBinding(transcript.source),
  );
  requireBinding(
    "ordinary checker output artifact",
    record.artifact,
    readBinding(transcript.artifact),
  );
  const helper = readBinding(authority.helper);
  requireBinding(
    "ordinary checker helper",
    helper,
    readBinding(transcript.helper),
  );
  const path = transcript.workspace;
  const init = "lib/lean/Init.olean";
  const inspection = "lib/lean/Lean.olean";
  const imports = [
    {
      path: posix.join(distribution.root, init),
      binding: distributionBinding(distribution.entries, init),
    },
    { path: posix.join(path, "Candidate.olean"), binding: record.artifact },
    {
      path: posix.join(distribution.root, inspection),
      binding: distributionBinding(distribution.entries, inspection),
    },
  ];
  requireBinding(
    "ordinary checker imported bytes",
    valueBinding(imports),
    valueBinding(transcript.imports),
  );
  for (const ref of [
    source,
    record.binary,
    helper,
    ...imports.map((item) => item.binding),
  ])
    files.read(ref);
  files.read(readBinding(transcript.policy));

  const output = new Map<string, Uint8Array>();
  const processes = new Set<number>();
  for (const [index, step] of steps.entries()) {
    const command: unknown = transcript.commands[index];
    if (
      !isRecord(command) ||
      command.step !== step.name ||
      command.exitCode !== 0 ||
      typeof command.processGroup !== "number" ||
      !Number.isSafeInteger(command.processGroup) ||
      command.processGroup <= 0 ||
      processes.has(command.processGroup) ||
      command.processGroupAbsent !== true
    )
      malformed("The ordinary checker command did not complete and settle.");
    processes.add(command.processGroup);
    requireBinding(
      "ordinary checker command arguments",
      valueBinding(step.args),
      valueBinding(command.args),
    );
    const stderr = files.read(readBinding(command.stderr));
    const stdout = files.read(readBinding(command.stdout));
    if (stderr.length !== 0 || (step.name === "kernel" && stdout.length !== 0))
      malformed("Unexpected output from the ordinary Lean checker.");
    output.set(step.name, stdout);
  }
  const version = output.get("version");
  const importsOutput = output.get("imports");
  const inspect = output.get("inspect");
  if (!version || !importsOutput || !inspect)
    malformed("The ordinary checker transcript lacks required observations.");
  if (Buffer.from(version).toString("utf8") !== record.version + "\n")
    malformed("The ordinary Lean binary version differs.");
  requireDirectImports(
    importsOutput,
    path,
    imports[0]?.path ?? "",
    imports[2]?.path ?? "",
  );
  const observed = readLeanInspection(inspect, record.theorem);
  const fields = [
    [
      "ordinary checker statement",
      record.extractedStatement,
      observed.statement,
    ],
    [
      "ordinary checker dependencies",
      record.dependencyClosure,
      observed.dependencies,
    ],
    ["ordinary checker axioms", record.extractedAxioms, observed.axioms],
  ] as const;
  for (const [subject, expected, value] of fields) {
    files.read(expected);
    requireBinding(subject, expected, valueBinding(value));
  }
  return { observed, inspection: binding(inspect) };
}
