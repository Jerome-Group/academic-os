import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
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
const env = {
  ...process.env,
  TMPDIR: evidence,
  TMP: evidence,
  TEMP: evidence,
  SQLITE_TMPDIR: evidence,
};
const source = "src/calendar/promote-calendar-proposal.ts";
const cases = {
  create:
    "Refreshes, creates once, rereads, journals once, and Refreshes again",
  missingMirror:
    "does not report success when post-Refresh omits the verified event",
  cancel:
    "cancels exactly once, retains a tombstone, retries safely, and explicitly restores",
  missingTombstone:
    "keeps cancellation blocked when final Refresh omits its tombstone",
  changedTombstone: "keeps cancellation blocked with changed tombstone content",
  unownedTombstone: "keeps cancellation blocked with an unowned tombstone",
  interruptedDelete:
    "recovers a cancellation interrupted after provider DELETE without sending twice",
  evictedApproval:
    "keeps evicted Calendar approval IDs unusable after re-preview",
  replacementApproval:
    "re-previews an admitted create only after a definitive rejection \\(true\\)",
  finalReadDrift:
    "rejects a final provider and mirror edit even when both report the same content",
};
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
  mkdirSync(scratch);
  for (const f of [
    "src",
    "test",
    "scripts",
    "tsconfig.json",
    "package.json",
    "package-lock.json",
  ])
    cpSync(join(root, f), join(scratch, f), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(scratch, "node_modules"), "dir");
  const tsc = join(root, "node_modules/typescript/bin/tsc");
  const compiler = [
    "--preserveSymlinks",
    "--incremental",
    "--tsBuildInfoFile",
    ".calendar.tsbuildinfo",
  ];
  const build = (label) => run(label, process.execPath, [tsc, ...compiler]);
  const test = (label, names = Object.values(cases), expected = 0) => {
    const log = run(
      label,
      process.execPath,
      [
        "--test",
        "--test-reporter=tap",
        `--test-name-pattern=${names.join("|")}`,
        "dist/test/cli/calendar-promote-cli.test.js",
      ],
      expected,
    );
    assert.match(log, new RegExp(`^# tests ${names.length}$`, "mu"));
    assert.match(log, /^# skipped 0$/mu);
    assert.match(log, /^# cancelled 0$/mu);
    assert.match(
      log,
      new RegExp(`^# fail ${expected ? names.length : 0}$`, "mu"),
    );
    return log;
  };
  run("baseline-build", "npm", ["run", "build", "--", ...compiler]);
  test("baseline-cli");
  const original = readFileSync(join(scratch, source), "utf8");
  const mutants = [
    [
      "missing-mirror",
      "assessment.results.some(",
      "assessment.results.slice(0, 0).some(",
      cases.missingMirror,
      'missing refreshed Calendar event was accepted: {"exitCode":0,',
    ],
    [
      "missing-journal",
      "? await input.journal.appendOnce({",
      "? await (async (_receipt: unknown) => true)({",
      cases.create,
      "promotion receipt is missing at the expected journal path",
    ],
    [
      "missing-tombstone",
      "!hasExactCancellationTombstone(mirror, proposal)",
      "mirror.tombstones.length === 0",
      cases.missingTombstone,
      'missing refreshed Calendar tombstone was accepted: first: {"exitCode":0,',
    ],
    [
      "unbound-tombstone-content",
      "calendarStateDigest(event) === calendarStateDigest(original.event)",
      "Boolean(event.id)",
      cases.changedTombstone,
      'changed tombstone was accepted on retry: {"exitCode":0,',
    ],
    [
      "unbound-tombstone-access",
      'access !== "invited-read-only" &&',
      'String(access) !== "forced-owner-marker" &&',
      cases.unownedTombstone,
      'unowned tombstone was accepted on retry: {"exitCode":0,',
    ],
    [
      "missing-admission",
      "if (!admitted || firstWriteRejected) {",
      "if ((!admitted || firstWriteRejected) && Boolean(0)) {",
      cases.interruptedDelete,
      "admitted plan digest was absent or changed after provider DELETE",
    ],
  ];
  for (const [name, before, after, testName, diagnostic] of mutants) {
    assert.equal(original.split(before).length, 2, "unique source mutation");
    writeFileSync(join(scratch, source), original.replace(before, after));
    build(`${name}-build`);
    const log = test(`${name}-cli`, [testName], 1);
    assert.match(log, /^\s+code: 'ERR_ASSERTION'$/mu);
    assert.ok(
      log.includes(diagnostic),
      `${name}: expected ${diagnostic}\n${log}`,
    );
  }
  writeFileSync(join(scratch, source), original);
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
  const modelCases = {
    Promotion: null,
    MissingMirror: "CompletionBindsReceiptAndMirror",
    MissingJournal: "CompletionBindsReceiptAndMirror",
    MissingTombstone: "CancellationBindsTombstone",
  };
  for (const [name, invariant] of Object.entries(modelCases)) {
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
      invariant === null ? 0 : 12,
      evidence,
    );
    assert.match(
      log,
      invariant === null
        ? /No error has been found/
        : new RegExp(`Invariant ${invariant} is violated`),
    );
  }
  receipt.outcome = "PASS";
} finally {
  try {
    rmSync(scratch, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 50,
    });
  } catch (error) {
    receipt.outcome = "FAIL";
    process.exitCode = 1;
    console.error(error);
  }
  const report = JSON.stringify(receipt, null, 2);
  writeFileSync(join(evidence, "receipt.json"), report);
  console.log(report);
}
