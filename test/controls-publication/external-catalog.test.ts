import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

function inspect(...args: string[]) {
  return spawnSync(
    process.execPath,
    ["dist/src/cli.js", "controls", "inspect-external-catalog", ...args],
    { encoding: "utf8", timeout: 30_000 },
  );
}

it("refuses external catalog inspection in an ordinary release", {
  skip: process.platform !== "darwin",
}, () => {
  const result = inspect();
  assert.equal(result.status, 2, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    kind: "refused",
    code: "no-external-catalog-enrollment",
  });
});

it("accepts no caller-provided catalog locator", () => {
  const result = inspect("--catalog", "/fixture", "--json");
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout, /operational-failure/u);
});

it("refuses planning and bootstrap in an ordinary release", {
  skip: process.platform !== "darwin",
}, () => {
  for (const action of [
    "plan-external-catalog-bootstrap",
    "bootstrap-external-catalog",
  ]) {
    const result = spawnSync(
      process.execPath,
      ["dist/src/cli.js", "controls", action],
      { encoding: "utf8", timeout: 30_000 },
    );
    assert.equal(result.status, 2, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      kind: "refused",
      code: "no-external-catalog-enrollment",
    });
  }
});

it("refuses enrolled native-source actions in an ordinary release", {
  skip: process.platform !== "darwin",
}, () => {
  for (const action of [
    "plan-enrolled-native-source",
    "acquire-enrolled-native-source",
    "inspect-enrolled-native-source",
  ]) {
    const result = spawnSync(
      process.execPath,
      ["dist/src/cli.js", "controls", action],
      { encoding: "utf8", timeout: 30_000 },
    );
    assert.equal(result.status, 2, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      kind: "refused",
      code: "no-external-catalog-enrollment",
    });
  }
});

it("refuses enrolled generated candidate actions in an ordinary release", {
  skip: process.platform !== "darwin",
}, () => {
  for (const action of [
    "plan-enrolled-generated-candidate",
    "create-enrolled-generated-candidate",
    "inspect-enrolled-generated-candidate",
  ]) {
    const result = spawnSync(
      process.execPath,
      ["dist/src/cli.js", "controls", action],
      { encoding: "utf8", timeout: 30_000 },
    );
    assert.equal(result.status, 2, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      kind: "refused",
      code: "no-external-catalog-enrollment",
    });
  }
});

it(
  "requires enrollment for all named placement actions through group six",
  {
    skip: process.platform !== "darwin",
  },
  () => {
    for (const action of ["prepare", "apply", "retry", "inspect"]) {
      const result = spawnSync(
        process.execPath,
        [
          "dist/src/cli.js",
          "controls",
          `${action}-enrolled-named-placement`,
          "--group",
          "6",
        ],
        { encoding: "utf8", timeout: 30_000 },
      );
      assert.equal(result.status, 2, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), {
        kind: "refused",
        code: "no-external-catalog-enrollment",
      });
    }
  },
);

it("refuses ambiguous or out-of-range named placement selection", () => {
  for (const args of [
    [],
    ["--group", "7"],
    ["--group", "1", "--group=2"],
    ["--group", "1", "--candidate", "outside"],
  ]) {
    const result = spawnSync(
      process.execPath,
      [
        "dist/src/cli.js",
        "controls",
        "prepare-enrolled-named-placement",
        ...args,
        "--json",
      ],
      { encoding: "utf8", timeout: 30_000 },
    );
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stdout, /operational-failure/u);
  }
});

it("requires an installed role for fixed Contract 9 publication", () => {
  for (const action of [
    "inspect-enrolled-contract9-generation",
    "publish-enrolled-contract9-generation",
  ]) {
    const result = spawnSync(
      process.execPath,
      ["dist/src/cli.js", "controls", action, "--json"],
      { encoding: "utf8", timeout: 30_000 },
    );
    assert.equal(result.status, 2, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      kind: "refused",
      code: "no-external-catalog-enrollment",
    });
  }
});

it("requires an installed role before reading a fixed Verification packet", () => {
  for (const action of ["compile-enrolled-verification", "run-enrolled-verification"]) {
    const result = spawnSync(
      process.execPath,
      ["dist/src/cli.js", "controls", action, "--input", "absent-packet.json"],
      { encoding: "utf8", timeout: 30_000 },
    );
    assert.equal(result.status, 2, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      kind: "refused",
      code: "no-external-catalog-enrollment",
    });
  }
});

it("refuses either enrolled root inside or around the build checkout", {
  skip: process.platform !== "darwin",
}, (t) => {
  const scope = mkdtempSync(
    join(realpathSync.native(tmpdir()), "catalog-overlap-"),
  );
  t.after(() => rmSync(scope, { recursive: true }));
  const mount = join(scope, "mount");
  const enclosing = join(mount, "enclosing");
  const checkout = join(enclosing, "checkout");
  const inner = join(checkout, "inside");
  const separate = join(mount, "separate");
  const installer = "scripts/build-control-publication-native.mjs";
  const jsonReader = "dist/src/controls";
  for (const folder of [
    join(checkout, "scripts"),
    join(checkout, jsonReader),
    inner,
    separate,
  ])
    mkdirSync(folder, { recursive: true, mode: 0o700 });
  for (const file of [
    installer,
    join(jsonReader, "strict-json.js"),
    join(jsonReader, "types.js"),
  ])
    copyFileSync(file, join(checkout, file));
  const enrollmentFile = join(scope, "enrollment.json");
  const uuid = "53eec2c5-c848-411f-8130-8e981fe65c84";
  const checkoutNames = readdirSync(checkout);
  function requireRefusal(catalog: string, runtime: string, reason: string) {
    writeFileSync(
      enrollmentFile,
      JSON.stringify({
        version: 1,
        mount,
        catalog,
        runtime,
        backingMount: scope,
        image: enrollmentFile,
        account: uuid,
        host: uuid,
        volume: uuid,
        backingVolume: uuid,
      }),
      { mode: 0o600 },
    );
    const target = join(runtime, "native", "publication-native.node");
    const result = spawnSync(
      process.execPath,
      [
        join(checkout, installer),
        "--catalog-probe-enrollment",
        enrollmentFile,
        "--output",
        target,
      ],
      { cwd: checkout, encoding: "utf8", timeout: 20_000 },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes(reason), result.stderr);
    assert.equal(existsSync(join(runtime, "native")), false);
    assert.deepEqual(readdirSync(separate), []);
    assert.deepEqual(readdirSync(inner), []);
    assert.deepEqual(readdirSync(enclosing), ["checkout"]);
    assert.deepEqual(readdirSync(checkout), checkoutNames);
  }
  const overlap = "requires separated installation, catalog and input roots";
  for (const contained of [inner, enclosing]) {
    requireRefusal(contained, separate, overlap);
    requireRefusal(separate, contained, overlap);
  }
  const aliasedInner = join(enclosing, "Checkout", "inside");
  if (existsSync(aliasedInner)) {
    assert.equal(realpathSync.native(aliasedInner), inner);
    const invalid = "Invalid fixed external catalog enrollment";
    requireRefusal(aliasedInner, separate, invalid);
    requireRefusal(separate, aliasedInner, invalid);
    t.diagnostic("Alternate checkout spelling refused for both roles.");
  }
});

it("leaves a wrong genesis standalone output empty", {
  skip: process.platform !== "darwin",
}, (t) => {
  const scope = mkdtempSync(
    join(realpathSync.native(tmpdir()), "genesis-installation-"),
  );
  t.after(() => rmSync(scope, { recursive: true }));
  const catalog = join(scope, "catalog");
  const runtime = join(scope, "registered-runtime");
  const output = join(scope, "wrong-output");
  for (const path of [catalog, runtime, output])
    mkdirSync(path, { mode: 0o700 });
  const input = join(scope, "enrollment.json");
  const owner = "53eec2c5-c848-411f-8130-8e981fe65c84";
  const seal = "0".repeat(64);
  writeFileSync(
    input,
    JSON.stringify({
      version: 1,
      catalog,
      runtime,
      mount: scope,
      backingMount: scope,
      image: input,
      account: owner,
      host: owner,
      volume: owner,
      backingVolume: owner,
      starterSha256: seal,
      starterBytes: 1,
      metadataSha256: seal,
      recipe: {},
      registrationDigest: seal,
      policyGenerationSha256: seal,
      nativeLedgerSha256: seal,
      nativeLedgerBytes: 2,
      nativeLedgerEvents: 1,
      namespaceInitialLinks: 2,
      genesis: {},
    }),
    { mode: 0o600 },
  );
  const result = spawnSync(
    process.execPath,
    [
      "scripts/build-control-publication-standalone.mjs",
      output,
      "--catalog-genesis-enrollment",
      input,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.equal(result.status, 1, result.stderr);
  assert.match(
    result.stderr,
    /requires separated installation, catalog and input roots/u,
  );
  assert.deepEqual(readdirSync(output), []);
  assert.deepEqual(readdirSync(runtime), []);
  assert.deepEqual(readdirSync(catalog), []);
});
