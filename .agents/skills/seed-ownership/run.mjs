import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { preparePinnedTlc, tlcJavaEnvironment } from "./tlc-toolchain.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const skillRoot = resolve(directory, "../../..");
const guardedVerificationFiles = [
  "run.mjs",
  "probes.mjs",
  "repair-owner-probe.mjs",
  "curation-owner-probe.mjs",
  "tlc-toolchain.mjs",
  "vendor/tla2tools.jar",
  "SeedOwnership.tla",
  "JournalMutationOwnership.tla",
  "ConcurrentSeedJournal.tla",
  "CurationRegisterOwnership.tla",
  "absent.cfg",
  "partial.cfg",
  "concurrent.cfg",
  "journal-owner-same.cfg",
  "journal-owner-independent.cfg",
];
const invariants = [
  "ClaimBeforeStageEffect",
  "NoForeignDeletion",
  "NoEscapedWriteAtGuardedBoundary",
  "NoAdoptionFromPathOrBytes",
  "CompletionRequiresVerifiedPublicationAndCleanup",
];
const { values } = parseArgs({
  options: {
    "product-root": { type: "string" },
    "evidence-parent": { type: "string" },
    "candidate-revision": { type: "string" },
    "model-only": { type: "boolean", default: false },
  },
});
const root = resolve(values["product-root"] ?? skillRoot);
const modelOnly = values["model-only"];
const candidate = values["candidate-revision"];
assert.ok(
  candidate === undefined || !modelOnly,
  "candidate requires a full run",
);
const parent = values["evidence-parent"] ?? tmpdir();
assert.ok(
  parent && isAbsolute(parent),
  "evidence parent must be an existing absolute OS temporary path",
);
const canonicalParent = await realpath(parent);
const canonicalTemp = await realpath(tmpdir());
const unixTemp = await realpath("/tmp");
assert.ok(
  within(canonicalTemp, canonicalParent) || within(unixTemp, canonicalParent),
  "evidence stays in an OS temporary directory",
);
const evidence = await mkdtemp(join(canonicalParent, "seed-ownership-"));
const verification = join(evidence, "verification");
await cp(directory, verification, { recursive: true });
const results = {
  evidence,
  outcome: "running",
  models: [],
  product: [],
  commands: [],
};
const started = performance.now();
process.stdout.write(`Evidence ${evidence}\n`);

try {
  const tlc = await preparePinnedTlc({
    evidence,
    overrideJar: process.env.TLA2TOOLS_JAR,
  });
  results.toolchain = tlc;
  const jar = tlc.jar;
  const java = process.env.JAVA ?? "java";
  const javaEnvironment = tlcJavaEnvironment(evidence);
  const javaArgs = [`-Djava.io.tmpdir=${evidence}`, "-XX:-UsePerfData"];
  const version = await command(
    java,
    [...javaArgs, "-version"],
    evidence,
    "java-version",
    evidence,
    false,
    javaEnvironment,
  );
  assert.match(version.output, /version "21\./u, "Java 21 required");
  const help = await command(
    java,
    [...javaArgs, "-cp", jar, "tlc2.TLC", "-help"],
    evidence,
    "tlc-version",
    evidence,
    true,
    javaEnvironment,
  );
  assert.equal(help.code, 1, "pinned TLC help exit");
  assert.ok(
    help.output.split(/\r?\n/u).includes(tlc.identity.helpBanner),
    "pinned TLC version banner",
  );
  const coverage = JSON.parse(
    await readFile(join(verification, "coverage.json"), "utf8"),
  );
  results.sourceRevision = (
    await command("git", ["rev-parse", "HEAD"], root, "head", evidence)
  ).output.trim();
  results.historicalProofRevision = coverage.syncRevision;
  results.syncRevision = coverage.guardedRun?.productRevision;
  results.directRepairAuthorityMaintenance =
    coverage.directRepairAuthorityMaintenance;
  if (!modelOnly) {
    const revision = candidate ?? coverage.guardedRun?.productRevision;
    assert.equal(
      typeof revision,
      "string",
      "guarded verification has no checked product revision; complete source maintenance first",
    );
    assert.match(revision, /^[a-f0-9]{40}$/u, "full product commit required");
    if (candidate !== undefined) {
      assert.equal(
        candidate,
        results.sourceRevision,
        "candidate must be product HEAD",
      );
      results.candidateRevision = candidate;
    }
    const files = await guardedFiles(coverage.files);
    results.sourceHashes = await sourceHashes(files);
    for (const name of guardedVerificationFiles) {
      assert.equal(
        results.sourceHashes[`.agents/skills/seed-ownership/${name}`],
        await hashFile(join(verification, name)),
        `active verification differs from product source: ${name}`,
      );
    }
    if (candidate === undefined) {
      assert.deepEqual(
        results.sourceHashes,
        coverage.guardedRun.sourceHashes,
        "covered source binding changed; follow skill maintenance before advancing coverage.json",
      );
    }
    const dirty = await command(
      "git",
      ["status", "--porcelain"],
      root,
      "covered-dirty",
      evidence,
    );
    assert.equal(
      dirty.output,
      "",
      "commit or isolate changes before checking an exact revision",
    );
  }
  async function model(name, config, module, expected) {
    const path = join(evidence, `${name}.cfg`);
    await writeFile(path, config);
    const run = await command(
      java,
      [
        ...javaArgs,
        "-XX:+UseParallelGC",
        "-Xmx1g",
        "-cp",
        jar,
        "tlc2.TLC",
        "-workers",
        "1",
        "-metadir",
        join(evidence, `${name}-states`),
        "-config",
        path,
        module,
      ],
      verification,
      name,
      evidence,
      true,
      javaEnvironment,
    );
    assert.ok(
      run.output.split(/\r?\n/u).includes(tlc.identity.banner),
      `${name} pinned TLC banner`,
    );
    const states = [
      ...run.output.matchAll(
        /^([\d,]+) states generated, ([\d,]+) distinct states found, ([\d,]+) states left on queue\.$/gmu,
      ),
    ].at(-1);
    assert.ok(states, `${name} requires a final native state summary`);
    if (expected === undefined) {
      assert.equal(run.code, 0, `${name} TLC execution failed`);
      assert.match(
        run.output,
        /^Model checking completed\. No error has been found\.$/mu,
      );
      assert.equal(states[3], "0", `${name} must exhaust the BFS queue`);
    } else {
      assert.equal(
        run.code,
        12,
        `${name} requires a TLC invariant counterexample`,
      );
      const violations = [
        ...run.output.matchAll(/^Error: Invariant (\w+) is violated\.$/gmu),
      ].map((match) => match[1]);
      assert.deepEqual(
        violations,
        [expected],
        `${name} must fail the predicted invariant`,
      );
      assert.match(
        run.output,
        /^Error: The behavior up to this point is:\r?\nState 1: /mu,
        `${name} requires a real counterexample trace`,
      );
    }
    results.models.push({
      name,
      outcome: expected ? "expected-counterexample" : "passed",
      expected,
      generated: states[1],
      distinct: states[2],
      queued: states[3],
      configSha256: createHash("sha256").update(config).digest("hex"),
      moduleSha256: createHash("sha256")
        .update(await readFile(join(verification, module)))
        .digest("hex"),
      logSha256: createHash("sha256").update(run.output).digest("hex"),
      log: join(evidence, `${name}.log`),
      durationMs: run.durationMs,
    });
    await save();
    process.stdout.write(
      `${name} ${expected ? "expected counterexample" : "passed"}\n`,
    );
  }
  const base = await readFile(join(verification, "absent.cfg"), "utf8");
  await model("absent", base, "SeedOwnership.tla");
  await model(
    "partial",
    await readFile(join(verification, "partial.cfg"), "utf8"),
    "SeedOwnership.tla",
  );
  for (const [broken, invariant] of [
    ["claim", invariants[0]],
    ["delete", invariants[1]],
    ["escape", invariants[2]],
    ["adopt", invariants[3]],
    ["complete", invariants[4]],
  ]) {
    const config = `SPECIFICATION Spec\nCHECK_DEADLOCK FALSE\nCONSTANTS PartialTarget = FALSE Environment = "boundary" Broken = "${broken}" MaxFaults = 1\nINVARIANT ${invariant}\n`;
    await model(`broken-${broken}`, config, "SeedOwnership.tla", invariant);
  }
  await model(
    "syscall-swaps",
    `SPECIFICATION Spec\nCHECK_DEADLOCK FALSE\nCONSTANTS PartialTarget = FALSE Environment = "syscall" Broken = "none" MaxFaults = 1\nINVARIANT ${invariants[2]}\n`,
    "SeedOwnership.tla",
    invariants[2],
  );
  await model(
    "concurrent-writers",
    await readFile(join(verification, "concurrent.cfg"), "utf8"),
    "ConcurrentSeedJournal.tla",
    "UniqueSequence",
  );
  for (const binding of ["same", "independent"])
    await model(
      `journal-owner-${binding}`,
      await readFile(
        join(verification, `journal-owner-${binding}.cfg`),
        "utf8",
      ),
      "JournalMutationOwnership.tla",
    );
  for (const [broken, invariant] of [
    ["bypass", "UniqueSequence"],
    ["early-release", "ExclusiveCallbacks"],
  ])
    await model(
      `broken-owner-${broken}`,
      `SPECIFICATION Spec\nCHECK_DEADLOCK FALSE\nCONSTANTS Binding = "same" Broken = "${broken}"\nINVARIANT ${invariant}\n`,
      "JournalMutationOwnership.tla",
      invariant,
    );
  const curationInvariants = [
    "CurationAppendPreserved",
    "CurationNoStaleReplacement",
  ];
  for (const binding of ["same", "independent"])
    await model(
      `curation-${binding}`,
      `SPECIFICATION Spec\nCHECK_DEADLOCK FALSE\nCONSTANTS Binding = "${binding}" Broken = "none"\n${curationInvariants.map((name) => `INVARIANT ${name}\n`).join("")}`,
      "CurationRegisterOwnership.tla",
    );
  for (const broken of ["bypass", "early-release"])
    for (const invariant of curationInvariants)
      await model(
        `broken-curation-${broken}-${invariant}`,
        `SPECIFICATION Spec\nCHECK_DEADLOCK FALSE\nCONSTANTS Binding = "same" Broken = "${broken}"\nINVARIANT ${invariant}\n`,
        "CurationRegisterOwnership.tla",
        invariant,
      );
  if (modelOnly) results.outcome = "model-only";
  else {
    assert.equal(
      (
        await command(
          "git",
          ["rev-parse", "HEAD"],
          root,
          "pre-build-head",
          evidence,
        )
      ).output.trim(),
      results.sourceRevision,
      "product head changed during the model run",
    );
    await command("npm", ["run", "build"], root, "build", evidence);
    const prerequisites = await command(
      process.execPath,
      [
        "--test",
        "--test-reporter=tap",
        "--test-name-pattern=rejects coerced|resumes interrupted exact cleanup|inode exceeds numeric precision",
        "dist/test/mounted/seed-mounted-module.test.js",
        "dist/test/mounted/seed-mounted-research-project.test.js",
      ],
      root,
      "protocol-prerequisites",
      evidence,
    );
    for (const line of ["# tests 4", "# pass 4", "# fail 0", "# skipped 0"])
      assert.ok(
        prerequisites.output.includes(`${line}\n`),
        `protocol prerequisites require ${line}`,
      );
    results.protocolPrerequisites = {
      outcome: "passed",
      tests: 4,
      durationMs: prerequisites.durationMs,
      log: join(evidence, "protocol-prerequisites.log"),
    };
    results.journalOwnership = await ownershipProtocols(
      root,
      "journal-ownership",
    );
    results.repairOwnership = await repairOwnership(root, "repair-ownership");
    results.curationOwnership = await curationProbe(root, "curation-ownership");
    results.product = await schedules(root, "baseline");
    await save();
    assert.equal(
      (
        await command(
          "git",
          ["rev-parse", "HEAD"],
          root,
          "post-probe-head",
          evidence,
        )
      ).output.trim(),
      results.sourceRevision,
      "product head changed during compiled schedules",
    );
    assert.ok(
      results.product.length === 34 &&
        results.product.every(({ outcome }) => outcome === "passed"),
      "compiled product schedules failed; inspect baseline/results.json",
    );
    const finalFiles = await guardedFiles(coverage.files);
    await command(
      "git",
      ["diff", "--exit-code", "HEAD", "--", ...finalFiles],
      root,
      "final-covered-clean",
      evidence,
    );
    results.finalSourceRevision = (
      await command("git", ["rev-parse", "HEAD"], root, "final-head", evidence)
    ).output.trim();
    assert.equal(
      results.finalSourceRevision,
      results.sourceRevision,
      "product HEAD changed during guarded verification",
    );
    results.finalSourceHashes = await sourceHashes(finalFiles);
    assert.deepEqual(
      results.finalSourceHashes,
      results.sourceHashes,
      "covered source changed during verification",
    );
    assert.equal(
      (
        await command(
          "git",
          ["status", "--porcelain"],
          root,
          "final-product-clean",
          evidence,
        )
      ).output,
      "",
      "product changed during verification",
    );
    results.outcome = "passed";
  }
} catch (error) {
  results.outcome = "failed";
  results.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  results.survivingPids = results.commands
    .map(({ pid }) => pid)
    .filter((pid) => {
      if (pid === undefined) return false;
      try {
        process.kill(pid, 0);
        return true;
      } catch (error) {
        if (error.code === "ESRCH") return false;
        throw error;
      }
    });
  if (results.survivingPids.length > 0) {
    results.outcome = "failed";
    results.error = "verification commands left surviving child PIDs";
    process.exitCode = 1;
  }
  results.durationMs = Math.round(performance.now() - started);
  await save();
  process.stdout.write(
    `${results.outcome} ${join(evidence, "results.json")}\n`,
  );
}

function within(parentPath, candidate) {
  const path = relative(parentPath, candidate);
  return (
    path === "" ||
    (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path))
  );
}
function save() {
  return writeFile(
    join(evidence, "results.json"),
    `${JSON.stringify(results, null, 2)}\n`,
  );
}

async function guardedFiles(productFiles) {
  const inputs = await Promise.all(
    ["seed-templates", "test/fixtures", "test/support"].map(ordinaryInputFiles),
  );
  return [
    ...new Set([
      ...productFiles,
      "package.json",
      "package-lock.json",
      "tsconfig.json",
      "scripts/check-control-publication-imports.mjs",
      "scripts/clean-build-output.mjs",
      "scripts/build-native-inventory.mjs",
      "scripts/build-control-publication-native.mjs",
      "scripts/build-module-verification-release.mjs",
      "scripts/build-control-publication-release.mjs",
      "scripts/build-control-publication-integrity.mjs",
      "src/checksum.ts",
      "src/cli.ts",
      "src/config/index.ts",
      "src/conformance/control-paths.ts",
      "src/conformance/index.ts",
      "src/contract/load-module-contract.ts",
      "src/contract/load-research-project-contract.ts",
      "src/contract/pinned-documents.ts",
      "src/contract/seed-source-template-path.ts",
      "src/mounted/index.ts",
      "src/mounted/research-project-seed-target-state.ts",
      "src/seed/index.ts",
      "test/mounted/journal-mutation-owner.test.ts",
      "test/mounted/seed-mounted-research-project.test.ts",
      "test/repair/fixtures.ts",
      "test/repair/repair-journal-ownership.test.ts",
      ...inputs.flat(),
      ...guardedVerificationFiles.map(
        (path) => `.agents/skills/seed-ownership/${path}`,
      ),
    ]),
  ];
}

async function ordinaryInputFiles(directory) {
  const source = join(root, directory);
  assert.equal(
    await realpath(source),
    source,
    `exact ${directory} root required`,
  );
  const entries = await readdir(source, {
    recursive: true,
    withFileTypes: true,
  });
  assert.ok(
    entries.every((entry) => entry.isDirectory() || entry.isFile()),
    `${directory} must contain only ordinary directories and files`,
  );
  const paths = entries
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) =>
      relative(root, join(parentPath, name)).split(sep).join("/"),
    )
    .sort();
  assert.ok(paths.length > 0, `${directory} bindings required`);
  return paths;
}

async function hashFile(path) {
  return createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
}

async function sourceHashes(files) {
  assert.ok(Array.isArray(files) && files.length > 0, "covered files required");
  assert.ok(files.every((path) => typeof path === "string"));
  assert.equal(new Set(files).size, files.length, "covered files are unique");
  return Object.fromEntries(
    await Promise.all(
      files.map(async (path) => [path, await hashFile(join(root, path))]),
    ),
  );
}

async function schedules(productRoot, name) {
  const destination = join(evidence, name);
  const run = await command(
    process.execPath,
    [join(verification, "probes.mjs"), productRoot, destination],
    productRoot,
    `${name}-schedules`,
    evidence,
    true,
  );
  const cases = JSON.parse(
    await readFile(join(destination, "results.json"), "utf8"),
  );
  assert.equal(
    run.code,
    cases.some(({ outcome }) => outcome !== "passed") ? 1 : 0,
    `${name} schedule process must finish normally`,
  );
  return cases;
}

async function ownershipProtocols(productRoot, name) {
  const destination = join(evidence, name);
  await mkdir(destination);
  const run = await command(
    process.execPath,
    [
      "--test",
      "--test-reporter=tap",
      "dist/test/mounted/journal-mutation-owner.test.js",
      "dist/test/cli/journal-ownership-cli.test.js",
      "dist/test/repair/repair-journal-ownership.test.js",
    ],
    productRoot,
    name,
    evidence,
    false,
    { ...process.env, AOS_JOURNAL_EVIDENCE_ROOT: destination },
  );
  const totals =
    /^# tests ([1-9]\d*)\n# suites \d+\n# pass \1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0$/mu.exec(
      run.output,
    );
  assert.ok(totals, "All selected journal tests must pass with no skips");
  const count = Number(totals[1]);
  assert.ok(Number.isSafeInteger(count), "Invalid journal test count");
  return {
    outcome: "passed",
    tests: count,
    fixtures: destination,
    log: join(evidence, `${name}.log`),
    durationMs: run.durationMs,
  };
}

async function repairOwnership(productRoot, name) {
  const destination = join(evidence, name);
  const run = await command(
    process.execPath,
    [join(verification, "repair-owner-probe.mjs"), productRoot, destination],
    productRoot,
    name,
    evidence,
    true,
  );
  const result = JSON.parse(
    await readFile(join(destination, "results.json"), "utf8"),
  );
  assert.equal(run.code, 0);
  assert.equal(result.outcome, "passed");
  return {
    outcome: "passed",
    loserProviderCalls: result.loserCalls.length,
    createAdminCalls: result.calls.filter((call) => call === "create-admin")
      .length,
    fixture: destination,
    log: join(evidence, `${name}.log`),
    durationMs: run.durationMs,
  };
}

async function curationProbe(productRoot, name) {
  const destination = join(evidence, `owner-${name}`);
  const run = await command(
    process.execPath,
    [join(verification, "curation-owner-probe.mjs"), productRoot, destination],
    productRoot,
    name,
    evidence,
  );
  const result = JSON.parse(
    await readFile(join(destination, "results.json"), "utf8"),
  );
  assert.equal(result.outcome, "passed");
  return {
    ...result,
    log: join(evidence, `${name}.log`),
    durationMs: run.durationMs,
  };
}

async function command(
  program,
  args,
  cwd,
  name,
  logs = cwd,
  permitFailure = false,
  environment = process.env,
) {
  const started = performance.now();
  const result = await new Promise((done, reject) => {
    const child = spawn(program, args, {
      cwd,
      env: environment,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (data) => {
      output += data;
    });
    child.stderr.on("data", (data) => {
      output += data;
    });
    child.on("error", reject);
    child.on("close", (code, signal) =>
      done({
        pid: child.pid,
        code,
        signal,
        output,
        durationMs: Math.round(performance.now() - started),
      }),
    );
  });
  await writeFile(join(logs, `${name}.log`), result.output);
  results.commands.push({
    name,
    program,
    args,
    cwd,
    pid: result.pid,
    code: result.code,
    signal: result.signal,
    log: join(logs, `${name}.log`),
    logSha256: createHash("sha256").update(result.output).digest("hex"),
    durationMs: result.durationMs,
  });
  if (!permitFailure)
    assert.equal(
      result.code,
      0,
      `${name} failed; inspect ${join(logs, `${name}.log`)}`,
    );
  return result;
}
