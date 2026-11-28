import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const skill = dirname(fileURLToPath(import.meta.url));
const root = resolve(skill, "../../..");
const external = process.env.AOS_EXTERNAL_WORK_ROOT;
assert.ok(
  external && process.env.TMPDIR?.startsWith(external),
  "Use verified external-run.py launcher",
);
const evidence = mkdtempSync(join(process.env.TMPDIR, "calendar-promotion-"));
const scratch = join(evidence, "product");
mkdirSync(scratch);
const env = {
  ...process.env,
  TMPDIR: evidence,
  TMP: evidence,
  TEMP: evidence,
  SQLITE_TMPDIR: evidence,
};
const source = "src/calendar/promote-calendar-proposal.ts";
const binding = JSON.parse(readFileSync(join(skill, "bindings.json"), "utf8"));
assert.equal(binding.schemaVersion, 1);
const receipt = {
  base: binding.base,
  bindings: {},
  checks: [],
  evidence,
};
for (const [f, expected] of Object.entries(binding.files)) {
  const bytes = readFileSync(join(root, f));
  receipt.bindings[f] = {
    gitBlob: spawnSync("git", ["hash-object", "--stdin"], {
      input: bytes,
      encoding: "utf8",
    }).stdout.trim(),
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  assert.deepEqual(
    receipt.bindings[f],
    expected,
    `Calendar proof binding drift: ${f}`,
  );
}
function run(label, cmd, args, expected = 0, cwd = scratch) {
  const r = spawnSync(cmd, args, {
    cwd,
    env,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  writeFileSync(
    join(evidence, `${label}.log`),
    (r.stdout ?? "") + (r.stderr ?? ""),
  );
  receipt.checks.push({ label, status: r.status });
  assert.equal(r.status, expected, `${label}: ${r.stdout}\n${r.stderr}`);
  return (r.stdout ?? "") + (r.stderr ?? "");
}
try {
  for (const f of [
    "src",
    "test",
    "scripts",
    "tsconfig.json",
    "package.json",
    "package-lock.json",
  ])
    cpSync(join(root, f), join(scratch, f), { recursive: true });
  cpSync(join(root, "node_modules"), join(scratch, "node_modules"), {
    recursive: true,
  });
  const testPath = join(scratch, "test/cli/calendar-promote-cli.test.ts");
  const testSource = readFileSync(testPath, "utf8");
  const anchor =
    '    assert.equal((await readProposal(fixture)).status, "ready");';
  const offset = testSource.indexOf(
    'it("does not report success when post-Refresh',
  );
  const at = testSource.indexOf(anchor, offset);
  assert.ok(at > offset);
  const extra = `
    const journal = (await readFile(join(fixture.calendarRoot, "promotions.jsonl"), "utf8")).trim().split("\\n").map(line => JSON.parse(line));
    assert.equal(journal.length, 1);
    assert.equal(journal[0].proposalId, "proposal-ready");
    assert.equal((await readProvider(fixture)).requests.filter(({ method }) => method === "POST").length, 1);
`;
  writeFileSync(
    testPath,
    testSource.slice(0, at) + extra + testSource.slice(at),
  );
  const tsc = join(root, "node_modules/typescript/bin/tsc");
  const build = (label) => run(label, process.execPath, [tsc]);
  const test = (label, expected = 0) =>
    run(
      label,
      process.execPath,
      [
        "--test",
        "--test-name-pattern=Refreshes, creates once|does not report success when post-Refresh",
        "dist/test/cli/calendar-promote-cli.test.js",
      ],
      expected,
    );
  run("baseline-build", "npm", ["run", "build"]);
  test("baseline-cli");
  const original = readFileSync(join(scratch, source), "utf8");
  const mutants = [
    [
      "missing-mirror",
      "verifiedEvents.some(",
      "verifiedEvents.slice(0, 0).some(",
    ],
    [
      "missing-journal",
      "? await input.journal.appendOnce({",
      "? await (async (_receipt: unknown) => true)({",
    ],
  ];
  for (const [name, before, after] of mutants) {
    assert.equal(original.split(before).length, 2, "unique source mutation");
    writeFileSync(join(scratch, source), original.replace(before, after));
    build(`${name}-build`);
    const log = test(`${name}-cli`, 1);
    assert.match(log, /ERR_ASSERTION|ENOENT/);
    writeFileSync(join(scratch, source), original);
  }
  build("restored-build");
  test("restored-cli");
  const jar =
    process.env.TLA2TOOLS_JAR ??
    join(root, ".agents/skills/seed-ownership/vendor/tla2tools.jar");
  assert.equal(
    createHash("sha256").update(readFileSync(jar)).digest("hex"),
    "d15655eeaff4b3f7b3d65c46b838bc0f35d131b2ef4b1e473689b62c98d4726f",
  );
  const java = process.env.JAVA;
  assert.ok(
    java,
    "JAVA must wrap Java 21 with external tmpdir and disabled PerfData",
  );
  run("java-settings", java, ["-XshowSettings:properties", "-version"]);
  cpSync(join(skill, "Promotion.tla"), join(evidence, "Promotion.tla"));
  for (const name of ["Promotion", "MissingMirror", "MissingJournal"]) {
    cpSync(join(skill, `${name}.cfg`), join(evidence, `${name}.cfg`));
    const log = run(
      `tlc-${name}`,
      java,
      [
        "-XX:+UseParallelGC",
        "-cp",
        jar,
        "tlc2.TLC",
        "-workers",
        "1",
        "-metadir",
        join(evidence, `states-${name}`),
        "-config",
        join(evidence, `${name}.cfg`),
        join(evidence, "Promotion.tla"),
      ],
      name === "Promotion" ? 0 : 12,
      evidence,
    );
    assert.match(
      log,
      name === "Promotion"
        ? /No error has been found/
        : /Invariant CompletionBindsReceiptAndMirror is violated/,
    );
  }
  receipt.outcome = "PASS";
} finally {
  rmSync(scratch, { recursive: true, force: true });
  writeFileSync(
    join(evidence, "receipt.json"),
    JSON.stringify(receipt, null, 2),
  );
  console.log(JSON.stringify(receipt, null, 2));
}
