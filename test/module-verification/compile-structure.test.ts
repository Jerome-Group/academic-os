import assert from "node:assert/strict";
import {
  execFileSync,
  spawnSync,
  type SpawnSyncReturns,
} from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { encodeCanonicalJson } from "../../src/controls/canonical-json.js";
import type {
  CompileResult,
  InstalledReleaseAnchor,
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

it("compiles the exact selected synthetic generation and runs the extracted structural doctor", {
  skip: node24Skip,
}, async () => {
  assert.ok(node24);
  assert.match(
    execFileSync(node24, ["--version"], { encoding: "utf8" }),
    /^v24\./u,
  );
  const scratch = await mkdtemp(
    join(tmpdir(), "module-verification-structure-"),
  );
  try {
    const packageDist = join(scratch, "dist");
    const fixtures = join(packageDist, "src/module-verification/fixtures");
    const exportRoot = join(scratch, "export");
    const compiled = join(root, "dist", "src");
    const installedFixtures = join(compiled, "module-verification", "fixtures");
    await cp(compiled, join(packageDist, "src"), {
      recursive: true,
      filter: (source) => source !== installedFixtures,
    });
    await symlink(
      join(root, "node_modules"),
      join(scratch, "node_modules"),
      "dir",
    );
    await writeFile(join(scratch, "package.json"), '{"type":"module"}', {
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
        return { ...control, runtime: anchor.release };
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
    await mkdir(fixtures, { mode: 0o700 });
    await writeFile(
      join(fixtures, "accepted-manifests.json"),
      encodeCanonicalJson([bound]),
      { flag: "wx" },
    );
    await writeFile(
      join(fixtures, bound.byteSha256 + ".json"),
      encodeCanonicalJson(manifest),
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
        cwd: scratch,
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
    assert.ok(
      kit.plan.prerequisites.some(({ kind }) => kind === "missing-subject"),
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
        cwd: scratch,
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
      cwd: scratch,
      encoding: "utf8",
    });
    assert.ifError(refused.error);
    assert.equal(refused.status, 2);
    assert.equal(JSON.parse(refused.stdout).refusal.kind, "untrusted-fixture");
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
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
