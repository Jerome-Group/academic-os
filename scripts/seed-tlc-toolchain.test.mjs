import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmod,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const directory = join(root, ".agents/skills/seed-ownership");
const cli = join(root, "bin/academic-os");
const artifact = join(directory, "vendor/tla2tools.jar");
const expectedHash =
  "d15655eeaff4b3f7b3d65c46b838bc0f35d131b2ef4b1e473689b62c98d4726f";

async function fixture(t, name) {
  const evidence = await realpath(
    await mkdtemp(join(tmpdir(), `tlc-${name}-`)),
  );
  t.after(async () => {
    for (const child of await readdir(evidence))
      if (child.startsWith("tlc-tool-"))
        await chmod(join(evidence, child), 0o700);
    await rm(evidence, { recursive: true, force: true });
  });
  return evidence;
}

function captureJava(evidence) {
  const output = join(evidence, "models");
  const invocations = join(evidence, "java.jsonl");
  const java = join(evidence, "java");
  return {
    output,
    invocations,
    async write() {
      await writeFile(
        java,
        `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(invocations)}, JSON.stringify({
  args, temporary: process.env.TMPDIR, cwd: process.cwd()
}) + "\\n");
if (args.includes("-version")) console.error('openjdk version "21.0.0"');
else if (args.includes("tlc2.TLC")) {
  if (args.some((arg) => arg.endsWith("chart-skip-claim.cfg"))) {
    console.log("Error: Invariant ClaimBeforeStageEffect is violated.");
    process.exitCode = 12;
  } else {
    console.log("Model checking completed. No error has been found.");
    console.log("1 distinct states found");
  }
} else process.exitCode = 2;
`,
        { mode: 0o700 },
      );
    },
    run(overrideJar = artifact) {
      return spawnSync(
        process.execPath,
        [
          cli,
          "repo-models",
          "--subsystem",
          "seed-ownership",
          "--output",
          output,
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            JAVA: java,
            PATH: [dirname(process.execPath), process.env.PATH ?? ""].join(
              delimiter,
            ),
            TLA2TOOLS_JAR: overrideJar,
          },
          encoding: "utf8",
          timeout: 10_000,
        },
      );
    },
  };
}

test("default TLC is the exact offline standalone artifact", async (t) => {
  const bytes = await readFile(artifact);
  assert.equal(bytes.length, 4502259);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), expectedHash);
  const { preparePinnedTlc, tlcIdentity } = await import(
    "../.agents/skills/seed-ownership/tlc-toolchain.mjs"
  );
  const evidence = await fixture(t, "default");
  const prepared = await preparePinnedTlc({ evidence });
  assert.deepEqual(await readFile(prepared.jar), bytes);
  assert.equal(tlcIdentity.sha256, expectedHash);
  assert.equal(
    tlcIdentity.revision,
    "2ef2af8c767b76e5db5cba2878f027ac07aad36c",
  );
  assert.equal(
    tlcIdentity.banner,
    "TLC2 Version 2026.10.24.013619 (rev: 2ef2af8)",
  );
  assert.deepEqual(await readdir(dirname(prepared.jar)), ["tla2tools.jar"]);
  assert.equal((await stat(prepared.jar)).mode & 0o777, 0o400);
  assert.equal((await stat(dirname(prepared.jar))).mode & 0o777, 0o500);
});

test("exact override stages bytes without manifest neighbors", async (t) => {
  const { preparePinnedTlc, tlcJavaEnvironment } = await import(
    "../.agents/skills/seed-ownership/tlc-toolchain.mjs"
  );
  const evidence = await fixture(t, "neighbors");
  const source = join(evidence, "override.jar");
  await writeFile(source, await readFile(artifact));
  const marker = "TlcNeighborMustNotLoad";
  const java = process.env.JAVA ?? "java";
  const javaTool = (name) =>
    process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", name) : name;
  await writeFile(
    join(evidence, `${marker}.java`),
    `public class ${marker} { public static void main(String[] args) { System.out.println("NEIGHBOR_LOADED"); } }\n`,
  );
  const env = tlcJavaEnvironment(evidence, {
    ...process.env,
    CLASSPATH: evidence,
    TLA_LIBRARY: evidence,
    JAVA_TOOL_OPTIONS: "-javaagent:missing-agent.jar",
    JDK_JAVA_OPTIONS: "-agentlib:missing-agent",
    _JAVA_OPTIONS: "-agentpath:/missing-agent",
    LD_PRELOAD: "/missing-agent",
    DYLD_INSERT_LIBRARIES: "/missing-agent",
  });
  function command(program, args) {
    const run = spawnSync(program, args, {
      cwd: evidence,
      env,
      encoding: "utf8",
    });
    assert.equal(run.status, 0, `${program}: ${run.stdout}${run.stderr}`);
    return run;
  }
  command(javaTool("javac"), [
    `-J-Djava.io.tmpdir=${evidence}`,
    "-J-XX:-UsePerfData",
    "--release",
    "21",
    "-d",
    evidence,
    join(evidence, `${marker}.java`),
  ]);
  const linked = join(evidence, "linked.jar");
  await symlink(source, linked);
  for (const name of ["CommunityModules-deps.jar", "CommunityModules.jar"]) {
    const neighbor = join(evidence, name);
    command(javaTool("jar"), [
      `-J-Djava.io.tmpdir=${evidence}`,
      "-J-XX:-UsePerfData",
      "--create",
      "--file",
      neighbor,
      "-C",
      evidence,
      `${marker}.class`,
    ]);
    const ambient = command(java, [
      `-Djava.io.tmpdir=${evidence}`,
      "-XX:-UsePerfData",
      "-cp",
      source,
      marker,
    ]);
    assert.match(
      ambient.stdout,
      /NEIGHBOR_LOADED/u,
      `${name} control must load beside source`,
    );
    const prepared = await preparePinnedTlc({ evidence, overrideJar: linked });
    const isolated = spawnSync(
      java,
      [
        `-Djava.io.tmpdir=${evidence}`,
        "-XX:-UsePerfData",
        "-cp",
        prepared.jar,
        marker,
      ],
      {
        cwd: evidence,
        env,
        encoding: "utf8",
      },
    );
    assert.equal(isolated.status, 1);
    assert.match(
      isolated.stderr,
      /ClassNotFoundException: TlcNeighborMustNotLoad/u,
    );
    assert.doesNotMatch(isolated.stdout, /NEIGHBOR_LOADED/u);
    assert.deepEqual(await readdir(dirname(prepared.jar)), ["tla2tools.jar"]);
    await unlink(neighbor);
  }
});

test("changed TLC bytes refuse before Java starts", async (t) => {
  const { preparePinnedTlc } = await import(
    "../.agents/skills/seed-ownership/tlc-toolchain.mjs"
  );
  const evidence = await fixture(t, "refusal");
  const changed = Buffer.from(await readFile(artifact));
  changed[changed.length - 1] ^= 1;
  const source = join(evidence, "changed.jar");
  await writeFile(source, changed);
  await assert.rejects(
    preparePinnedTlc({ evidence, overrideJar: source }),
    /pinned TLC jar checksum/u,
  );
  assert.deepEqual(await readdir(evidence), ["changed.jar"]);
  const old = process.env.TLC_OLD_JAR;
  if (old !== undefined) {
    await assert.rejects(
      preparePinnedTlc({ evidence, overrideJar: old }),
      /pinned TLC jar (checksum|size)/u,
    );
    assert.deepEqual(await readdir(evidence), ["changed.jar"]);
  }
  const java = captureJava(evidence);
  await java.write();
  const run = java.run(source);
  assert.equal(run.status, 1, run.error?.message ?? run.stderr);
  assert.match(run.stderr, /pinned TLC jar checksum/u);
  const report = JSON.parse(
    await readFile(join(java.output, "results.json"), "utf8"),
  );
  assert.deepEqual(report.checks, {});
  assert.deepEqual(await readdir(java.output), ["results.json"]);
  await assert.rejects(readFile(java.invocations), { code: "ENOENT" });
});

test("repo-models pins Java temp and disables PerfData on every launch", async (t) => {
  const evidence = await fixture(t, "java-arguments");
  const java = captureJava(evidence);
  await java.write();
  const run = java.run();
  assert.equal(run.status, 0, run.error?.message ?? run.stderr);
  const launches = (await readFile(java.invocations, "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(launches.length, 3);
  const [version, normal, control] = launches;
  assert.deepEqual(version.args.slice(2), ["-version"]);
  assert.match(
    normal.args[normal.args.indexOf("-config") + 1],
    /\/chart\.cfg$/u,
  );
  assert.match(
    control.args[control.args.indexOf("-config") + 1],
    /\/chart-skip-claim\.cfg$/u,
  );
  for (const { args, temporary, cwd } of launches) {
    assert.ok(temporary.startsWith(`${java.output}/scratch-`));
    assert.deepEqual(args.slice(0, 2), [
      `-Djava.io.tmpdir=${temporary}`,
      "-XX:-UsePerfData",
    ]);
    if (!args.includes("-version")) {
      assert.ok(args.includes("tlc2.TLC"));
      assert.equal(cwd, temporary);
    }
  }
});

test("Java environment admits selected executable and no implicit injection", async () => {
  const { tlcJavaEnvironment } = await import(
    "../.agents/skills/seed-ownership/tlc-toolchain.mjs"
  );
  const hostile = {
    PATH: "/trusted/bin",
    HOME: "/owned/home",
    JAVA: "/trusted/bin/java",
    JAVA_HOME: "/trusted/jdk",
    CLASSPATH: "marker.jar",
    TLA_LIBRARY: "/marker",
    JAVA_TOOL_OPTIONS: "-javaagent:marker.jar",
    JDK_JAVA_OPTIONS: "-agentlib:marker",
    _JAVA_OPTIONS: "-agentpath:/marker",
    LD_PRELOAD: "/marker",
    LD_LIBRARY_PATH: "/marker",
    DYLD_INSERT_LIBRARIES: "/marker",
    DYLD_LIBRARY_PATH: "/marker",
    NODE_OPTIONS: "--import marker.mjs",
  };
  const env = tlcJavaEnvironment("/owned/temp", hostile);
  assert.equal(env.PATH, hostile.PATH);
  assert.equal(env.JAVA, hostile.JAVA);
  assert.equal(env.TMPDIR, "/owned/temp");
  for (const key of Object.keys(hostile).filter(
    (key) => !["PATH", "HOME", "JAVA", "JAVA_HOME"].includes(key),
  ))
    assert.equal(env[key], undefined, key);
});
