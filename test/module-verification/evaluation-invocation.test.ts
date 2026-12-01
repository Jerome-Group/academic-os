import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  encodeCanonicalJson,
  freezeBytes,
} from "../../src/controls/canonical-json.js";
import type {
  LogicalFile,
  ReleasePacket,
} from "../../src/controls/generated/module-verification-1.js";
import {
  binding,
  type Binding,
  valueBinding,
} from "../../src/module-verification/evaluation-bytes.js";
import {
  loadAcceptedEvaluation,
  type EvaluationAcceptanceOwner,
} from "../../src/module-verification/evaluation.js";
import { releaseAnchor } from "../../src/module-verification/release.js";

type Change =
  | "accepted-manifest"
  | "unevaluated-kit"
  | "malformed-kit-manifest"
  | "noncanonical-kit-manifest"
  | "stale-kit-manifest-runtime"
  | "kit-file-binding"
  | "kit-file-order"
  | "unretained-kit-plan"
  | "unrelated-reference"
  | "invalid-case-member"
  | "old-completion"
  | "invocation-kit"
  | "invocation-runtime"
  | "late-authority"
  | "unknown-reviewer"
  | "stale-sequence"
  | "fresh-context"
  | "old-context-identity"
  | "wrong-context-identity"
  | "wrong-reads-identity"
  | "response"
  | "reads"
  | "derivation"
  | "outside-input"
  | "unretained-input"
  | "aggregate-lineage"
  | "aggregate-allowed-inputs"
  | "aggregate-reads"
  | "score"
  | "criterion"
  | "checker"
  | "invalid-checker-outcome"
  | "checker-label-only"
  | "checker-source"
  | "checker-recipe"
  | "checker-sequence"
  | "checker-duplicate-sequence"
  | "checker-transcript"
  | "checker-diagnostic"
  | "checker-diagnostic-bytes"
  | "checker-diagnostic-bom"
  | "checker-imports"
  | "checker-import-manifest"
  | "checker-stderr"
  | "checker-artifact"
  | "checker-statement"
  | "checker-correspondence";

function evaluationFixture(
  change?: Change | "shared-reference" | "reordered-checker-execution",
  runtimeBytes = encodeCanonicalJson({ release: "stable-runtime" }),
): EvaluationAcceptanceOwner & { files: ReadonlyMap<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  const stash = (raw: Uint8Array): Binding => {
    const digest = binding(raw);
    files.set(digest.byteSha256, raw);
    return digest;
  };
  const retained = (value: unknown): Binding =>
    stash(encodeCanonicalJson(value));
  const file = (path: string, value: unknown): LogicalFile => ({
    path,
    content: freezeBytes(encodeCanonicalJson(value)),
  });
  const annotate = change && change !== "accepted-manifest";
  const runtimeRelease = stash(runtimeBytes);
  const kitNames = ["alpha", "beta"];
  if (change === "unevaluated-kit") kitNames.push("unused");
  const kits = kitNames.map((name) => {
    const fault = name === "alpha" ? change : undefined;
    const plan = retained({ plan: name });
    const planFile = { path: "plan.json", binding: plan };
    const files = [
      planFile,
      { path: "run.mjs", binding: retained({ runner: name }) },
    ];
    const manifest = {
      protocol:
        fault === "malformed-kit-manifest"
          ? "old-kit"
          : "module-verification-kit/1",
      plan:
        fault === "unretained-kit-plan"
          ? valueBinding({ unretainedPlan: name })
          : plan,
      runtimeRelease:
        fault === "stale-kit-manifest-runtime"
          ? retained({ release: "earlier-runtime" })
          : runtimeRelease,
      files,
    };
    const kit =
      fault === "noncanonical-kit-manifest"
        ? stash(Buffer.from(`${JSON.stringify(manifest)}\n`))
        : retained(manifest);
    if (fault === "kit-file-order") return { kit, files: files.toReversed() };
    if (fault === "kit-file-binding")
      return {
        kit,
        files: [
          planFile,
          { path: "run.mjs", binding: retained({ otherRunner: name }) },
        ],
      };
    return { kit, files };
  });
  const caseIds = Array.from({ length: 24 }, (_, i) => `case-${i}`);
  const sharesReference =
    change === "shared-reference" || change === "unrelated-reference";
  const artifact =
    change === "unretained-input"
      ? valueBinding("Allowed artifact.")
      : retained("Allowed artifact.");
  const allowedFile = { path: "supplied.txt", binding: artifact };
  const cases = caseIds.map((id, index) => ({
    id,
    family: `pair-${Math.floor(index / 2)}`,
    member:
      index === 0 && change === "invalid-case-member"
        ? ["valid"]
        : index % 2 === 0
          ? "valid"
          : "flawed",
    kit: kits[index % 2]?.kit,
    requirementIds: ["source", "reasoning"],
    referenceDerivation: retained({
      reference: sharesReference && index === 1 ? caseIds[0] : id,
    }),
    allowedInputs: retained({ caseId: id, files: [allowedFile] }),
  }));
  const reviewer = { model: "synthetic-model", effort: "synthetic-effort" };
  const checkerTheorem = "fixture_add_comm";
  const checkerStatement = "∀ (a b : Nat), a + b = b + a";
  const inspect = (statement: string) =>
    stash(
      Buffer.from(
        "AOS_INSPECTION:" +
          JSON.stringify({
            theorem: checkerTheorem,
            statement,
            metavariables: false,
            dependencies: [checkerTheorem, "Nat.add_comm"],
            hypotheses: [],
            axioms: [],
          }) +
          "\n",
      ),
    );
  const inspection = inspect(checkerStatement);
  const checkerArtifact = retained({ fixtureOnly: "compiled theorem" });
  const distributionRoot = "/fixture-lean";
  const initPath = "lib/lean/Init.olean";
  const inspectionPath = "lib/lean/Lean.olean";
  const initImport = distributionRoot + "/" + initPath;
  const inspectionImport = distributionRoot + "/" + inspectionPath;
  const initBytes = retained({ fixtureOnly: "Init" });
  const inspectionBytes = retained({ fixtureOnly: "Lean" });
  const binary = retained({ fixtureOnly: "lean binary" });
  const diagnostic = (purpose: string) =>
    purpose === "corrupt" ? "unexpected end of input" : "unknown module prefix";
  const recipe = retained({
    protocol: "module-verification-checker-recipe/1",
    tool: "lean4/1",
    binary,
    importManifest: retained({
      protocol: "tool-distribution-closure/1",
      root: distributionRoot,
      entries: [
        { kind: "file", path: "bin/lean", ...binary },
        { kind: "file", path: initPath, ...initBytes },
        { kind: "file", path: inspectionPath, ...inspectionBytes },
      ],
    }),
    helper: retained({ fixtureOnly: "inspector source" }),
    initImport: {
      path: initImport,
      bytes: change === "checker-import-manifest" ? inspectionBytes : initBytes,
    },
    inspectionImport: { path: inspectionImport, bytes: inspectionBytes },
  });
  const checkerTrials = ["valid", "corrupt", "missing-import"].map(
    (purpose) => {
      const source = retained({ fixtureOnly: "Lean source", purpose });
      return {
        purpose,
        source,
        theorem: purpose === "valid" ? checkerTheorem : null,
        artifact: purpose === "valid" ? checkerArtifact : null,
        diagnostic: purpose === "valid" ? null : retained(diagnostic(purpose)),
        statement: purpose === "valid" ? retained(checkerStatement) : null,
        hypotheses: purpose === "valid" ? retained([]) : null,
        correspondence:
          purpose === "valid"
            ? retained({
                protocol: "module-verification-checker-correspondence/1",
                accepted: true,
                source,
                inspection,
              })
            : null,
      };
    },
  );
  const executionPolicy = retained({
    protocol: "module-review-execution-policy/1",
    runtimeRelease,
    reviewerConfigurations: [reviewer, { ...reviewer, effort: "other-effort" }],
    evaluatedKits: kits.map(({ kit }) => kit),
    checkerRecipe: recipe,
    checkerTrials,
  });
  const oracleManifest = retained({ executionPolicy, cases });
  const freezeEvent = retained({
    sequence: 1,
    executionPolicy,
    oracleManifest,
  });
  const fabricated = retained({ replacement: true });
  const checkerReports = checkerTrials.map((trial, i) => {
    const valid = trial.purpose === "valid";
    const outcome = valid
      ? "formal-checked"
      : trial.purpose === "corrupt"
        ? "failed"
        : "unmet";
    if (change === "checker-label-only")
      return file(`checker-${i}.json`, { outcome });
    const empty = stash(Buffer.alloc(0));
    const workspace = "/synthetic-checker/" + trial.purpose;
    let failureOutput = diagnostic(trial.purpose);
    if (change === "checker-diagnostic")
      failureOutput = diagnostic("missing-import");
    if (change === "checker-diagnostic-bytes")
      failureOutput += " at a different site";
    if (change === "checker-diagnostic-bom")
      failureOutput = "\uFEFF" + failureOutput;
    const kernel = valid
      ? empty
      : change === "checker-transcript"
        ? valueBinding({ missing: true })
        : stash(Buffer.from(failureOutput));
    const observedInspection =
      change === "checker-statement"
        ? inspect("∀ (a : Nat), a = a")
        : inspection;
    const steps: [string, Binding][] = [["kernel", kernel]];
    if (valid)
      steps.push(
        [
          "imports",
          change === "checker-imports"
            ? empty
            : stash(
                Buffer.from(
                  [
                    initImport,
                    workspace + "/Candidate.olean",
                    inspectionImport,
                    "",
                  ].join("\n"),
                ),
              ),
        ],
        ["inspect", observedInspection],
      );
    let sequence = 26 + i;
    if (change === "checker-sequence" && i === 0) sequence = 1;
    if (change === "checker-duplicate-sequence") sequence = 26;
    if (change === "reordered-checker-execution") sequence = 29 - i;
    return file(`checker-${i}.json`, {
      protocol: "module-verification-checker-report/1",
      purpose: trial.purpose,
      outcome:
        change === "checker" && i === 0
          ? "unmet"
          : change === "invalid-checker-outcome"
            ? [outcome]
            : outcome,
      sequence,
      freeze: freezeEvent,
      source:
        change === "checker-source" && i === 0 ? fabricated : trial.source,
      recipe: change === "checker-recipe" && i === 0 ? fabricated : recipe,
      runtime: runtimeRelease,
      workspace,
      artifact:
        change === "checker-artifact" && valid ? fabricated : trial.artifact,
      correspondence:
        change === "checker-correspondence" && i === 0
          ? fabricated
          : trial.correspondence,
      commands: steps.map(([step, stdout]) => ({
        step,
        exitCode: valid ? 0 : 1,
        stdout,
        stderr:
          change === "checker-stderr" && step === "imports"
            ? fabricated
            : empty,
      })),
    });
  });
  const outcomes = cases.map((entry, index) => {
    const fault = index === 1 && annotate ? change : undefined;
    const originalLaunch = {
      caseId: entry.id,
      contextId: `fresh-${index}`,
      sequence: index + 2,
      ...reviewer,
      kit: entry.kit,
      runtimeRelease,
    };
    // Define the expected pre-run bytes independently of the validator.
    const invocationIdentity = valueBinding({
      protocol: "module-verification-pre-run-identity/1",
      ...originalLaunch,
      freezeEvent,
      oracleManifest,
      executionPolicy,
      allowedInputs: entry.allowedInputs,
    });
    const response = file(`${entry.id}-response.json`, { response: entry.id });
    const responseBinding = binding(
      encodeCanonicalJson({ response: entry.id }),
    );
    const separateDerivation = retained({ derive: entry.id });
    const reads = retained({
      caseId: entry.id,
      invocationIdentity:
        fault === "wrong-reads-identity" ? fabricated : invocationIdentity,
      allowedInputs: entry.allowedInputs,
      files: [
        fault === "outside-input"
          ? { ...allowedFile, binding: fabricated }
          : allowedFile,
      ],
    });
    const contextManifest = retained({
      caseId: entry.id,
      contextId: originalLaunch.contextId,
      parentContextIds: [],
      ...(fault === "old-context-identity"
        ? { invocation: invocationIdentity }
        : {
            invocationIdentity:
              fault === "wrong-context-identity"
                ? fabricated
                : invocationIdentity,
          }),
      response: fault === "response" ? fabricated : responseBinding,
      separateDerivation:
        fault === "derivation" ? fabricated : separateDerivation,
      actualToolReads: fault === "reads" ? fabricated : reads,
    });
    const record = {
      protocol:
        fault === "old-completion"
          ? "module-verification-evaluation-invocation/1"
          : "module-verification-evaluation-invocation/2",
      launch: {
        ...originalLaunch,
        kit: fault === "invocation-kit" ? fabricated : originalLaunch.kit,
        runtimeRelease:
          fault === "invocation-runtime" ? fabricated : runtimeRelease,
        effort:
          fault === "late-authority"
            ? "other-effort"
            : fault === "unknown-reviewer"
              ? "unknown-effort"
              : reviewer.effort,
        sequence: fault === "stale-sequence" ? 1 : originalLaunch.sequence,
        contextId:
          fault === "fresh-context" ? "fresh-0" : originalLaunch.contextId,
      },
      invocationIdentity,
      response: responseBinding,
      separateDerivation,
      actualToolReads: reads,
      contextManifest,
    };
    const invocation = file(`${entry.id}-invocation.json`, record);
    const score = {
      caseId: entry.id,
      invocation: fault === "score" ? invocationIdentity : valueBinding(record),
      response: responseBinding,
      referenceDerivation: entry.referenceDerivation,
      passed: true,
      requirements:
        fault === "criterion"
          ? [{ id: "source", passed: true }]
          : entry.requirementIds.map((id) => ({ id, passed: true })),
    };
    return { invocation, response, score, contextManifest, reads };
  });
  const receipt = retained({
    protocol: "module-review-evaluation/1",
    policy: {
      protocol: "module-review-evaluation/1",
      caseSet: "paired-24-plus-checker-3/1",
      threshold: "every-frozen-case",
      ordinaryReviewIndependence: "separate-per-review-evidence",
    },
    runtimeRelease,
    evaluatedKits: kits,
    oracleManifest,
    referenceDerivations: cases
      .map((entry, index) =>
        change === "unrelated-reference" && index === 1
          ? fabricated
          : entry.referenceDerivation,
      )
      .reverse(),
    referenceAdjudication: retained({ fixture: "synthetic adjudication data" }),
    freezeEvent,
    reviewerInvocations: outcomes.map((trial) => trial.invocation),
    contextLineage: file(
      "lineage.json",
      outcomes.map((trial, index) =>
        change === "aggregate-lineage" && index === 0
          ? fabricated
          : trial.contextManifest,
      ),
    ),
    allowedInputs: file(
      "inputs.json",
      cases.map((entry, index) =>
        change === "aggregate-allowed-inputs" && index === 0
          ? fabricated
          : entry.allowedInputs,
      ),
    ),
    actualToolReads: file(
      "reads.json",
      outcomes.map((trial, index) =>
        change === "aggregate-reads" && index === 0 ? fabricated : trial.reads,
      ),
    ),
    responses: outcomes.map((trial) => trial.response),
    scorerReport: file("scores.json", {
      protocol: "module-verification-evaluation-scores/1",
      trials: outcomes.map((trial) => trial.score),
    }),
    checkerReports,
    limitations: ["Synthetic exact-byte mechanical fixture."],
  });
  const accepted = retained({
    protocol: "accepted-module-review-evaluation/1",
    receipt,
    oracleManifest,
    runtimeRelease,
    evaluatedKits: kits.map(({ kit }) => kit),
    acceptanceJudgment: file("judgment.json", {
      accepted: true,
      contextSeparationAccepted: true,
      referencesIndependentlyAdjudicated: true,
      allFrozenRequirementsPassed: true,
    }),
    retainedContextJudgments:
      "coordinator-authority-and-context-separation-not-offline-authenticated",
  });
  return {
    files,
    acceptedEvaluation: () => accepted,
    read: (digest) => {
      const bytes = files.get(digest.byteSha256);
      assert.ok(bytes, `unretained binding ${digest.byteSha256}`);
      if (
        change === "accepted-manifest" &&
        digest.byteSha256 === accepted.byteSha256
      )
        return Buffer.concat([bytes, Buffer.from("\n")]);
      return bytes;
    },
  };
}

test("constructs finite exact bytes for all frozen cases before binding the receipt", () => {
  const owner = evaluationFixture();
  const result = loadAcceptedEvaluation(owner);
  assert.ok(result);
  assert.deepEqual(result.binding, owner.acceptedEvaluation());
  assert.equal(result.receipt.reviewerInvocations.length, 24);
  assert.equal(result.receipt.checkerReports.length, 3);
});

test("an absent independent anchor cannot authorize evidence reads", () => {
  assert.equal(
    loadAcceptedEvaluation({
      acceptedEvaluation: () => undefined,
      read: () => assert.fail("unanchored evidence read"),
    }),
    undefined,
  );
});

test("built evaluation status reads only fixed exact custody for the installed release", () => {
  const installation = mkdtempSync(
    join(realpathSync(tmpdir()), "module-evaluation-status-"),
  );
  try {
    const source = join(process.cwd(), "dist", "src");
    const installed = join(installation, "dist", "src");
    const owner = join(installation, "module-verification-acceptance");
    const files = join(owner, "files");
    const anchor = join(owner, "anchor.json");
    const release = join(
      installed,
      "module-verification",
      "release",
      "package.json",
    );
    const command = join(
      installed,
      "module-verification",
      "evaluation-status-command.js",
    );
    cpSync(source, installed, { recursive: true });
    writeFileSync(join(installation, "package.json"), '{"type":"module"}');
    symlinkSync(
      join(process.cwd(), "node_modules"),
      join(installation, "node_modules"),
      "dir",
    );
    const read = (
      kind: string,
      args: string[] = [],
      nodeArgs: string[] = [],
    ) => {
      const result = spawnSync(
        process.execPath,
        [...nodeArgs, command, ...args],
        {
          cwd: tmpdir(),
          env: {
            ...process.env,
            ACADEMIC_OS_VERIFICATION_ACCEPTANCE:
              "/nonexistent/caller-authority",
          },
          encoding: "utf8",
          timeout: 15_000,
        },
      );
      assert.ifError(result.error);
      assert.equal(
        result.status,
        kind === "evaluation-accepted" ? 0 : 2,
        result.stdout + result.stderr,
      );
      const report = JSON.parse(result.stdout);
      assert.equal(report.kind, kind, result.stdout);
      return report;
    };
    const select = (accepted: Binding | undefined) =>
      writeFileSync(
        anchor,
        encodeCanonicalJson({
          protocol: "module-verification-evaluation-custody/1",
          accepted: accepted ?? null,
        }),
        { mode: 0o600 },
      );
    const install = (fixture: ReturnType<typeof evaluationFixture>) => {
      for (const [digest, bytes] of fixture.files)
        writeFileSync(join(files, digest), bytes, { mode: 0o600 });
      select(fixture.acceptedEvaluation());
    };
    const fingerprint = () => [
      binding(readFileSync(anchor)),
      ...readdirSync(files)
        .sort()
        .map((name) => ({
          name,
          binding: binding(readFileSync(join(files, name))),
        })),
    ];
    const runtime = readFileSync(release);
    assert.deepEqual(
      read("evaluation-missing").runtimeRelease,
      binding(runtime),
    );
    assert.deepEqual(readdirSync(installation).sort(), [
      "dist",
      "node_modules",
      "package.json",
    ]);
    mkdirSync(owner, { mode: 0o700 });
    mkdirSync(files, { mode: 0o700 });
    select(undefined);
    read("evaluation-missing");
    const stale = evaluationFixture();
    install(stale);
    const staleReport = read("evaluation-stale");
    assert.deepEqual(staleReport.expected, binding(runtime));
    assert.deepEqual(
      staleReport.observed,
      loadAcceptedEvaluation(stale)?.manifest.runtimeRelease,
    );
    const current = evaluationFixture(undefined, runtime);
    install(current);
    const before = fingerprint();
    const accepted = read("evaluation-accepted");
    assert.deepEqual(accepted.runtimeRelease, binding(runtime));
    assert.deepEqual(accepted.acceptedEvaluation, current.acceptedEvaluation());
    assert.deepEqual(
      accepted.evaluatedKits,
      loadAcceptedEvaluation(current)?.manifest.evaluatedKits,
    );
    read("refused", ["--acceptance", anchor]);
    assert.deepEqual(fingerprint(), before);
    const acceptedBinding = current.acceptedEvaluation();
    assert.ok(acceptedBinding);
    const selectedFile = join(files, acceptedBinding.byteSha256);
    const installedAnchor = join(
      installed,
      "module-verification",
      "release",
      "anchor.json",
    );
    const originalAnchor = readFileSync(installedAnchor);
    const packageValue: ReleasePacket = JSON.parse(runtime.toString("utf8"));
    const replacement = {
      ...packageValue,
      runtimeDescriptor: freezeBytes(
        encodeCanonicalJson({
          protocol: "module-verification-runtime/1",
          executable: true,
          scope: "test-replacement",
        }),
      ),
    };
    const drift = (entries: Map<string, Uint8Array>) => {
      const hook = join(installation, "drift.mjs");
      const statements = [...entries].map(([path, bytes], index) => {
        const payload = join(installation, `drift-payload-${index}`);
        writeFileSync(payload, bytes);
        return `fs.writeFileSync(${JSON.stringify(path)}, fs.readFileSync(${JSON.stringify(payload)}));`;
      });
      writeFileSync(
        hook,
        [
          'import fs from "node:fs";',
          'import {syncBuiltinESMExports} from "node:module";',
          "const original = fs.openSync;",
          "let changed = false;",
          "fs.openSync = function(path, ...args) {",
          `  if (!changed && path === ${JSON.stringify(selectedFile)}) {`,
          "    changed = true;",
          ...statements,
          "  }",
          "  return original(path, ...args);",
          "};",
          "syncBuiltinESMExports();",
        ].join("\n"),
      );
      return read("refused", [], ["--import", hook]);
    };
    const runtimeDrift = drift(
      new Map([
        [release, encodeCanonicalJson(replacement)],
        [installedAnchor, encodeCanonicalJson(releaseAnchor(replacement))],
      ]),
    );
    assert.equal(runtimeDrift.refusal.kind, "stale-input");
    writeFileSync(release, runtime);
    writeFileSync(installedAnchor, originalAnchor);
    const anchorDrift = drift(
      new Map([
        [
          anchor,
          encodeCanonicalJson({
            protocol: "module-verification-evaluation-custody/1",
            accepted: null,
          }),
        ],
      ]),
    );
    assert.match(
      anchorDrift.refusal.diagnostics[0],
      /fixed evaluation custody anchor/u,
    );
    select(acceptedBinding);
    assert.deepEqual(fingerprint(), before);
    const externalLink = join(installation, "other-link");
    for (const path of [anchor, selectedFile]) {
      linkSync(path, externalLink);
      const linked = read("refused");
      assert.match(
        linked.refusal.diagnostics[0],
        /private owner-volume files with one link/u,
      );
      rmSync(externalLink);
    }
    assert.deepEqual(read("evaluation-accepted"), accepted);
    const replacementFile = join(installation, "replacement-manifest");
    const displaced = join(installation, "displaced-manifest");
    writeFileSync(replacementFile, readFileSync(selectedFile), { mode: 0o600 });
    const leafSwap = join(installation, "leaf-swap.mjs");
    writeFileSync(
      leafSwap,
      [
        'import fs from "node:fs";',
        'import {syncBuiltinESMExports} from "node:module";',
        "const original = fs.openSync;",
        "let replaced = false;",
        "fs.openSync = function(path, ...args) {",
        "  const descriptor = original(path, ...args);",
        `  if (!replaced && path === ${JSON.stringify(selectedFile)}) {`,
        "    replaced = true;",
        `    fs.renameSync(path, ${JSON.stringify(displaced)});`,
        `    fs.renameSync(${JSON.stringify(replacementFile)}, path);`,
        "  }",
        "  return descriptor;",
        "};",
        "syncBuiltinESMExports();",
      ].join("\n"),
    );
    const replaced = read("refused", [], ["--import", leafSwap]);
    assert.match(replaced.refusal.diagnostics[0], /custody file changed/u);
    assert.deepEqual(readFileSync(selectedFile), readFileSync(displaced));
    renameSync(displaced, selectedFile);
    assert.deepEqual(fingerprint(), before);
    assert.deepEqual(read("evaluation-accepted"), accepted);
    chmodSync(selectedFile, 0o644);
    read("refused");
    chmodSync(selectedFile, 0o600);
    const payload = readFileSync(selectedFile);
    writeFileSync(selectedFile, Buffer.concat([payload, Buffer.from("\n")]));
    read("refused");
    writeFileSync(selectedFile, payload);
    const substitution = join(installation, "detached-manifest");
    writeFileSync(substitution, payload, { mode: 0o600 });
    rmSync(selectedFile);
    symlinkSync(substitution, selectedFile);
    read("refused");
  } finally {
    rmSync(installation, { recursive: true });
  }
});

test("accepts shared frozen references with exact multiplicity in any receipt order", () => {
  assert.ok(loadAcceptedEvaluation(evaluationFixture("shared-reference")));
});

test("accepts distinct post-freeze checker runs in any execution order", () => {
  assert.ok(
    loadAcceptedEvaluation(evaluationFixture("reordered-checker-execution")),
  );
});

const substitutions: ReadonlyArray<readonly [Change, RegExp]> = [
  ["accepted-manifest", /owned-evaluation-file/u],
  ["unevaluated-kit", /Frozen evaluated kit sets/u],
  ["malformed-kit-manifest", /Invalid evaluated kit manifest/u],
  ["noncanonical-kit-manifest", /evaluated-kit-manifest/u],
  ["stale-kit-manifest-runtime", /evaluated-kit-runtime/u],
  ["kit-file-binding", /evaluated-kit-files/u],
  ["kit-file-order", /evaluated-kit-files/u],
  ["unretained-kit-plan", /unretained binding/u],
  ["unrelated-reference", /reference derivation index/u],
  ["invalid-case-member", /Invalid frozen paired reference case/u],
  ["old-completion", /Invalid completed reviewer invocation/u],
  ["invocation-kit", /invocation-kit/u],
  ["invocation-runtime", /invocation-runtime/u],
  ["late-authority", /completed-invocation-identity/u],
  ["unknown-reviewer", /execution policy/u],
  ["stale-sequence", /causal ordering/u],
  ["fresh-context", /fresh context/u],
  ["old-context-identity", /Invalid byte binding/u],
  ["wrong-context-identity", /context-invocation-identity/u],
  ["wrong-reads-identity", /tool-read-invocation-identity/u],
  ["response", /context-response/u],
  ["derivation", /context-derivation/u],
  ["reads", /context-tool-reads/u],
  ["outside-input", /outside its exact allowed input manifest/u],
  ["unretained-input", /unretained binding/u],
  ["aggregate-lineage", /context lineage index/u],
  ["aggregate-allowed-inputs", /allowed inputs index/u],
  ["aggregate-reads", /actual tool reads index/u],
  ["score", /scored-invocation/u],
  ["criterion", /complete frozen case requirements/u],
  ["checker", /Checker report does not cover/u],
  ["invalid-checker-outcome", /Checker report does not cover/u],
  ["checker-label-only", /Checker report does not cover/u],
  ["checker-source", /checker-source/u],
  ["checker-recipe", /checker-recipe/u],
  ["checker-sequence", /Checker report does not cover/u],
  ["checker-duplicate-sequence", /Checker report does not cover/u],
  ["checker-transcript", /unretained binding/u],
  ["checker-diagnostic", /frozen case diagnostic/u],
  [
    "checker-diagnostic-bytes",
    /checker-diagnostic: exact byte binding differs/u,
  ],
  ["checker-diagnostic-bom", /checker-diagnostic: exact byte binding differs/u],
  ["checker-imports", /Checker imports disagree/u],
  ["checker-import-manifest", /checker-distribution-import/u],
  ["checker-stderr", /unexpected stderr/u],
  ["checker-artifact", /checker-artifact/u],
  ["checker-statement", /checker-statement/u],
  ["checker-correspondence", /checker-correspondence/u],
];

for (const [change, outcome] of substitutions) {
  test(`refuses the ${change} substitution`, () =>
    assert.throws(
      () => loadAcceptedEvaluation(evaluationFixture(change)),
      outcome,
    ));
}
