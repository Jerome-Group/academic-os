import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { version as esbuildVersion, stop } from "esbuild";
import {
  preparePinnedTlc,
  tlcJavaEnvironment,
} from "../seed-ownership/tlc-toolchain.mjs";
import { alive, commandCompleted, hash } from "./fixture.mjs";
import {
  externalCatalogCases,
  generatedContract9Cases,
  nativeModelCases,
  runPublicationModelCases,
} from "./native-models.mjs";
import {
  barrierRetries,
  bootstrap,
  orphanBoundaries,
  runtime,
  streamAndLifetime,
} from "./runtime.mjs";
import { verifySourceMap } from "./source-map.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    "product-root": { type: "string" },
    "evidence-parent": { type: "string" },
    "candidate-revision": { type: "string" },
    "model-only": { type: "boolean", default: false },
    "current-only": { type: "boolean", default: false },
  },
});
const runnerRoot = resolve(directory, "../../..");
const root = resolve(values["product-root"] ?? runnerRoot);
const currentOnly = values["current-only"];
const guarded = !values["model-only"];
const nativeSourceSuiteTimeout = 25 * 60_000;
if (guarded)
  assert.equal(root, runnerRoot, "Guarded proof requires the runner checkout");
if (currentOnly) {
  assert.ok(values["model-only"], "--current-only requires --model-only");
  assert.match(
    values["candidate-revision"] ?? "",
    /^[a-f0-9]{40}$/u,
    "--current-only requires a full --candidate-revision",
  );
  assert.equal(root, runnerRoot, "--current-only requires the runner checkout");
}
const parent = await realpath(values["evidence-parent"] ?? tmpdir());
const evidenceRelative = relative(root, parent);
assert.ok(
  isAbsolute(parent) &&
    (isAbsolute(evidenceRelative) ||
      evidenceRelative === ".." ||
      evidenceRelative.startsWith(`..${sep}`)),
  "Evidence remains outside repository",
);
assert.ok(
  Number(process.versions.node.split(".")[0]) >= 24,
  "Node 24 or later required",
);
const evidence = await mkdtemp(join(parent, "control-publication-"));
await chmod(evidence, 0o700);
const result = {
  evidence,
  outcome: "running",
  ...(guarded
    ? { scope: "guarded-current" }
    : currentOnly
      ? { scope: "current-only" }
      : {}),
  product: {},
  models: [],
  commands: [],
  limitations: [
    "Bounded abstract model, not implementation equivalence or power-loss durability",
    "Native kernel/account/syscall guarantees remain runtime premises",
    "One representative file and intermediate directory; repeated files are runtime schedules",
    "Pending predecessor model chooses the permitted refusal; runtime exercises actual settlement",
    "One crash/restart and one physical replacement; no hostile/distributed writer theorem",
    "Synchronous native calls have no asynchronous worker to survive expiry; runtime schedules keep the product guards active",
  ],
};
function command(
  executable,
  args,
  cwd,
  label,
  env = process.env,
  timeout = 900_000,
) {
  const execution = spawnSync(executable, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout,
    maxBuffer: 64 * 1024 * 1024,
  });
  const stdout = join(evidence, `${label}.stdout`),
    stderr = join(evidence, `${label}.stderr`);
  const item = {
    executable,
    args,
    cwd,
    timeout,
    pid: execution.pid,
    status: execution.status,
    signal: execution.signal,
    error: execution.error?.message,
    stdout,
    stderr,
    aliveAfter: alive(execution.pid),
  };
  result.commands.push(item);
  return {
    ...item,
    output: execution.stdout + execution.stderr,
    persist: async () => {
      await writeFile(stdout, execution.stdout ?? "");
      await writeFile(stderr, execution.stderr ?? "");
    },
  };
}
async function checked(executable, args, cwd, label, env, timeout) {
  const value = command(executable, args, cwd, label, env, timeout);
  await value.persist();
  assert.equal(value.error, undefined, `${label}: ${value.error}`);
  assert.equal(value.status, 0, value.output);
  return value;
}
function currentApplicability(recorded, observed) {
  const matches = [];
  const drift = [];
  for (const file of Object.keys(recorded))
    (recorded[file] === observed[file] ? matches : drift).push(file);
  return { matches, drift };
}
async function historicalAvailability(revision, label) {
  assert.match(revision, /^[a-f0-9]{40}$/u, "Full historical revision");
  const probe = command(
    "git",
    ["rev-parse", "--verify", "--quiet", `${revision}^{commit}`],
    root,
    `historical-${label}-availability`,
    { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1" },
  );
  await probe.persist();
  assert.equal(probe.error, undefined, probe.output);
  assert.ok(probe.status === 0 || probe.status === 1, probe.output);
  if (probe.status === 0) assert.equal(probe.output.trim(), revision);
  return {
    revision,
    availability: probe.status === 0 ? "present-local" : "unavailable",
  };
}
process.stdout.write(`Evidence ${evidence}\n`);
try {
  const git = await checked("git", ["rev-parse", "HEAD"], root, "revision");
  const revision = git.output.trim();
  assert.match(revision, /^[a-f0-9]{40}$/);
  const status = await checked(
    "git",
    ["status", "--porcelain", "--untracked-files=all"],
    root,
    "working-tree",
  );
  assert.equal(
    status.output,
    "",
    "Verification requires a clean committed checkout",
  );
  const coverage = JSON.parse(
    await readFile(join(directory, "coverage.json"), "utf8"),
  );
  const expectedSourceHashes =
    coverage.guardedRun?.sourceHashes ??
    (currentOnly ? coverage.sourceHashes : undefined);
  assert.ok(
    expectedSourceHashes && Object.keys(expectedSourceHashes).length > 0,
    "Current source bindings are required",
  );
  const sourceHashes = {};
  for (const file of Object.keys(expectedSourceHashes))
    sourceHashes[file] = hash(await readFile(join(root, file)));
  if (values["candidate-revision"])
    assert.equal(
      revision,
      values["candidate-revision"],
      "Exact candidate HEAD",
    );
  if (!currentOnly)
    assert.deepEqual(
      sourceHashes,
      expectedSourceHashes,
      "Covered product source drift requires formal maintenance",
    );
  const mapping = JSON.parse(
    await readFile(join(directory, "code-model-map.json"), "utf8"),
  );
  const candidateNavigation = mapping.candidatePropertyNavigation;
  assert.ok(candidateNavigation, "Current property navigation is required");
  const seed = JSON.parse(
    await readFile(
      join(root, ".agents/skills/seed-ownership/coverage.json"),
      "utf8",
    ),
  );
  const expectedSeedHashes = seed.guardedRun?.sourceHashes;
  assert.ok(
    expectedSeedHashes && Object.keys(expectedSeedHashes).length > 0,
    "Guarded Seed source bindings are required",
  );
  const seedFiles = guarded ? Object.keys(expectedSeedHashes) : seed.files;
  const seedBindings = Object.fromEntries(
    seedFiles.map((file) => [file, expectedSeedHashes[file]]),
  );
  const seedHashes = {};
  for (const file of seedFiles)
    seedHashes[file] = hash(await readFile(join(root, file)));
  if (!currentOnly)
    assert.deepEqual(
      seedHashes,
      seedBindings,
      "Current guarded Seed applicability",
    );
  result.product = {
    revision,
    syncRevision: coverage.syncRevision,
    guardedProductRevision: coverage.guardedRun?.productRevision,
    sourceHashes,
    ...(currentOnly
      ? {
          applicability: currentApplicability(
            expectedSourceHashes,
            sourceHashes,
          ),
        }
      : {}),
    seed: {
      files: seedFiles.length,
      syncRevision: seed.syncRevision,
      guardedProductRevision: seed.guardedRun.productRevision,
      sourceHashes: seedHashes,
      outcome: "current-guarded-applicability-only",
      ...(currentOnly
        ? { applicability: currentApplicability(seedBindings, seedHashes) }
        : {}),
      directRepairAuthorityMaintenance: seed.directRepairAuthorityMaintenance,
    },
  };
  const { mutants, ...currentMapping } = mapping;
  assert.ok(Array.isArray(mutants) && mutants.length > 0);
  result.sourceMap = await verifySourceMap({ root, mapping: currentMapping });
  result.historical = {
    verification: "not-run",
    publicationRevision: mapping.productRevision,
    seedRevision: seed.syncRevision,
    ...(currentOnly
      ? {
          mutationSource: await historicalAvailability(
            mapping.productRevision,
            "mutation-source",
          ),
          navigationAncestor: await historicalAvailability(
            candidateNavigation.productRevision,
            "navigation-ancestor",
          ),
          seedSource: await historicalAvailability(
            seed.syncRevision,
            "seed-source",
          ),
        }
      : {}),
  };
  const verificationFiles = [
    "ControlPublication.tla",
    "normal.cfg",
    "run.mjs",
    "runtime.mjs",
    "fixture.mjs",
    "SKILL.md",
    "coverage.json",
    "coverage.md",
    "MixedAdmission.tla",
    "NativeSelectorMove.tla",
    "NativeCopyAdmission.tla",
    "NativeReceiptSlot.tla",
    "ExternalCatalogPreflight.tla",
    "ExternalCatalogBootstrap.tla",
    "ExternalCatalogSourceAdmission.tla",
    "external-catalog-preflight.cfg",
    "external-catalog-preflight-ignore-identity.cfg",
    "external-catalog-preflight-chart.mmd",
    "external-catalog-bootstrap.cfg",
    "external-catalog-bootstrap-ignore-pin.cfg",
    "external-catalog-bootstrap-chart.mmd",
    "external-catalog-source-admission.cfg",
    "external-catalog-source-admission-ignore-prefix.cfg",
    "external-catalog-source-admission-ignore-captured-scope.cfg",
    "external-catalog-source-admission-chart.mmd",
    "ExternalCatalogGeneratedGenesis.tla",
    "external-catalog-generated-genesis.cfg",
    "external-catalog-generated-genesis-ignore-fence.cfg",
    "external-catalog-generated-genesis-ignore-target.cfg",
    "external-catalog-generated-genesis-view.mjs",
    "external-catalog-generated-genesis-chart.mmd",
    "ExternalCatalogNamedPlacement.tla",
    "external-catalog-named-placement.cfg",
    "external-catalog-named-placement-ignore-order.cfg",
    "external-catalog-named-placement-ignore-donor.cfg",
    "external-catalog-named-placement-ignore-finder.cfg",
    "external-catalog-named-placement-view.mjs",
    "external-catalog-named-placement-chart.mmd",
    "GeneratedContract9Genesis.tla",
    "generated-contract9-genesis.cfg",
    "generated-contract9-ignore-genesis.cfg",
    "generated-contract9-wrong-head.cfg",
    "generated-contract9-ignore-native-evidence.cfg",
    "generated-contract9-reconcile-before-qualification.cfg",
    "generated-contract9-ignore-named-placements.cfg",
    "generated-contract9-ignore-older-bundle-fence.cfg",
    "generated-contract9-genesis-chart.mmd",
    "generated-contract9-genesis-view.mjs",
    "native-receipt-chart.cfg",
    "native-receipt-chart.mmd",
    "native-receipt-view.mjs",
    "native-copy-chart.cfg",
    "native-copy-chart.mmd",
    "native-copy-view.mjs",
    "native-models.mjs",
    "native-fixture.mjs",
    "native-capacity.mjs",
    "native-package.mjs",
    "code-model-map.json",
    "scanner-binding.mjs",
    "source-map.mjs",
  ];
  result.verificationHashes = {};
  for (const file of verificationFiles)
    result.verificationHashes[file] = hash(
      await readFile(join(directory, file)),
    );
  const tool = await preparePinnedTlc({
    evidence,
    overrideJar: process.env.TLA2TOOLS_JAR,
  });
  result.tool = tool;
  const java = process.env.JAVA ?? "/opt/homebrew/opt/openjdk@21/bin/java";
  const environment = tlcJavaEnvironment(evidence);
  const javaArgs = [`-Djava.io.tmpdir=${evidence}`, "-XX:-UsePerfData"];
  const javaVersion = await checked(
    java,
    [...javaArgs, "-version"],
    evidence,
    "java-version",
    environment,
  );
  assert.match(javaVersion.output, /version "21\./);
  const properties =
    "OneOwner SelectedComplete SuccessAfterReadback PredecessorSettled ExpectedHead SameOldHead OutstandingOwned NoUnclaimedUse OrphanRetention";
  for (const [name, alias, broken, invariants, expectedFailure] of [
    [
      "all-source-properties",
      false,
      "none",
      `${properties} ParentBarrierBeforeUse`,
      null,
    ],
    ["remaining-safety", false, "none", properties, null],
    ["alias-conflicting-aggregate", true, "none", properties, null],
    ["broken-namespace", true, "namespace", "OneOwner", "OneOwner"],
    [
      "broken-complete",
      false,
      "complete",
      "SelectedComplete",
      "SelectedComplete",
    ],
    [
      "broken-predecessor",
      true,
      "predecessor",
      "PredecessorSettled",
      "PredecessorSettled",
    ],
    [
      "broken-expected-head",
      true,
      "expected",
      "ExpectedHead SameOldHead",
      "ExpectedHead",
    ],
    [
      "broken-parent-barrier",
      false,
      "parent-barrier",
      "ParentBarrierBeforeUse",
      "ParentBarrierBeforeUse",
    ],
    [
      "broken-unclaimed-adoption",
      false,
      "orphan",
      "NoUnclaimedUse",
      "NoUnclaimedUse",
    ],
    ["broken-same-old-head", true, "expected", "SameOldHead", "SameOldHead"],
  ]) {
    const model = join(evidence, name);
    await mkdir(model, { mode: 0o700 });
    await cp(
      join(directory, "ControlPublication.tla"),
      join(model, "ControlPublication.tla"),
    );
    await writeFile(
      join(model, "model.cfg"),
      `SPECIFICATION Spec\nCONSTANTS Alias = ${alias ? "TRUE" : "FALSE"}\nBroken = "${broken}"\nINVARIANTS ${invariants}\nCHECK_DEADLOCK FALSE\n`,
    );
    const run = command(
      java,
      [
        ...javaArgs,
        "-XX:+UseParallelGC",
        "-cp",
        tool.jar,
        "tlc2.TLC",
        "-workers",
        "1",
        "-config",
        "model.cfg",
        "-metadir",
        join(model, "states"),
        "ControlPublication.tla",
      ],
      model,
      name,
      environment,
    );
    await run.persist();
    if (name === "broken-same-old-head")
      assert.doesNotMatch(
        run.output,
        /<Crash\(/,
        "Fresh competing-call counterexample requires no crash",
      );
    if (expectedFailure) {
      assert.match(
        run.output,
        new RegExp(`Invariant ${expectedFailure} is violated`),
        run.output,
      );
      assert.notEqual(run.status, 0);
    } else {
      assert.equal(run.status, 0, run.output);
      assert.match(
        run.output,
        /Model checking completed\. No error has been found/,
      );
    }
    result.models.push({
      name,
      alias,
      broken,
      invariants: invariants.split(" "),
      expectedFailure,
      outcome: expectedFailure
        ? name === "all-source-properties"
          ? "bug"
          : "required-counterexample"
        : "passed",
      evidence: model,
      stdout: run.stdout,
      shortestTrace: run.output.match(/State \d+: <[^>]+>/g) ?? [],
      counts: run.output.match(
        /\d+ states generated, \d+ distinct states found[^\n]*/,
      )?.[0],
    });
  }
  const modelTools = {
    directory,
    evidence,
    java,
    javaArgs,
    tool,
    environment,
    command,
  };
  result.nativeModels = await runPublicationModelCases({
    ...modelTools,
    cases: nativeModelCases,
    progressFile: "native-models-progress.json",
  });
  result.generatedContract9Models = await runPublicationModelCases({
    ...modelTools,
    cases: generatedContract9Cases,
    progressFile: "generated-contract9-models-progress.json",
  });
  result.externalCatalogModels = await runPublicationModelCases({
    ...modelTools,
    cases: externalCatalogCases,
    progressFile: "external-catalog-models-progress.json",
  });
  if (guarded) {
    assert.equal(
      process.platform,
      "darwin",
      "Fixed-anchor native proof requires Darwin",
    );
    const clang = await checked(
      "xcrun",
      ["clang++", "--version"],
      root,
      "clang-version",
    );
    const header = resolve(
      dirname(await realpath(process.execPath)),
      "../include/node/node_api.h",
    );
    result.nativeToolchain = {
      node: process.version,
      executable: process.execPath,
      platform: process.platform,
      arch: process.arch,
      napi: 8,
      esbuildVersion,
      header,
      headerSha256: hash(await readFile(header)),
      packageLockSha256: hash(await readFile(join(root, "package-lock.json"))),
      clang: clang.stdout,
    };
    await checked("npm", ["run", "build"], root, "build");
    await checked(
      process.execPath,
      [
        "dist/src/cli.js",
        "capabilities",
        "health",
        "--json",
        "--log",
        join(evidence, "health.json"),
      ],
      root,
      "health",
    );
    const health = JSON.parse(
      await readFile(join(evidence, "health.json"), "utf8"),
    );
    for (const action of ["node", "npm"])
      assert.equal(
        health.tools.find((tool) => tool.action === action)?.outcome,
        "passed",
        `Required ${action} health`,
      );
    result.health = health;
    await checked(
      process.execPath,
      ["--test", "dist/test/controls-publication/capacity.test.js"],
      root,
      "numeric-event-limits",
    );
    for (const suite of [
      "bootstrap-request",
      "contract9-generated-genesis",
      "contract9-native-evidence",
      "generated-pending-host",
      "native-policy",
      "native-source",
      "native-policy-admission",
      "native-policy-boundary",
      "runtime-consistency",
      "policy-roots",
      "host-results",
      "packaged-policy",
    ]) {
      const tests = await checked(
        process.execPath,
        [
          "--test",
          "--test-reporter=tap",
          "--test-concurrency=1",
          `dist/test/controls-publication/${suite}.test.js`,
        ],
        root,
        `native-public-contract-${suite}`,
        process.env,
        suite === "native-source" ? nativeSourceSuiteTimeout : undefined,
      );
      if (suite === "native-source") {
        assert.match(
          tests.output,
          /^ok \d+ - uses the native owner and configured exclusions through loopback MCP$/mu,
        );
        result.nativeMcpLoopbackClosure = "verified-by-fixture";
      }
    }
    await checked(
      process.execPath,
      [
        "--test",
        "--test-name-pattern=replays the original near",
        "dist/test/controls-publication/replay-capacity.test.js",
      ],
      root,
      "native-repeated-history",
    );
    result.runtime = await runtime(root, evidence);
    result.bootstrap = await bootstrap(root, evidence);
    result.orphanBoundaries = await orphanBoundaries(root, evidence);
    result.barrierRetries = await barrierRetries(root, evidence);
    result.snapshotLifetime = await streamAndLifetime(root, evidence);
    const journey = await checked(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import {runPublicationJourney} from './dist/test/controls-publication/journey.js';console.log(await runPublicationJourney(${JSON.stringify(process.env.TMPDIR ?? tmpdir())}));`,
      ],
      root,
      "public-cli-mcp-extracted",
    );
    const journeyEvidence = journey.output.trim().split("\n").at(-1);
    result.publicJourney = {
      evidence: journeyEvidence,
      result: JSON.parse(
        await readFile(join(journeyEvidence, "result.json"), "utf8"),
      ),
      processes: JSON.parse(
        await readFile(join(journeyEvidence, "processes.json"), "utf8"),
      ),
    };
    assert.equal(result.publicJourney.result.complete, true);
    assert.ok(
      result.publicJourney.processes.every(commandCompleted),
      "Every public journey command recorded termination",
    );
    assert.ok(
      result.runtime.schedules.every(
        (schedule) => schedule.outcome === "passed",
      ),
      "All mapped publication boundaries reached",
    );
    assert.ok(
      result.runtime.coverage.every((edge) =>
        result.runtime.schedules.some(
          (schedule) =>
            schedule.key === edge.key && schedule.outcome === "passed",
        ),
      ),
      "Every observed boundary has a passing interrupted/restored schedule",
    );
    const finalStatus = await checked(
      "git",
      ["status", "--porcelain", "--untracked-files=all"],
      root,
      "final-working-tree",
    );
    assert.equal(
      finalStatus.output,
      "",
      "Verification checkout remained clean",
    );
    const finalRevision = await checked(
      "git",
      ["rev-parse", "HEAD"],
      root,
      "final-revision",
    );
    assert.equal(
      finalRevision.output.trim(),
      revision,
      "Verification HEAD remained unchanged",
    );
    for (const [file, expected] of Object.entries(result.verificationHashes))
      assert.equal(
        hash(await readFile(join(directory, file))),
        expected,
        `Verification file remained unchanged ${file}`,
      );
    result.outcome =
      result.models.some((model) => model.outcome === "bug") ||
      result.barrierRetries.some((check) => check.outcome === "bug")
        ? "bug"
        : "passed";
  } else result.outcome = "model-only";
} catch (error) {
  result.outcome = "failed";
  result.error = error.stack;
} finally {
  stop();
  result.teardown = {
    directPids: result.commands.map((command) => ({
      pid: command.pid,
      alive: command.aliveAfter,
    })),
    nativeMcpLoopbackClosure: result.nativeMcpLoopbackClosure ?? "unobserved",
    retainedAtOriginalPaths: true,
  };
  if (result.outcome === "passed" && !result.commands.every(commandCompleted)) {
    result.outcome = "failed";
    result.error =
      "An owned direct command survived its completion observation.";
  }
  await writeFile(
    join(evidence, "results.json"),
    JSON.stringify(result, null, 2),
  );
  process.stdout.write(
    `Outcome ${result.outcome}\nResult ${join(evidence, "results.json")}\n`,
  );
  if (result.outcome !== "passed") process.exitCode = 1;
}
