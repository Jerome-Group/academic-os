import assert from "node:assert/strict";
import {
  execFileSync,
  spawnSync,
  type SpawnSyncReturns,
} from "node:child_process";
import {
  chmod,
  cp,
  link,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  readdir,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { encodeCanonicalJson } from "../../src/controls/canonical-json.js";
import type { SupportedModuleData } from "../../src/controls/index.js";
import type {
  CompileResult,
  InstalledReleaseAnchor,
  ReleasePacket,
  RunProof,
  RunResult,
  SnapshotPacket,
} from "../../src/controls/generated/module-verification-1.js";
import {
  binding,
  bytes,
  logicalFile,
  parseVerification,
  valueBinding,
} from "../../src/module-verification/packets.js";
import { fixtureContent } from "../../src/module-verification/synthetic-fixtures.js";
import { generationPath, headPath } from "../controls/fixtures.js";
import { contract9Fixture, known } from "../controls/module-data-fixtures.js";
import {
  verificationControls,
  verificationFixture,
} from "../controls/module-verification-fixtures.js";

const node24 = process.versions.node.startsWith("24.")
  ? process.execPath
  : process.env.ACADEMIC_OS_VERIFICATION_NODE24;
const root = process.cwd();
const node24Skip =
  node24 === undefined
    ? "Set ACADEMIC_OS_VERIFICATION_NODE24 to a verified Node 24 executable."
    : false;

it("binds checkout sources across a dependency alias and refuses escaped release paths", {
  skip: node24Skip,
}, async () => {
  assert.ok(node24);
  const scratch = await mkdtemp(
    join(await realpath(tmpdir()), "module-verification-release-paths-"),
  );
  try {
    const build = join(scratch, "build");
    const releasePath = "dist/src/module-verification/release/package.json";
    const anchorPath = "dist/src/module-verification/release/anchor.json";
    const original = await readFile(join(root, releasePath));
    const current: ReleasePacket = JSON.parse(original.toString("utf8"));
    const paths = new Set([
      ...current.sources.map(({ path }) => path),
      ...current.schemas.map(({ path }) => `src/controls/schemas/${path}`),
      ...current.templates.map(
        ({ path }) => `src/module-verification/templates/${path}`,
      ),
      "package-lock.json",
    ]);
    for (const path of paths) {
      const destination = join(build, path);
      await mkdir(dirname(destination), { recursive: true });
      await cp(join(root, path), destination);
    }
    await cp(join(root, "dist/src"), join(build, "dist/src"), {
      recursive: true,
    });
    const dependencies = join(root, "node_modules");
    const alias = join(build, "node_modules");
    await symlink(dependencies, alias, "dir");
    const recipe = current.toolRecipes[0];
    const args = ["scripts/build-module-verification-release.mjs"];
    if (recipe) {
      const path = join(scratch, "approved-recipe.json");
      await writeFile(path, encodeCanonicalJson(recipe));
      args.push("--latex-recipe", path);
    }
    const rebuild = () =>
      spawnSync(node24, args, {
        cwd: build,
        encoding: "utf8",
        timeout: 30_000,
      });
    const linked = rebuild();
    assert.equal(linked.status, 0, linked.stderr);
    assert.deepEqual(await readFile(join(build, releasePath)), original);

    const overlapping = join(build, "src/mounted/dependencies");
    await mkdir(overlapping, { recursive: true });
    for (const name of ["ajv", "esbuild"])
      await symlink(join(dependencies, name), join(overlapping, name), "dir");
    await unlink(alias);
    await symlink(overlapping, alias, "dir");
    const overlap = rebuild();
    assert.equal(overlap.status, 1, overlap.stderr);
    assert.match(overlap.stderr, /overlaps checkout sources/u);
    assert.deepEqual(await readFile(join(build, releasePath)), original);
    await unlink(alias);
    await symlink(dependencies, alias, "dir");

    const source = join(build, "src/conformance/value-shape.ts");
    const external = join(scratch, "outside-source.ts");
    await cp(source, external);
    await unlink(source);
    await symlink(external, source);
    const escaped = rebuild();
    assert.equal(escaped.status, 1, escaped.stderr);
    assert.match(escaped.stderr, /outside the checkout/u);
    assert.deepEqual(await readFile(join(build, releasePath)), original);

    const anchor: InstalledReleaseAnchor = JSON.parse(
      await readFile(join(build, anchorPath), "utf8"),
    );
    const [first, ...others] = current.sources;
    const invalid: ReleasePacket[] = [
      "../outside-source.ts",
      "src/../outside-source.ts",
      "/outside-source.ts",
    ].map((path) => ({ ...current, sources: [{ ...first, path }, ...others] }));
    const [template, ...otherTemplates] = current.templates;
    invalid.push({
      ...current,
      templates: [
        { ...template, path: "templates//invalid.md" },
        ...otherTemplates,
      ],
    });
    invalid.push({
      ...current,
      toolRecipes: [
        {
          kind: "latex-portable/1",
          engine: "pdflatex",
          version: "synthetic",
          binary: binding(Buffer.from("synthetic binary")),
          distributionManifest: logicalFile("../tool-manifest.json", "{}"),
          arguments: [
            "-interaction=nonstopmode",
            "-halt-on-error",
            "-no-shell-escape",
            "-recorder",
          ],
          environment: "latex-offline/1",
        },
      ],
    });
    for (const unsafe of invalid) {
      const raw = encodeCanonicalJson(unsafe);
      await writeFile(join(build, releasePath), raw);
      await writeFile(
        join(build, anchorPath),
        encodeCanonicalJson({
          ...anchor,
          release: binding(raw),
          sources: valueBinding(unsafe.sources),
          templates: valueBinding(unsafe.templates),
          toolRecipes: valueBinding(unsafe.toolRecipes),
        }),
      );
      const checked: SpawnSyncReturns<string> = spawnSync(
        node24,
        ["dist/src/module-verification/evaluation-status-command.js"],
        {
          cwd: build,
          encoding: "utf8",
          timeout: 15_000,
        },
      );
      assert.equal(checked.status, 2, checked.stderr);
      const refused = JSON.parse(checked.stdout);
      assert.equal(refused.kind, "refused");
      assert.match(
        refused.refusal.diagnostics[0],
        /Invalid relative release resource path/u,
      );
    }
  } finally {
    await rm(scratch, { recursive: true });
  }
});

it("compiles the exact selected synthetic generation and runs the extracted structural doctor", {
  skip: node24Skip,
}, async () => {
  assert.ok(node24);
  assert.match(
    execFileSync(node24, ["--version"], { encoding: "utf8" }),
    /^v24\./u,
  );
  const namingCheck = "verification-check:artifact-name";
  const scratch = await mkdtemp(
    join(await realpath(tmpdir()), "module-verification-structure-"),
  );
  try {
    const installation = join(scratch, "installation");
    const packageDist = join(installation, "dist");
    const fixtures = join(packageDist, "src/module-verification/fixtures");
    const exportRoot = join(scratch, "export");
    const compiled = join(root, "dist", "src");
    const installedAuthority = new Set(
      ["fixtures", "run-retention", "acceptance"].map((directory) =>
        join(compiled, "module-verification", directory),
      ),
    );
    await mkdir(installation, { mode: 0o700 });
    await cp(compiled, join(packageDist, "src"), {
      recursive: true,
      filter: (source) => !installedAuthority.has(source),
    });
    await symlink(
      join(root, "node_modules"),
      join(installation, "node_modules"),
      "dir",
    );
    await writeFile(join(installation, "package.json"), '{"type":"module"}', {
      flag: "wx",
    });
    const anchor: InstalledReleaseAnchor = JSON.parse(
      await readFile(
        join(packageDist, "src/module-verification/release/anchor.json"),
        "utf8",
      ),
    );
    const preferences = logicalFile(
      "docs/preferences.md",
      "Synthetic shared vocabulary.\n",
    );
    const controls = verificationControls().map((control) => {
      if (control.role === "preferences")
        return {
          ...control,
          sharedBundle: {
            ...control.sharedBundle,
            byteSha256: preferences.content.byteSha256,
          },
        };
      if (control.role === "verification" && control.schemaVersion === 2)
        return {
          ...control,
          runtime: anchor.release,
          checks: [
            ...control.checks,
            {
              kind: "naming",
              id: namingCheck,
              artifacts: [{ kind: "artifact", id: "artifact:questions" }],
            },
          ],
        } satisfies typeof control;
      return control;
    });
    const selected = verificationFixture(controls).filter(
      ({ path }) => !path.endsWith("/legacy/source.md"),
    );
    const draft = parseVerification<SnapshotPacket>(
      {
        protocol: "module-verification-observation/1",
        admission: {
          kind: "isolated-synthetic/1",
          fixtureManifest: binding(Buffer.alloc(0)),
        },
        selectedFiles: selected.map(({ path, bytes }) =>
          logicalFile(path, bytes),
        ),
        observations: [],
        scope: {
          kind: "supplied-bytes",
          limitations: ["Synthetic fixture structure."],
        },
        procedurePreferences: [preferences],
        acceptedDecisions: [],
      },
      "SnapshotPacket",
    );
    const manifest = fixtureContent(draft);
    const bound = valueBinding(manifest);
    const packet: SnapshotPacket = {
      ...draft,
      admission: { kind: "isolated-synthetic/1", fixtureManifest: bound },
    };
    const contract9 = contract9Fixture(selected);
    const contract9Draft = parseVerification<SnapshotPacket>(
      {
        ...draft,
        selectedFiles: contract9.map(({ path, bytes }) =>
          logicalFile(path, bytes),
        ),
      },
      "SnapshotPacket",
    );
    const contract9Manifest = fixtureContent(contract9Draft);
    const contract9Binding = valueBinding(contract9Manifest);
    const contract9Packet: SnapshotPacket = {
      ...contract9Draft,
      admission: {
        kind: "isolated-synthetic/1",
        fixtureManifest: contract9Binding,
      },
    };
    await mkdir(fixtures, { mode: 0o700 });
    await writeFile(
      join(fixtures, "accepted-manifests.json"),
      encodeCanonicalJson([bound, contract9Binding]),
      { flag: "wx" },
    );
    await writeFile(
      join(fixtures, bound.byteSha256 + ".json"),
      encodeCanonicalJson(manifest),
      { flag: "wx" },
    );
    await writeFile(
      join(fixtures, `${contract9Binding.byteSha256}.json`),
      encodeCanonicalJson(contract9Manifest),
      { flag: "wx" },
    );
    const command = [
      join(packageDist, "src/cli.js"),
      "module",
      "verification",
      "compile",
      "--input",
      "-",
    ];
    const compile = (input: SnapshotPacket): string =>
      execFileSync(node24, command, {
        input: JSON.stringify(input),
        encoding: "utf8",
        cwd: installation,
        maxBuffer: 8 * 1024 * 1024,
      });
    const original = compile(packet);
    const reordered = structuredClone(packet);
    reordered.selectedFiles.reverse();
    assert.equal(compile(reordered), original);
    const result: CompileResult = JSON.parse(original);
    assert.equal(result.kind, "compiled");
    if (result.kind !== "compiled") throw new Error("Fixture kit is missing.");
    const kit = result.kit;
    const compiledContract9: CompileResult = JSON.parse(
      compile(contract9Packet),
    );
    if (compiledContract9.kind !== "compiled")
      assert.fail(JSON.stringify(compiledContract9));
    const contract9Head = contract9.find(({ path }) => path === headPath);
    const contract9Generation = contract9.find(
      ({ path }) => path === generationPath,
    );
    assert.ok(contract9Head && contract9Generation);
    assert.deepEqual(
      compiledContract9.kit.plan.selectedHead,
      binding(contract9Head.bytes),
    );
    assert.deepEqual(
      compiledContract9.kit.plan.selectedGeneration,
      binding(contract9Generation.bytes),
    );
    assert.notDeepEqual(
      compiledContract9.kit.plan.selectedHead,
      kit.plan.selectedHead,
    );
    assert.ok(
      kit.plan.prerequisites.some(({ kind }) => kind === "missing-subject"),
    );
    assert.ok(
      compiledContract9.kit.plan.prerequisites.every(
        ({ check }) => check !== namingCheck,
      ),
    );
    for (const file of kit.files) {
      const path = join(exportRoot, file.path);
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(path, bytes(file.content), { flag: "wx" });
    }
    for (const [path, refusal] of [
      [join(fixtures, bound.byteSha256 + ".json"), "binding-mismatch"],
      [
        join(packageDist, "src/module-verification/release/package.json"),
        "untrusted-release",
      ],
    ]) {
      assert.ok(path);
      const raw = await readFile(path);
      await writeFile(path, Buffer.concat([raw, Buffer.from("\n")]));
      const attempt: SpawnSyncReturns<string> = spawnSync(node24, command, {
        input: JSON.stringify(packet),
        cwd: installation,
        encoding: "utf8",
      });
      assert.ifError(attempt.error);
      assert.equal(attempt.status, 2);
      assert.equal(JSON.parse(attempt.stdout).refusal.kind, refusal);
      await writeFile(path, raw);
    }
    assert.equal(compile(packet), original);
    const selfNominated = structuredClone(packet);
    selfNominated.procedurePreferences.push(
      logicalFile("new-preference.md", "Synthetic change."),
    );
    selfNominated.admission = {
      kind: "isolated-synthetic/1",
      fixtureManifest: valueBinding(fixtureContent(selfNominated)),
    };
    const refused: SpawnSyncReturns<string> = spawnSync(node24, command, {
      input: JSON.stringify(selfNominated),
      cwd: installation,
      encoding: "utf8",
    });
    assert.ifError(refused.error);
    assert.equal(refused.status, 2);
    assert.equal(JSON.parse(refused.stdout).refusal.kind, "untrusted-fixture");
    const ownerRoot = join(scratch, "retained-runs");
    const installedOwner = join(
      packageDist,
      "src/module-verification/run-retention",
    );
    const excludedRoot = join(scratch, "protected");
    await mkdir(ownerRoot, { mode: 0o700 });
    await mkdir(excludedRoot, { mode: 0o700 });
    await mkdir(installedOwner, { mode: 0o700 });
    const anchorPath = join(installedOwner, "anchor.json");
    async function installOwner(parent: string) {
      const metadata = await stat(parent, { bigint: true });
      await writeFile(
        anchorPath,
        encodeCanonicalJson({
          protocol: "module-verification-run-owner/1",
          scope: "isolated-synthetic",
          parent,
          device: String(metadata.dev),
          inode: String(metadata.ino),
          exclusionRoots: [excludedRoot],
        }),
        { mode: 0o600 },
      );
    }
    const run = (selectedKit: typeof kit) =>
      spawnSync(
        node24,
        [
          join(packageDist, "src/cli.js"),
          "module",
          "verification",
          "run",
          "--input",
          "-",
        ],
        {
          input: JSON.stringify({
            action: "run",
            snapshot: packet,
            kit: selectedKit,
            reviews: [],
          }),
          encoding: "utf8",
          cwd: installation,
        },
      );
    await installOwner(excludedRoot);
    const excluded: SpawnSyncReturns<string> = run(kit);
    assert.equal(excluded.status, 2);
    assert.match(
      JSON.parse(excluded.stdout).refusal.diagnostics.join(" "),
      /excluded root/u,
    );
    assert.deepEqual(await readdir(excludedRoot), []);
    await installOwner(ownerRoot);
    const staleKit = structuredClone(kit);
    staleKit.digest.byteSha256 = "0".repeat(64);
    const stale: SpawnSyncReturns<string> = run(staleKit);
    assert.equal(stale.status, 2);
    const staleReport: RunResult = JSON.parse(stale.stdout);
    assert.equal(staleReport.kind, "refused");
    assert.equal(staleReport.refusal.kind, "stale-input");
    assert.deepEqual(await readdir(ownerRoot), []);
    const actual: SpawnSyncReturns<string> = run(kit);
    assert.ifError(actual.error);
    assert.equal(actual.status, 2);
    const runReport: RunResult = JSON.parse(actual.stdout);
    assert.equal(runReport.kind, "recorded");
    if (runReport.kind !== "recorded")
      throw new Error("The owned run did not retain proof.");
    assert.ok(
      runReport.proof.results.some(
        (result) =>
          result.kind === "failed" &&
          result.check === namingCheck &&
          result.reason === "owner-finding",
      ),
    );
    const ownerEntries = await readdir(ownerRoot);
    assert.equal(ownerEntries.length, 1);
    const ownerEntry = ownerEntries[0];
    assert.ok(ownerEntry);
    const runRoot = join(ownerRoot, ownerEntry);
    assert.deepEqual(
      JSON.parse(await readFile(join(runRoot, "proof.json"), "utf8")),
      runReport.proof,
    );
    for (const file of runReport.proof.evidenceFiles)
      assert.deepEqual(
        await readFile(join(runRoot, file.path)),
        bytes(file.content),
      );
    assert.ok(
      (await readdir(runRoot)).every(
        (path) => !path.startsWith("owned-scratch-"),
      ),
    );
    const claimSha256 = runReport.proof.cleanup.claim.byteSha256;
    const proofSha256 = valueBinding(runReport.proof).byteSha256;
    const inspect = (
      directory = runRoot,
      claim = claimSha256,
      proof = proofSha256,
      extra: readonly string[] = [],
    ) =>
      spawnSync(
        node24,
        [
          join(packageDist, "src/module-verification/retained-run-command.js"),
          "--run-directory",
          directory,
          "--claim",
          claim,
          "--proof",
          proof,
          ...extra,
        ],
        { cwd: installation, encoding: "utf8", timeout: 15_000 },
      );
    const verifies = () => {
      const verified = inspect();
      assert.ifError(verified.error);
      assert.equal(verified.status, 0, verified.stderr + verified.stdout);
      assert.deepEqual(JSON.parse(verified.stdout), {
        kind: "verified-run-evidence",
        claim: runReport.proof.cleanup.claim,
        proof: valueBinding(runReport.proof),
        kit: runReport.proof.kit,
        inputManifest: runReport.proof.inputManifest,
        runtimeRelease: runReport.proof.runtimeRelease,
        evidenceFiles: runReport.proof.evidenceFiles.length,
      });
    };
    const rejects = (result: SpawnSyncReturns<string>, detail?: RegExp) => {
      assert.ifError(result.error);
      assert.equal(result.status, 2, result.stderr + result.stdout);
      const report = JSON.parse(result.stdout);
      assert.equal(report.kind, "refused");
      if (detail) assert.match(JSON.stringify(report.refusal), detail);
    };
    verifies();
    const readiness = (proof = proofSha256, extra: readonly string[] = []) =>
      inspect(runRoot, claimSha256, proof, ["--candidate-readiness", ...extra]);
    const unmet = readiness();
    assert.ifError(unmet.error);
    assert.equal(unmet.status, 2, unmet.stderr + unmet.stdout);
    const readinessReport = JSON.parse(unmet.stdout);
    assert.equal(readinessReport.kind, "unmet");
    assert.deepEqual(readinessReport.prerequisites, [
      ...kit.plan.prerequisites,
      { kind: "incomplete-coverage", checks: [namingCheck] },
      { kind: "evaluation-missing", policy: kit.plan.evaluationPolicy },
    ]);
    rejects(readiness("0".repeat(64)), /proof hash differs/u);
    rejects(readiness(proofSha256, ["--review-contexts"]), /Usage: /u);
    const checkerCustody = join(
      installation,
      "module-verification-ordinary-checker-acceptance",
    );
    await mkdir(checkerCustody, { mode: 0o700 });
    await writeFile(
      join(checkerCustody, "anchor.json"),
      encodeCanonicalJson({
        protocol: "module-verification-evaluation-custody/1",
        accepted: valueBinding(kit),
      }),
      { mode: 0o600 },
    );
    const unaffected = readiness();
    assert.equal(unaffected.status, unmet.status, unaffected.stderr);
    assert.deepEqual(JSON.parse(unaffected.stdout), readinessReport);
    verifies();
    await rm(checkerCustody, { recursive: true });
    rejects(
      inspect(join(excludedRoot, ownerEntry)),
      /outside its fixed owner/u,
    );
    rejects(inspect(runRoot, "0".repeat(64)), /claim hash differs/u);
    rejects(
      inspect(runRoot, claimSha256, "0".repeat(64)),
      /proof hash differs/u,
    );
    const scratchMarker = join(runRoot, "owned-scratch-verification-control");
    await mkdir(scratchMarker);
    rejects(inspect(), /unsettled scratch/u);
    await rm(scratchMarker, { recursive: true });
    const resultPath = join(runRoot, "results.json");
    const retainedResults = await readFile(resultPath);
    await writeFile(
      resultPath,
      Buffer.concat([retainedResults, Buffer.from("\n")]),
    );
    rejects(inspect(), /stale-input/u);
    const outsideEvidence = join(scratch, "same-results.json");
    await writeFile(outsideEvidence, retainedResults, { mode: 0o600 });
    await unlink(resultPath);
    await link(outsideEvidence, resultPath);
    rejects(inspect(), /private owner-volume file with one link/u);
    assert.deepEqual(await readFile(outsideEvidence), retainedResults);
    await unlink(resultPath);
    await symlink(outsideEvidence, resultPath);
    rejects(inspect());
    assert.deepEqual(await readFile(outsideEvidence), retainedResults);
    await unlink(resultPath);
    await writeFile(resultPath, retainedResults, { mode: 0o600, flag: "wx" });
    await chmod(resultPath, 0o644);
    rejects(inspect(), /private owner-volume file with one link/u);
    await chmod(resultPath, 0o600);
    verifies();
    assert.deepEqual(await readdir(ownerRoot), ownerEntries);

    const packetPath = join(scratch, "run-packet.json");
    await writeFile(
      packetPath,
      encodeCanonicalJson({
        action: "run",
        snapshot: packet,
        kit,
        reviews: [],
      }),
      { mode: 0o600, flag: "wx" },
    );
    const http = JSON.parse(
      execFileSync(
        node24,
        [
          "--input-type=module",
          "--eval",
          driveVerificationHttp,
          packetPath,
          ownerRoot,
        ],
        {
          cwd: installation,
          encoding: "utf8",
          timeout: 30_000,
          maxBuffer: 8 * 1024 * 1024,
        },
      ),
    );
    const { run: httpRun, interrupted, unconfirmed, unsynced } = http;
    assert.equal(httpRun.kind, runReport.kind);
    assert.deepEqual(
      httpRun.proof.inputManifest,
      runReport.proof.inputManifest,
    );
    assert.deepEqual(httpRun.proof.kit, runReport.proof.kit);
    assert.deepEqual(httpRun.proof.results, runReport.proof.results);
    assert.notDeepEqual(
      httpRun.proof.cleanup.claim,
      runReport.proof.cleanup.claim,
    );
    assert.equal((await readdir(ownerRoot)).length, 5);
    assert.equal(interrupted.kind, "run-interrupted");
    assert.equal(interrupted.failure.kind, "packet-overflow");
    assert.equal(unconfirmed.kind, "run-interrupted");
    assert.equal(unconfirmed.failure.kind, "packet-overflow");
    assert.equal(unconfirmed.receipt, null);
    assert.equal(unsynced.kind, "run-interrupted");
    assert.match(
      unsynced.failure.diagnostics.join(" "),
      /unconfirmed parent sync/u,
    );
    assert.equal(unsynced.receipt, null);
    const claimed = await Promise.all(
      (await readdir(ownerRoot)).map(async (name) => ({
        path: join(ownerRoot, name),
        claim: binding(await readFile(join(ownerRoot, name, "claim.json"))),
      })),
    );
    const failedRun = claimed.find(
      ({ claim }) => claim.byteSha256 === interrupted.runHandle,
    );
    assert.ok(failedRun);
    const receipt = await readFile(join(failedRun.path, "interruption.json"));
    assert.deepEqual(binding(receipt), interrupted.receipt);
    const failedRecord = JSON.parse(receipt.toString("utf8"));
    assert.deepEqual(failedRecord.claim, failedRun.claim);
    assert.equal(failedRecord.failure, "packet-overflow");
    rejects(
      inspect(failedRun.path, failedRun.claim.byteSha256),
      /interruption/u,
    );
    const unreadRun = claimed.find(
      ({ claim }) => claim.byteSha256 === unconfirmed.runHandle,
    );
    assert.ok(unreadRun);
    assert.equal(
      await readFile(join(unreadRun.path, "interruption.json"), "utf8"),
      "existing fixture",
    );
    const unsyncedRun = claimed.find(
      ({ claim }) => claim.byteSha256 === unsynced.runHandle,
    );
    assert.ok(unsyncedRun);
    assert.deepEqual(await readdir(unsyncedRun.path), ["claim.json"]);

    const guidance = await readFile(
      join(exportRoot, ".agents/skills/verify/SKILL.md"),
      "utf8",
    );
    assert.match(
      guidance,
      /declared kit check only when that evidence establishes its applicability/u,
    );
    assert.match(
      guidance,
      /Label every qualitative rubric judgment and numeric estimate \*\*Unofficial\s+assessment\*\* in the same response as the judgment or estimate\./u,
    );
    assert.match(
      guidance,
      /selected level and its place in that order\. Cite the rubric definition\./u,
    );
    assert.match(
      guidance,
      /proof task without a controlling marking source, give a qualitative\s+verdict and independently derive or refute the claim/u,
    );
    assert.match(
      guidance,
      /conditional review method, assess its conditions and\s+logic\. Apply it to the supplied evidence/u,
    );
    assert.match(
      guidance,
      /Describe gaps in the written\s+application separately/u,
    );
    const runner = join(exportRoot, ".agents/skills/verify/run.mjs");
    const doctor = JSON.parse(
      execFileSync(
        node24,
        [runner, "doctor", "--manifest-sha256", kit.digest.byteSha256],
        {
          cwd: exportRoot,
          encoding: "utf8",
        },
      ),
    );
    assert.equal(doctor.scope, "kit-structure");
    assert.equal(doctor.kind, "healthy");
    assert.deepEqual(
      doctor.plannedChecks,
      kit.plan.checks.map(({ id }) => id),
    );

    const beforeDrive = await readdir(ownerRoot);
    const stalePacketPath = join(scratch, "stale-portable-run-packet.json");
    await writeFile(
      stalePacketPath,
      encodeCanonicalJson({
        action: "run",
        snapshot: packet,
        kit: staleKit,
        reviews: [],
      }),
      { mode: 0o600, flag: "wx" },
    );
    const detachedDrive = (expected: string, input = packetPath) =>
      spawnSync(
        node24,
        [runner, "drive", "--manifest-sha256", expected, "--input", input],
        {
          cwd: exportRoot,
          encoding: "utf8",
          timeout: 30_000,
          maxBuffer: 8 * 1024 * 1024,
        },
      );
    const withoutAuthority = detachedDrive(kit.digest.byteSha256);
    assert.ifError(withoutAuthority.error);
    assert.equal(withoutAuthority.status, 2);
    assert.equal(JSON.parse(withoutAuthority.stdout).kind, "refused");
    assert.deepEqual(await readdir(ownerRoot), beforeDrive);

    const exportedRuntime = dirname(runner);
    await cp(
      join(packageDist, "src/module-verification/release"),
      join(exportedRuntime, "release"),
      { recursive: true },
    );
    await cp(fixtures, join(exportedRuntime, "fixtures"), { recursive: true });
    await cp(installedOwner, join(exportedRuntime, "run-retention"), {
      recursive: true,
    });
    for (const mismatch of [
      detachedDrive("0".repeat(64)),
      detachedDrive(kit.digest.byteSha256, stalePacketPath),
    ]) {
      assert.ifError(mismatch.error);
      assert.equal(mismatch.status, 2);
      assert.equal(JSON.parse(mismatch.stdout).refusal.kind, "stale-input");
    }
    assert.deepEqual(await readdir(ownerRoot), beforeDrive);
    const detached = detachedDrive(kit.digest.byteSha256);
    assert.ifError(detached.error);
    assert.equal(detached.status, actual.status, detached.stdout);
    const detachedReport: RunResult = JSON.parse(detached.stdout);
    assert.equal(detachedReport.kind, "recorded");
    assert.deepEqual(detachedReport.proof.results, runReport.proof.results);
    assert.deepEqual(detachedReport.proof.kit, kit.digest);
    assert.deepEqual(
      detachedReport.proof.inputManifest,
      runReport.proof.inputManifest,
    );
    const created = (await readdir(ownerRoot)).filter(
      (name) => !beforeDrive.includes(name),
    );
    assert.equal(created.length, 1);
    const portableClaimName = created[0];
    assert.ok(portableClaimName);
    const portableClaim = join(ownerRoot, portableClaimName);
    assert.equal(detachedReport.proof.cleanup.kind, "retained");
    assert.deepEqual(
      binding(await readFile(join(portableClaim, "claim.json"))),
      detachedReport.proof.cleanup.claim,
    );
    for (const file of detachedReport.proof.evidenceFiles)
      assert.deepEqual(
        await readFile(join(portableClaim, file.path)),
        bytes(file.content),
      );
    const largeOwner = join(scratch, "large-retained-runs");
    await mkdir(largeOwner, { mode: 0o700 });
    await installOwner(largeOwner);
    const largePreferences = logicalFile(
      preferences.path,
      "x".repeat(3_100_000),
    );
    const largeArtifactBytes = binding(Buffer.alloc(9 * 1024 * 1024));
    const largeArtifactId = "artifact:naming-only-large";
    const largeNamingCheck = "verification-check:large-artifact-name";
    const largeControls = controls.map<SupportedModuleData>((control) => {
      if (control.role === "preferences") {
        return {
          ...control,
          sharedBundle: {
            ...control.sharedBundle,
            byteSha256: largePreferences.content.byteSha256,
          },
        };
      }
      if (control.role === "artifacts") {
        const artifact = control.artifacts.find(
          ({ id }) => id === "artifact:questions",
        );
        assert.ok(artifact);
        const path = "20 Tutorials/Large fixture.pdf";
        const [entry] = artifact.representation.entries;
        return {
          ...control,
          artifacts: [
            ...control.artifacts,
            {
              ...artifact,
              id: largeArtifactId,
              path,
              representation: {
                ...artifact.representation,
                entries: [
                  {
                    ...entry,
                    pathBytesBase64: Buffer.from(path).toString("base64"),
                    data: known(largeArtifactBytes.byteSha256),
                  },
                ] satisfies typeof artifact.representation.entries,
              },
            },
          ],
        };
      }
      if (control.role === "verification" && control.schemaVersion === 2) {
        const [first, ...remaining] = control.checks;
        return {
          ...control,
          checks: [
            first,
            ...remaining,
            {
              kind: "naming",
              id: largeNamingCheck,
              artifacts: [{ kind: "artifact", id: largeArtifactId }],
            },
          ],
        };
      }
      return control;
    });
    const largeDraft = parseVerification<SnapshotPacket>(
      {
        ...contract9Draft,
        selectedFiles: contract9Fixture(
          verificationFixture(largeControls).filter(
            ({ path }) => !path.endsWith("/legacy/source.md"),
          ),
        ).map(({ path, bytes }) => logicalFile(path, bytes)),
        procedurePreferences: [largePreferences],
      },
      "SnapshotPacket",
    );
    const largeManifest = fixtureContent(largeDraft);
    const largeBinding = valueBinding(largeManifest);
    await writeFile(
      join(fixtures, `${largeBinding.byteSha256}.json`),
      encodeCanonicalJson(largeManifest),
      { flag: "wx" },
    );
    await writeFile(
      join(fixtures, "accepted-manifests.json"),
      encodeCanonicalJson([bound, contract9Binding, largeBinding]),
    );
    const largePacket: SnapshotPacket = {
      ...largeDraft,
      admission: {
        kind: "isolated-synthetic/1",
        fixtureManifest: largeBinding,
      },
    };
    const largeCompiled: CompileResult = JSON.parse(compile(largePacket));
    assert.ok(largeCompiled.kind === "compiled");
    assert.ok(
      largeCompiled.kit.plan.prerequisites.every(
        ({ check }) => check !== largeNamingCheck,
      ),
    );
    assert.ok(
      largeCompiled.kit.plan.prerequisites.some(
        (entry) =>
          entry.kind === "missing-subject" &&
          entry.reference.id === "artifact:questions",
      ),
    );
    assert.ok(
      largeCompiled.kit.plan.prerequisites.every(
        (entry) =>
          entry.kind !== "missing-subject" ||
          entry.reference.id !== largeArtifactId,
      ),
    );
    const largeInput = JSON.stringify({
      action: "run",
      snapshot: largePacket,
      kit: largeCompiled.kit,
      reviews: [],
    });
    assert.ok(Buffer.byteLength(largeInput) < 8 * 1024 * 1024);
    const largeRun = spawnSync(
      node24,
      [
        join(packageDist, "src/cli.js"),
        "module",
        "verification",
        "run",
        "--input",
        "-",
      ],
      {
        input: largeInput,
        cwd: installation,
        encoding: "utf8",
        timeout: 45_000,
      },
    );
    assert.ifError(largeRun.error);
    assert.equal(largeRun.status, 2, largeRun.stderr);
    const largeResult: RunResult = JSON.parse(largeRun.stdout);
    assert.ok(
      largeResult.kind === "retained-locally",
      JSON.stringify(largeResult),
    );
    const [largeName] = await readdir(largeOwner);
    assert.ok(largeName);
    const largeDirectory = join(largeOwner, largeName);
    const retainedInput = await stat(join(largeDirectory, "input.json"));
    assert.ok(
      retainedInput.size + largeResult.proof.byteLength > 8 * 1024 * 1024,
    );
    const largeProof = parseVerification<RunProof>(
      JSON.parse(await readFile(join(largeDirectory, "proof.json"), "utf8")),
      "RunProof",
    );
    assert.ok(
      largeProof.results.some(
        (result) =>
          result.kind === "failed" &&
          result.check === largeNamingCheck &&
          result.reason === "owner-finding",
      ),
    );
    assert.deepEqual(
      binding(await readFile(join(largeDirectory, "result-receipt.json"))),
      largeResult.receipt,
    );
    const cold = inspect(
      largeDirectory,
      largeResult.runHandle,
      largeResult.proof.byteSha256,
    );
    assert.equal(cold.status, 0, cold.stdout + cold.stderr);
    assert.equal(JSON.parse(cold.stdout).kind, "verified-run-evidence");
    assert.equal(
      inspect(
        largeDirectory,
        largeResult.runHandle,
        largeResult.proof.byteSha256,
      ).stdout,
      cold.stdout,
    );

    const budgetOwner = join(scratch, "retention-budget-boundary");
    await mkdir(budgetOwner, { mode: 0o700 });
    await installOwner(budgetOwner);
    execFileSync(
      node24,
      ["--input-type=module", "--eval", driveOwnedEvidenceBudget, budgetOwner],
      { cwd: installation, timeout: 60_000 },
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

const driveOwnedEvidenceBudget = `
  import assert from "node:assert/strict";
  import { readdir, readFile } from "node:fs/promises";
  import { join } from "node:path";
  import { binding, logicalFile, maximumVerificationBytes } from "./dist/src/module-verification/packets.js";
  import { VerificationRunOwner } from "./dist/src/module-verification/run-evidence.js";
  const [, ownerRoot] = process.argv;
  const owner = await VerificationRunOwner.loadFixed();
  const empty = binding(Buffer.alloc(0));
  const workspace = await owner.begin({kit: empty, input: empty, release: empty});
  const mib = 1024 * 1024;
  const store = (path, bytes) => workspace.retain(logicalFile(path, Buffer.alloc(bytes, 37)));
  const first = await store("first.bin", 5 * mib);
  const second = await store("second.bin", 4 * mib);
  assert.deepEqual(await workspace.readBack(), {
    claim: workspace.claim,
    files: [{path: "first.bin", binding: first}, {path: "second.bin", binding: second}],
  });
  const [directory] = await readdir(ownerRoot);
  const current = await owner.openRetained(join(ownerRoot, directory), workspace.claim.byteSha256);
  assert.deepEqual(binding(await current.read("first.bin")), first);
  assert.deepEqual(binding(await current.read("second.bin")), second);
  await current.requireCurrent();
  const overflow = (actualBytes, limitBytes) => error => {
    assert.deepEqual(error.refusal, {kind: "packet-overflow", direction: "response", actualBytes, limitBytes});
    return true;
  };
  await assert.rejects(store("oversized-file.bin", maximumVerificationBytes + 1),
    overflow(maximumVerificationBytes + 1, maximumVerificationBytes));
  for (let index = 0; index < 3; index++) await store("additional-" + index + ".bin", 7 * mib);
  await assert.rejects(store("overflow.bin", 3 * mib), overflow(33 * mib, 32 * mib - 4096));
  const interruption = await workspace.recordInterruption("packet-overflow");
  assert.ok(interruption);
  const directoryPath = join(ownerRoot, directory);
  assert.deepEqual(binding(await readFile(join(directoryPath, "interruption.json"))), interruption);
  const retainedNames = await readdir(directoryPath);
  assert.ok(!retainedNames.includes("oversized-file.bin") && !retainedNames.includes("overflow.bin"));
`;

const driveVerificationHttp = `
  import assert from "node:assert/strict";
  import fs from "node:fs";
  import { readdir, readFile, writeFile } from "node:fs/promises";
  import { syncBuiltinESMExports } from "node:module";
  import { join } from "node:path";
  import { configuredModuleVerificationTools } from "./dist/src/module-verification/compile-tool.js";
  import { logicalFile, maximumVerificationBytes } from "./dist/src/module-verification/packets.js";
  import { VerificationRunOwner } from "./dist/src/module-verification/run-evidence.js";
  import { createMcpDispatcher } from "./dist/src/operations/dispatch-mcp-message.js";
  import { startOperationsServer } from "./dist/src/operations/serve-operations.js";
  import { startOperationsHttpFixture } from ${JSON.stringify(new URL("../support/repository-fixtures.js", import.meta.url).href)};
  const [, file, owner] = process.argv;
  const packet = JSON.parse(await readFile(file, "utf8"));
  const tools = configuredModuleVerificationTools();
  const server = await startOperationsHttpFixture({
    hosts: ["127.0.0.1"],
    port: 0,
    dispatch: createMcpDispatcher({
      tools,
      serverInfo: { name: "verification-fixture", title: "Verification fixture", version: "1" },
    }),
  }, startOperationsServer);
  try {
    const request = async (method, params) => {
      const response = await server.fetch(server.urls[0], {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(20_000),
      });
      assert.equal(response.status, 200);
      return (await response.json()).result;
    };
    const name = "module_verification_run";
    const listed = await request("tools/list", {});
    assert.ok(listed.tools.some((tool) => tool.name === name));
    const refused = await request("tools/call", {
      name,
      arguments: { ...packet, kit: { ...packet.kit, digest: { ...packet.kit.digest, byteSha256: "0".repeat(64) } } },
    });
    assert.equal(refused.structuredContent.refusal.kind, "stale-input");
    const run = await request("tools/call", { name, arguments: packet });
    assert.equal(run.isError, true);
    assert.deepEqual(JSON.parse(run.content[0].text), run.structuredContent);
    const begin = VerificationRunOwner.prototype.begin;
    let blockReceipt = false;
    VerificationRunOwner.prototype.begin = async function (...args) {
      const before = await readdir(owner);
      const workspace = await begin.call(this, ...args);
      const retain = workspace.retain.bind(workspace);
      workspace.retain = async (file) => {
        if (file.path !== "results.json") return retain(file);
        if (blockReceipt) {
          const created = (await readdir(owner)).filter((path) => !before.includes(path));
          assert.equal(created.length, 1);
          await writeFile(join(owner, created[0], "interruption.json"), "existing fixture", {flag: "wx", mode: 0o600});
        }
        return retain(logicalFile(file.path, Buffer.alloc(maximumVerificationBytes + 1)));
      };
      return workspace;
    };
    const interrupted = await request("tools/call", { name, arguments: packet });
    blockReceipt = true;
    const unconfirmed = await request("tools/call", { name, arguments: packet });
    const open = fs.promises.open;
    fs.promises.open = async (...args) => {
      const handle = await open(...args);
      if (args[0] === owner)
        handle.sync = async () => { throw new Error("Synthetic parent sync failure"); };
      return handle;
    };
    syncBuiltinESMExports();
    const unsynced = await request("tools/call", { name, arguments: packet }).finally(() => {
      fs.promises.open = open;
      syncBuiltinESMExports();
    });
    for (const report of [interrupted, unconfirmed, unsynced]) {
      assert.equal(report.isError, true);
      assert.deepEqual(JSON.parse(report.content[0].text), report.structuredContent);
    }
    process.stdout.write(JSON.stringify({run: run.structuredContent, interrupted: interrupted.structuredContent, unconfirmed: unconfirmed.structuredContent, unsynced: unsynced.structuredContent}));
  } finally {
    await server.close();
  }
`;
