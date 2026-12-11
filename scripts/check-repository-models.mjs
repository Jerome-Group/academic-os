import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  closeSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import { parseArgs } from "node:util";
import {
  preparePinnedTlc,
  tlcJavaEnvironment,
} from "../.agents/skills/seed-ownership/tlc-toolchain.mjs";

const root = resolve(import.meta.dirname, "..");
const cli = join(root, "bin/academic-os");

function checkModel({
  java,
  jar,
  scratch,
  model,
  config,
  expected,
  failure_kind,
  trace_excludes,
  log,
}) {
  const modelCopy = join(scratch, basename(model));
  copyFileSync(join(root, model), modelCopy);
  const args = [
    `-Djava.io.tmpdir=${scratch}`,
    "-XX:-UsePerfData",
    "-XX:+UseParallelGC",
    "-cp",
    jar,
    "tlc2.TLC",
    "-workers",
    "1",
    "-metadir",
    join(scratch, "states"),
    "-config",
    join(root, config),
    modelCopy,
  ];
  const stream = openSync(log, "wx", 0o600);
  const started = performance.now();
  let result;
  try {
    result = spawnSync(java, args, {
      cwd: scratch,
      env: tlcJavaEnvironment(scratch),
      stdio: ["ignore", stream, stream],
      timeout: 180_000,
    });
  } finally {
    closeSync(stream);
  }
  const seconds = (performance.now() - started) / 1000;
  const output = readFileSync(log);
  const text = output.toString("utf8");
  const passed = expected
    ? expected === "deadlock"
      ? result.status === 11 && text.includes("Deadlock reached")
      : result.status === (failure_kind === "Action property" ? 13 : 12) &&
        text.includes(`${failure_kind ?? "Invariant"} ${expected} is violated`)
    : result.status === 0 &&
      text.includes("Model checking completed. No error has been found.") &&
      /[1-9]\d* distinct states found/u.test(text);
  return {
    model,
    config,
    expected,
    ...(failure_kind === undefined ? {} : { failure_kind }),
    ...(trace_excludes === undefined ? {} : { trace_excludes }),
    passed:
      passed &&
      (trace_excludes === undefined || !text.includes(`<${trace_excludes}(`)),
    exit: result.status,
    error: result.error?.message,
    seconds,
    log: basename(log),
    sha256: createHash("sha256").update(output).digest("hex"),
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      output: { type: "string" },
      subsystem: { type: "string", multiple: true },
      base: { type: "string" },
    },
  });
  assert.ok(
    values.output && isAbsolute(values.output),
    "Use a new absolute output path",
  );
  const output = join(
    realpathSync(dirname(values.output)),
    basename(values.output),
  );
  const inside = relative(root, output);
  assert.ok(
    inside.startsWith("../"),
    "Place model evidence outside the repository",
  );
  const profile = JSON.parse(
    execFileSync(cli, ["schema"], { encoding: "utf8" }),
  );
  const subsystemIds = values.subsystem ?? Object.keys(profile.subsystems);
  assert.ok(
    new Set(subsystemIds).size === subsystemIds.length &&
      subsystemIds.every((id) => Object.hasOwn(profile.subsystems, id)),
    "Select distinct subsystems listed in the schema",
  );
  execFileSync(process.execPath, ["scripts/check-formal-bindings.mjs"], {
    cwd: root,
  });
  const revision = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  const tree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  if (values.base !== undefined) {
    assert.match(
      values.base,
      /^[a-f0-9]{40}$/u,
      "Use a full lowercase base SHA",
    );
    execFileSync(
      "git",
      ["merge-base", "--is-ancestor", values.base, revision],
      {
        cwd: root,
      },
    );
  }
  const status = execFileSync(
    "git",
    ["status", "--porcelain", "--untracked-files=all"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(status, "", "Run models at a clean committed revision");
  mkdirSync(output, { mode: 0o700 });
  const java = process.env.JAVA ?? "java";
  const scratch = mkdtempSync(join(output, "scratch-"));
  const results = {
    revision,
    tree,
    base: values.base ?? null,
    schema_version: profile.schema_version,
    proof_version: profile.proof_version,
    checks: {},
  };
  let jar;
  try {
    const propertyOwners = subsystemIds.filter(
      (name) => profile.subsystems[name].formal.kind === "stateless",
    );
    if (propertyOwners.length > 0)
      results.property_only_owners = propertyOwners;
    if (propertyOwners.length < subsystemIds.length) {
      const env = tlcJavaEnvironment(scratch);
      const version = spawnSync(
        java,
        [`-Djava.io.tmpdir=${scratch}`, "-XX:-UsePerfData", "-version"],
        { encoding: "utf8", env, timeout: 30_000 },
      );
      assert.ok(
        version.status === 0 && /version "21[."]/u.test(version.stderr),
        "Model verification requires Java 21",
      );
      ({ jar } = await preparePinnedTlc({
        evidence: scratch,
        overrideJar: process.env.TLA2TOOLS_JAR,
      }));
    }
    for (const name of subsystemIds) {
      const { formal } = profile.subsystems[name];
      results.checks[name] = [];
      if (formal.kind === "stateless") continue;
      const { model, config, controls, control_expectations: rules } = formal;
      const primary = [config, ...controls].map((current) => ({
        model,
        config: current,
        expected: rules[current] ?? null,
      }));
      for (const item of [
        ...primary,
        ...(profile.supplemental_cases[name] ?? []),
      ]) {
        const temporary = mkdtempSync(join(scratch, "model-"));
        const log = join(
          output,
          `${name}-${basename(item.config, ".cfg")}.log`,
        );
        results.checks[name].push(
          checkModel({
            ...item,
            java,
            jar,
            scratch: temporary,
            log,
          }),
        );
      }
    }
  } finally {
    writeFileSync(
      join(output, "results.json"),
      `${JSON.stringify(results, null, 2)}\n`,
      { flag: "wx", mode: 0o600 },
    );
    if (jar) chmodSync(dirname(jar), 0o700);
    rmSync(scratch, { recursive: true, force: true });
  }
  const passed =
    Object.values(results.checks)
      .flat()
      .every((check) => check.passed) &&
    Object.keys(results.checks).length === subsystemIds.length;
  process.stdout.write(`${join(output, "results.json")}\n`);
  return passed ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
