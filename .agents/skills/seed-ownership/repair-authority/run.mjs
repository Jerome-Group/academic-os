import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { preparePinnedTlc, tlcJavaEnvironment } from "../tlc-toolchain.mjs";

const directory = fileURLToPath(new URL("./", import.meta.url));
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const evidence = await mkdtemp(join(tmpdir(), "repair-authority-"));
const results = { evidence, outcome: "running", cases: [] };
console.log(evidence);

try {
  const coverage = JSON.parse(
    await readFile(join(directory, "coverage.json"), "utf8"),
  );
  for (const [file, expected] of Object.entries(coverage.sourceHashes)) {
    const actual = createHash("sha256")
      .update(await readFile(join(root, file)))
      .digest("hex");
    assert.equal(
      actual,
      expected,
      `Repair authority source changed at ${file}`,
    );
  }
  results.checkedProduct = coverage.checkedProduct;
  const tlc = await preparePinnedTlc({
    evidence,
    overrideJar: process.env.TLA2TOOLS_JAR,
  });
  results.toolchain = tlc;

  const java = process.env.JAVA ?? "java";
  const options = {
    cwd: evidence,
    env: tlcJavaEnvironment(evidence),
    encoding: "utf8",
    timeout: 30_000,
  };
  const jvm = [`-Djava.io.tmpdir=${evidence}`, "-XX:-UsePerfData"];
  const version = spawnSync(java, [...jvm, "-version"], options);
  await writeFile(join(evidence, "java-version.log"), version.stderr ?? "");
  assert.equal(version.status, 0);
  assert.match(version.stderr, /version "21\./u);

  await copyFile(
    join(directory, "RepairAuthority.tla"),
    join(evidence, "RepairAuthority.tla"),
  );
  await copyFile(join(directory, "view.mjs"), join(evidence, "view.mjs"));
  const model = await readFile(join(directory, "bounded.cfg"), "utf8");
  for (const [omission, expected] of [
    ["none", undefined],
    ["plan", "ExactBeforeEffects"],
    ["authority", "LegacyBeforeEffects"],
    ["module-owner", "ModuleAndChangeSetOwnersBeforeWrites"],
    ["recovery-authority", "FreshLegacyBeforeRecoveryWrite"],
    ["recovery-root", "PinnedRootBeforeRecoveryWrite"],
    ["recovery-destination", "BoundDestinationBeforeRecoveryWrite"],
    ["destination", "SafeDestinationBeforeOperation"],
    ["second-authority", "FreshLegacyBeforeEachEffect"],
    ["second-root", "PinnedRootBeforeEachEffect"],
    ["drive-binding", "CompletionUsesAuditedDrive"],
    ["mounted-authority", "CompletionRequiresLegacyMount"],
  ]) {
    const config = `${omission}.cfg`;
    await writeFile(
      join(evidence, config),
      model.replace(
        'AbstractOmission = "none"',
        `AbstractOmission = "${omission}"`,
      ),
    );
    const result = spawnSync(
      java,
      [
        ...jvm,
        "-XX:+UseParallelGC",
        "-Xmx256m",
        "-cp",
        tlc.jar,
        "tlc2.TLC",
        "-workers",
        "1",
        "-metadir",
        join(evidence, `${omission}-states`),
        "-config",
        config,
        ...(expected === undefined
          ? ["-dump", "dot,actionlabels", "positive.dot"]
          : []),
        "RepairAuthority",
      ],
      options,
    );
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    await writeFile(join(evidence, `${omission}.log`), output);
    assert.ifError(result.error);
    assert.ok(output.split(/\r?\n/u).includes(tlc.identity.banner));
    const counts = [
      ...output.matchAll(
        /^(\d[\d,]*) states generated, (\d[\d,]*) distinct states found, (\d[\d,]*) states left on queue\.$/gmu,
      ),
    ].at(-1);
    assert.ok(counts, "TLC state summary required");
    if (expected === undefined) {
      assert.equal(result.status, 0);
      assert.match(
        output,
        /^Model checking completed\. No error has been found\.$/mu,
      );
      assert.equal(counts[3], "0");
    } else {
      assert.equal(result.status, 12);
      const violations = [
        ...output.matchAll(/^Error: Invariant (\w+) is violated\.$/gmu),
      ].map((match) => match[1]);
      assert.deepEqual(violations, [expected]);
      assert.match(
        output,
        /^Error: The behavior up to this point is:\r?\nState 1: /mu,
      );
    }
    results.cases.push({
      omission,
      violated: expected ?? null,
      generated: counts[1],
      distinct: counts[2],
      queued: counts[3],
    });
  }
  results.outcome = "bounded-model-passed";
} catch (error) {
  results.outcome = "failed";
  results.error = error.message;
  process.exitCode = 1;
} finally {
  await writeFile(
    join(evidence, "results.json"),
    `${JSON.stringify(results, null, 2)}\n`,
  );
}
