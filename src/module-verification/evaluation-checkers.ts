import { isRecord, nonEmptyString } from "../conformance/value-shape.js";
import { posix } from "node:path";
import type { LogicalFile } from "../controls/generated/module-verification-1.js";
import {
  type Binding,
  malformed,
  readBinding,
  readJson,
  requireBinding,
  valueBinding,
} from "./evaluation-bytes.js";

const cases = [
  {
    purpose: "valid",
    outcome: "formal-checked",
    steps: ["kernel", "imports", "inspect"],
  },
  { purpose: "corrupt", outcome: "failed", steps: ["kernel"] },
  { purpose: "missing-import", outcome: "unmet", steps: ["kernel"] },
] as const;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

type EvidenceReader = (expected: Binding) => Uint8Array;

export function requireCheckerEvidence(input: {
  frozen: unknown;
  recipe: unknown;
  reports: readonly LogicalFile[];
  runtime: Binding;
  freeze: Binding;
  freezeSequence: number;
  read: EvidenceReader;
}): void {
  if (!Array.isArray(input.frozen) || input.frozen.length !== cases.length)
    malformed(
      "The frozen checker trial set must contain the three fixed cases.",
    );
  const frozen = input.frozen;
  const recipe = readBinding(input.recipe);
  const authority = readJson(input.read(recipe), "frozen checker recipe");
  if (
    !isRecord(authority) ||
    authority.protocol !== "module-verification-checker-recipe/1" ||
    authority.tool !== "lean4/1"
  )
    malformed("The frozen checker recipe has no fixed Lean authority.");
  const distribution = readJson(
    input.read(readBinding(authority.importManifest)),
    "frozen checker distribution",
  );
  if (
    !isRecord(distribution) ||
    distribution.protocol !== "tool-distribution-closure/1" ||
    !nonEmptyString(distribution.root) ||
    !posix.isAbsolute(distribution.root) ||
    posix.normalize(distribution.root) !== distribution.root ||
    !Array.isArray(distribution.entries)
  )
    malformed("The fixed checker recipe has an invalid distribution manifest.");
  const binary = readBinding(authority.binary);
  requireBinding(
    "checker-distribution-binary",
    distributionBinding(distribution.entries, "bin/lean"),
    binary,
  );
  input.read(binary);
  input.read(readBinding(authority.helper));
  const initPath = "lib/lean/Init.olean";
  const inspectionPath = "lib/lean/Lean.olean";
  const initImport = installedImport(
    authority.initImport,
    posix.join(distribution.root, initPath),
    distributionBinding(distribution.entries, initPath),
    input.read,
  );
  const inspectionImport = installedImport(
    authority.inspectionImport,
    posix.join(distribution.root, inspectionPath),
    distributionBinding(distribution.entries, inspectionPath),
    input.read,
  );
  const sequences = new Set<number>();
  for (const [index, expected] of cases.entries()) {
    const trial: unknown = frozen[index];
    const file = input.reports[index];
    if (!isRecord(trial) || trial.purpose !== expected.purpose || !file)
      malformed("Checker case order differs from the frozen trial set.");
    const source = readBinding(trial.source);
    input.read(source);
    const report = readJson(input.read(file.content), "checker report");
    if (
      !isRecord(report) ||
      report.protocol !== "module-verification-checker-report/1" ||
      report.purpose !== expected.purpose ||
      report.outcome !== expected.outcome ||
      typeof report.sequence !== "number" ||
      !Number.isSafeInteger(report.sequence) ||
      report.sequence <= input.freezeSequence ||
      sequences.has(report.sequence) ||
      !Array.isArray(report.commands) ||
      report.commands.length !== expected.steps.length
    )
      malformed(
        "Checker report does not cover its frozen case and observed commands.",
      );
    sequences.add(report.sequence);
    requireBinding("checker-freeze", input.freeze, readBinding(report.freeze));
    requireBinding("checker-source", source, readBinding(report.source));
    requireBinding("checker-recipe", recipe, readBinding(report.recipe));
    requireBinding(
      "checker-runtime",
      input.runtime,
      readBinding(report.runtime),
    );
    const workspace = report.workspace;
    if (
      !nonEmptyString(workspace) ||
      !posix.isAbsolute(workspace) ||
      posix.normalize(workspace) !== workspace
    )
      malformed("A checker report requires its observed workspace.");
    let kernelOutput: Uint8Array | undefined;
    let importsOutput: Uint8Array | undefined;
    let inspection: Binding | undefined;
    let inspectionBytes: Uint8Array | undefined;
    for (const [offset, step] of expected.steps.entries()) {
      const command: unknown = report.commands[offset];
      const exitCode = expected.purpose === "valid" ? 0 : 1;
      if (
        !isRecord(command) ||
        command.step !== step ||
        command.exitCode !== exitCode
      )
        malformed(
          "The checker command sequence or exit code disagrees with its case.",
        );
      const stdout = readBinding(command.stdout);
      const content = input.read(stdout);
      const stderr = input.read(readBinding(command.stderr));
      if (stderr.length !== 0)
        malformed("The fixed checker command produced unexpected stderr.");
      if (step === "imports") importsOutput = content;
      if (step === "inspect") {
        inspection = stdout;
        inspectionBytes = content;
      }
      if (step === "kernel") kernelOutput = content;
    }
    if (expected.purpose === "valid") {
      if (
        !inspection ||
        !inspectionBytes ||
        !importsOutput ||
        kernelOutput?.length !== 0 ||
        trial.diagnostic !== null ||
        !nonEmptyString(trial.theorem)
      )
        malformed("A checked theorem requires its extracted inspection.");
      const artifact = readBinding(trial.artifact);
      requireBinding(
        "checker-artifact",
        artifact,
        readBinding(report.artifact),
      );
      input.read(artifact);
      requireDirectImports(
        importsOutput,
        workspace,
        initImport,
        inspectionImport,
      );
      const statement = readBinding(trial.statement);
      const hypotheses = readBinding(trial.hypotheses);
      input.read(statement);
      input.read(hypotheses);
      requireInspection(inspectionBytes, trial.theorem, statement, hypotheses);
      const correspondence = readBinding(trial.correspondence);
      requireBinding(
        "checker-correspondence",
        correspondence,
        readBinding(report.correspondence),
      );
      const judgment = readJson(
        input.read(correspondence),
        "checker correspondence",
      );
      if (
        !isRecord(judgment) ||
        judgment.protocol !== "module-verification-checker-correspondence/1" ||
        judgment.accepted !== true
      )
        malformed(
          "A checked theorem requires separate accepted correspondence.",
        );
      requireBinding(
        "correspondence-source",
        source,
        readBinding(judgment.source),
      );
      requireBinding(
        "correspondence-inspection",
        inspection,
        readBinding(judgment.inspection),
      );
    } else {
      if (
        report.artifact !== null ||
        report.correspondence !== null ||
        trial.correspondence !== null ||
        trial.artifact !== null ||
        trial.theorem !== null ||
        trial.statement !== null ||
        trial.hypotheses !== null
      )
        malformed(
          "A failed or unmet checker case cannot carry a proof or correspondence.",
        );
      const diagnostics = utf8
        .decode(kernelOutput)
        .split("\n")
        .map((line) => (line === workspace ? "." : line))
        .join("\n");
      const expectedDiagnostic =
        expected.purpose === "corrupt"
          ? /unexpected end of input/u
          : /unknown module prefix/u;
      if (!expectedDiagnostic.test(diagnostics))
        malformed(
          "The checker transcript does not contain the frozen case diagnostic.",
        );
      const frozenDiagnostic = readBinding(trial.diagnostic);
      input.read(frozenDiagnostic);
      requireBinding(
        "checker-diagnostic",
        frozenDiagnostic,
        valueBinding(diagnostics),
      );
    }
  }
}

export function distributionBinding(
  entries: readonly unknown[],
  path: string,
): Binding {
  const candidates = entries.filter(
    (entry) => isRecord(entry) && entry.path === path,
  );
  const [entry] = candidates;
  if (candidates.length !== 1 || !isRecord(entry) || entry.kind !== "file")
    malformed("The checker distribution lacks a unique required file.");
  return readBinding({
    byteLength: entry.byteLength,
    byteSha256: entry.byteSha256,
  });
}

function installedImport(
  value: unknown,
  path: string,
  expected: Binding,
  read: EvidenceReader,
): string {
  if (!isRecord(value) || value.path !== path)
    malformed("The fixed checker recipe has an invalid import path.");
  requireBinding(
    "checker-distribution-import",
    expected,
    readBinding(value.bytes),
  );
  read(expected);
  return path;
}

export function requireDirectImports(
  raw: Uint8Array,
  workspace: string,
  init: string,
  inspection: string,
): void {
  const actual = utf8
    .decode(raw)
    .replace(/\r?\n$/u, "")
    .split(/\r?\n/u);
  const expected = [init, posix.join(workspace, "Candidate.olean"), inspection];
  if (
    actual.length !== expected.length ||
    actual.some((path, index) => path !== expected[index])
  )
    malformed(
      "Checker imports disagree with the fixed authority and compiled artifact.",
    );
}

function requireInspection(
  bytes: Uint8Array,
  theorem: string,
  statement: Binding,
  hypotheses: Binding,
): void {
  const observed = readLeanInspection(bytes, theorem);
  requireBinding(
    "checker-statement",
    statement,
    valueBinding(observed.statement),
  );
  requireBinding(
    "checker-hypotheses",
    hypotheses,
    valueBinding(observed.hypotheses),
  );
}

export function readLeanInspection(bytes: Uint8Array, theorem: string) {
  const prefix = "AOS_INSPECTION:";
  const text = utf8.decode(bytes);
  const entries = text
    .split(/\r?\n/u)
    .filter((line) => line.startsWith(prefix));
  const [entry] = entries;
  if (entries.length !== 1 || entry === undefined)
    malformed(
      "The checker inspection transcript has no unique theorem record.",
    );
  const observed = readJson(
    Buffer.from(entry.slice(prefix.length)),
    "checker inspection",
  );
  if (
    !isRecord(observed) ||
    observed.theorem !== theorem ||
    !nonEmptyString(observed.statement) ||
    observed.metavariables !== false ||
    !Array.isArray(observed.dependencies) ||
    !observed.dependencies.every(nonEmptyString) ||
    !observed.dependencies.includes(theorem) ||
    !Array.isArray(observed.hypotheses) ||
    !observed.hypotheses.every(
      (entry) =>
        isRecord(entry) &&
        nonEmptyString(entry.name) &&
        nonEmptyString(entry.type),
    ) ||
    !Array.isArray(observed.axioms) ||
    !observed.axioms.every((axiom) =>
      ["propext", "Quot.sound", "Classical.choice"].includes(axiom),
    )
  )
    malformed(
      "The checker inspection disagrees with the frozen theorem or axiom policy.",
    );
  return {
    statement: observed.statement,
    hypotheses: observed.hypotheses as { name: string; type: string }[],
    dependencies: observed.dependencies as string[],
    axioms: observed.axioms as string[],
  };
}
