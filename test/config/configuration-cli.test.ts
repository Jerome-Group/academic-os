import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import { validModuleControls } from "../fixtures/module-controls.js";
import { runCli } from "../support/run-cli.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "aos-config-"));
  roots.push(root);
  const moduleRoot = join(root, "Drive", "Modules", "Y2S1", "MH2100");
  const stateRoot = join(root, "State");
  await mkdir(moduleRoot, { recursive: true });
  await mkdir(stateRoot);
  const path = join(root, "config.json");
  const config = {
    driveMount: join(root, "Drive"),
    stateRoot,
    semester: "Y2S1",
    module: "MH2100",
    semesterRoots: { Y2S1: "Modules/Y2S1" },
  };
  return { root, moduleRoot, stateRoot, path, config };
}
const sha = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

describe("configuration through actual compiled CLI routes", () => {
  it("validates the Calendar wizard candidate before replacement and preserves the source on failure", async () => {
    const target = await fixture();
    const script = new URL(
      "../../../scripts/setup-calendar-local.sh",
      import.meta.url,
    );
    const source = JSON.stringify({
      driveMount: target.config.driveMount,
      stateRoot: target.stateRoot,
    });
    await writeFile(target.path, source);
    const bin = join(target.root, "bin");
    await mkdir(bin);
    // Keep the shipped wizard dispatch and candidate CLI local. Refuse any
    // provider, authorization, or build command beyond the existing dist.
    await writeFile(
      join(bin, "node"),
      `#!/bin/sh
if [ "$1 $2 $3" = "dist/src/cli.js config validate" ]; then
  exec "$AOS_FIXTURE_NODE" "$@"
fi
echo "fixture stopped node $*" >&2
exit 71
`,
      { mode: 0o700 },
    );
    await writeFile(
      join(bin, "npm"),
      "#!/bin/sh\n[ \"$*\" = 'run build' ] && test -f dist/src/cli.js\n",
      { mode: 0o700 },
    );
    const readPath = join(target.root, "calendar-read.credentials.json");
    const writePath = join(target.root, "calendar-write.credentials.json");
    for (const role of ["read", "write"]) {
      await writeFile(
        join(target.root, `calendar-${role}-client.json`),
        JSON.stringify({
          installed: {
            client_id: "synthetic-client",
            client_secret: "synthetic-secret",
            project_id: "synthetic-project",
          },
        }),
      );
    }
    for (const path of [readPath, writePath])
      await writeFile(
        path,
        JSON.stringify({
          type: "authorized_user",
          refresh_token: "synthetic-token",
        }),
      );
    const run = (horizon: string) => {
      const child = promisify(execFile)("bash", [fileURLToPath(script)], {
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ""}`,
          AOS_FIXTURE_NODE: process.execPath,
          ACADEMIC_OS_CONFIG_PATH: target.path,
          ACADEMIC_OS_SECRETS_DIR: target.root,
        },
      });
      child.child.stdin?.end(`\n\nn\n\nn\n${horizon}\n`);
      return child;
    };
    await assert.rejects(run("invalid-date"), {
      code: 1,
      stdout: /invalid-config/u,
    });
    const temporaryConfigs = async () =>
      (await readdir(target.root)).filter((name) =>
        name.startsWith("academic-os.config.json."),
      );
    assert.equal(await readFile(target.path, "utf8"), source);
    assert.deepEqual(await temporaryConfigs(), []);
    await assert.rejects(run("2026-08-01T00:00:00+08:00"), {
      code: 71,
      stderr: /^fixture stopped node dist\/src\/cli\.js calendar setup /u,
    });
    assert.deepEqual(JSON.parse(await readFile(target.path, "utf8")), {
      driveMount: target.config.driveMount,
      stateRoot: target.stateRoot,
      calendar: {
        managementHorizon: "2026-08-01T00:00:00+08:00",
        credentials: {
          scheduledRead: readPath,
          interactiveWrite: writePath,
        },
      },
    });
    assert.deepEqual(await temporaryConfigs(), []);
    assert.deepEqual(await readdir(target.stateRoot), []);
  });

  it("validates each supported format through the public command without exposing or changing values", async () => {
    const target = await fixture();
    for (const [kind, config] of [
      [
        "service",
        { driveMount: target.config.driveMount, stateRoot: target.stateRoot },
      ],
      ["local", target.config],
      [
        "cohort",
        {
          driveMount: target.config.driveMount,
          stateRoot: target.stateRoot,
          activeSemester: "Y2S1",
          semesters: {
            Y2S1: { root: "Modules/Y2S1", status: "active", modules: [] },
          },
          ntulearn: {
            coursesPath: join(target.root, "Courses.json"),
            schedulePath: join(target.root, "Schedule.json"),
            libraryRoot: "/synthetic/Library",
            bindings: { one: { module: "Y2S1/MH2100", role: "lecture" } },
          },
        },
      ],
    ] as const) {
      for (const version of [undefined, 1]) {
        const source = JSON.stringify({
          ...config,
          ...(version === undefined ? {} : { schemaVersion: version }),
        });
        await writeFile(target.path, source);
        const result = await runCli(
          "config",
          "validate",
          "--config",
          target.path,
          "--json",
        );
        assert.equal(result.exitCode, 0, result.stderr + result.stdout);
        assert.deepEqual(JSON.parse(result.stdout), {
          schemaVersion: 1,
          outcome: "valid",
          kind,
          formatVersion: version ?? "unversioned",
          validation: "schema",
        });
        assert.equal(result.stdout.includes(target.root), false);
        assert.equal(await readFile(target.path, "utf8"), source);
      }
    }
    await writeFile(
      target.path,
      JSON.stringify({
        activeSemester: "SYNTHETIC",
      }),
    );
    const invalid = await runCli(
      "config",
      "validate",
      "--config",
      target.path,
      "--json",
    );
    assert.equal(invalid.exitCode, 2);
    assert.equal(JSON.parse(invalid.stdout).error.code, "invalid-config");
  });

  it("observes local tools from a complete service-only configuration", async () => {
    const target = await fixture();
    await writeFile(
      target.path,
      JSON.stringify({
        driveMount: target.config.driveMount,
        stateRoot: target.stateRoot,
      }),
    );
    const result = await runCli(
      "capabilities",
      "health",
      "--config",
      target.path,
      "--json",
    );
    assert.equal(result.exitCode, 0, result.stdout + result.stderr);
    const health = JSON.parse(result.stdout);
    assert.equal(health.outcome, "observed");
    assert.ok(
      health.tools.some(({ action }: { action: string }) => action === "node"),
    );
    assert.deepEqual(await readdir(target.stateRoot), []);
  });

  it("reads supported unversioned and versioned local and cohort targets without rewriting config or module", async () => {
    const target = await fixture();
    await mkdir(join(target.moduleRoot, "00 Module Admin"));
    const controls = validModuleControls();
    const records = (
      ["definition", "sourceMap", "taskRegister", "textbookRegister"] as const
    ).map((role) => {
      const contents = controls[role];
      assert.ok(contents);
      return { path: writtenControlPaths[role], contents };
    });
    await Promise.all(
      records.map(({ path, contents }) =>
        writeFile(join(target.moduleRoot, path), contents),
      ),
    );
    const cohort = {
      driveMount: target.config.driveMount,
      stateRoot: target.stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: { root: "Modules/Y2S1", status: "active", modules: ["MH2100"] },
      },
    };
    for (const config of [
      target.config,
      { ...target.config, schemaVersion: 1 },
      cohort,
      { ...cohort, schemaVersion: 1 },
    ]) {
      await writeFile(target.path, JSON.stringify(config));
      const before = sha(await readFile(target.path));
      const result = await runCli(
        "module",
        "inspect",
        "--config",
        target.path,
        ...("activeSemester" in config
          ? ["--semester", "Y2S1", "--module", "MH2100"]
          : []),
        "--json",
      );
      assert.equal(result.exitCode, 0, result.stdout + result.stderr);
      const report = JSON.parse(result.stdout);
      assert.equal(report.outcome, "valid");
      assert.equal(report.module, "MH2100");
      assert.equal(sha(await readFile(target.path)), before);
      assert.deepEqual(await readdir(target.moduleRoot), ["00 Module Admin"]);
      for (const { path, contents } of records)
        assert.equal(
          await readFile(join(target.moduleRoot, path), "utf8"),
          contents,
        );
      assert.deepEqual(await readdir(target.stateRoot), []);
    }
  });

  it("refuses bad input without changing target trees and emits structured redacted errors in JSON and human output", async () => {
    const target = await fixture();
    const secret = "synthetic-sensitive-value";
    const sources = [
      `{"driveMount":"/first","driveMount":"/${secret}"}`,
      JSON.stringify({ ...target.config, schemaVersion: 2 }),
      JSON.stringify({ ...target.config, activeSemester: "Y2S1" }),
      JSON.stringify({
        ...target.config,
        tasks: {
          credentials: { scheduledRead: secret, interactiveWrite: "/write" },
        },
      }),
      JSON.stringify({ ...target.config, [secret]: secret }),
    ];
    for (const source of sources) {
      await writeFile(target.path, source);
      for (const format of [["--json"], []]) {
        const result = await runCli(
          "module",
          "inspect",
          "--config",
          target.path,
          ...format,
        );
        assert.equal(result.exitCode, 2, result.stdout + result.stderr);
        assert.equal((result.stdout + result.stderr).includes(secret), false);
        if (format.length) {
          const report = JSON.parse(result.stdout);
          assert.equal(report.error.code, "invalid-config");
          assert.ok(report.error.diagnostics.length);
        }
      }
      assert.equal(await readFile(target.path, "utf8"), source);
      assert.deepEqual(await readdir(target.stateRoot), []);
      assert.deepEqual(await readdir(target.moduleRoot), []);
    }
  });

  it("reports an absent local target for a valid service-only config", async () => {
    const target = await fixture();
    await writeFile(
      target.path,
      JSON.stringify({
        driveMount: target.config.driveMount,
        stateRoot: target.stateRoot,
      }),
    );
    const result = await runCli(
      "module",
      "inspect",
      "--config",
      target.path,
      "--json",
    );
    assert.equal(result.exitCode, 2);
    assert.match(
      JSON.parse(result.stdout).error.message,
      /local module target/u,
    );
  });
});
