import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmod,
  cp,
  link,
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  rename,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import {
  digest,
  encodePublication,
  sha256,
} from "../../src/controls-publication/codec.js";
import { nativeCopyRequestAllocation } from "../../src/controls-publication/native-bridge-replay.js";
import {
  acquisitionRowWorkspace,
  compactAcquisitionRecord,
  compactReferenceAllocation,
} from "../../src/controls-publication/native-replay-workspace.js";
import {
  type MixedEvent,
  type MixedRecord,
  parseBytes as parsePublicationBytes,
  validateAcquisitionInspectResult,
  validateAcquisitionResult,
  validateCreateResult,
  validateInspectResult,
  validatePublishResult,
} from "../../src/controls-publication/schema.js";
import { publicationFixture } from "./fixtures.js";
import { fixture } from "./native-policy-fixture.js";

it("refuses a changed canonical native record before returning its bytes", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-retained-record-mutation");
  context.diagnostic(`Retained native reference fixture ${f.root}`);
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const record = f.command([
    join(f.host, "src/cli.js"),
    "controls",
    "create-native-source",
    "--request",
    "native-record-mutation",
    "--source-key",
    "private-one",
  ]);
  assert.equal(record.status, 0, record.stdout + record.stderr);
  const initial = await readFile(f.ledger);
  const rows = (await f.records()).filter(
    (row) => row.kind === "payload-entry-intent",
  );
  assert.equal(rows.length, 1);
  const original = rows[0];
  assert.ok(original);
  const marker = Buffer.from(
    `"sourceRepresentationDigest":"${original.sourceRepresentationDigest}"`,
  );
  const offset =
    initial.indexOf(marker) +
    Buffer.byteLength('"sourceRepresentationDigest":"');
  assert.ok(initial.indexOf(marker) >= 0 && offset > 65536);
  assert.equal(initial.indexOf(marker), initial.lastIndexOf(marker));
  const before = initial[offset];
  assert.ok(before !== undefined);
  const after = before === 97 ? 98 : 97;
  const script = join(f.host, "read-mutated-record.mjs");
  await writeFile(
    script,
    `
import assert from "node:assert/strict";
import { closeSync, openSync, writeSync } from "node:fs";
import { withPublicationOwner } from "./src/controls-publication/owner.js";
const report = await withPublicationOwner({
  mutate: false,
  context: { exclusionPaths: [] },
  run(store) {
    const fd = openSync(${JSON.stringify(f.ledger)}, "r+");
    try {
      writeSync(fd, Buffer.from([${after}]), 0, 1, ${offset});
      const row = store.recordByDigest(${JSON.stringify(digest(original))});
      return { kind: row ? "borrowed-mutated-record" : "missing-record" };
    } finally {
      writeSync(fd, Buffer.from([${before}]), 0, 1, ${offset});
      closeSync(fd);
    }
  },
});
assert.equal(report.kind, "recovery-required", JSON.stringify(report));
assert.equal(report.code, "journal-recovery-required", JSON.stringify(report));
console.log(JSON.stringify(report));
`,
  );
  const checked = f.command([script]);
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  assert.deepEqual(await readFile(f.ledger), initial);
  await writeFile(join(f.root, "physical-record-refusal.json"), checked.stdout);
});

it("admits a sixteen-member private source with a bounded three-attempt reservation", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-sixteen-members");
  context.diagnostic(`Retained native capacity fixture ${f.root}`);
  const names = Array.from({ length: 15 }, (_, index) => `member-${index}.txt`);
  for (const name of names)
    await writeFile(join(f.source, name), `${name}\n`, { mode: 0o640 });
  const originalRoot = await stat(f.source, { bigint: true });
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const create = f.command([
    join(f.host, "src/cli.js"),
    "controls",
    "create-native-source",
    "--request",
    "native-sixteen",
    "--source-key",
    "private-one",
  ]);
  assert.equal(create.status, 0, create.stdout + create.stderr);
  const admitted: unknown = JSON.parse(create.stdout);
  assert.ok(
    validateAcquisitionResult(admitted) && admitted.kind === "admitted",
  );
  const copy = join(
    f.anchor,
    "academic-os-control-publication/native-sources",
    admitted.candidateId,
    "payload",
  );
  const currentRoot = await stat(f.source, { bigint: true });
  assert.equal(currentRoot.ino, originalRoot.ino);
  assert.equal(currentRoot.ctimeNs, originalRoot.ctimeNs);
  assert.notEqual((await stat(copy, { bigint: true })).ino, originalRoot.ino);
  for (const name of names) {
    const source = join(f.source, name),
      destination = join(copy, name);
    assert.equal(await readFile(source, "utf8"), `${name}\n`);
    assert.equal(await readFile(destination, "utf8"), `${name}\n`);
    assert.notEqual(
      (await stat(destination, { bigint: true })).ino,
      (await stat(source, { bigint: true })).ino,
    );
  }
  const records = await f.records();
  const intent = records.find((record) => record.kind === "native-copy-intent");
  assert.ok(intent?.kind === "native-copy-intent");
  assert.equal(intent.reservation.maximumAttempts, 3);
  assert.ok(BigInt(intent.reservation.retainedBytes) <= 2147483648n);
  assert.equal(
    records.filter((record) => record.kind === "native-source-admitted").length,
    1,
  );
});

it("checks file descriptor headroom for a fresh copy and its remaining recovery", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-descriptor-headroom");
  context.diagnostic(`Retained native descriptor fixture ${f.root}`);
  for (let index = 0; index < 64; index++)
    await writeFile(join(f.source, `member-${index}`), `${index}\n`);
  assert.equal(
    (
      await f.run(
        "install-native-source-policy",
        await f.request("install-private"),
      )
    ).status,
    0,
  );
  const baseline = await readFile(f.ledger);
  const command = (action: string, ...options: string[]) => [
    join(f.host, "src/cli.js"),
    "controls",
    action,
    "--request",
    "native-descriptor-headroom",
    ...options,
  ];
  const limitedCommand = (arguments_: string[]) =>
    spawnSync(
      "/bin/sh",
      [
        "-c",
        'ulimit -n 72 && exec "$@"',
        "descriptor-fixture",
        process.execPath,
        ...arguments_,
      ],
      { encoding: "utf8", timeout: 90000 },
    );
  const start = command("create-native-source", "--source-key", "private-one");
  const limited = limitedCommand(start);
  assert.equal(limited.signal, null, limited.stderr);
  assert.notEqual(limited.status, 0);
  const refused: unknown = JSON.parse(limited.stdout);
  assert.ok(validateAcquisitionResult(refused) && refused.kind === "refused");
  assert.equal(refused.code, "capacity-exhausted");
  assert.match(refused.evidence.join("\n"), /open-file headroom/u);
  assert.deepEqual(await readFile(f.ledger), baseline);
  await assert.rejects(
    stat(join(f.anchor, "academic-os-control-publication/native-sources")),
    { code: "ENOENT" },
  );

  const fault = {
    edge: "after-exclusive-promote",
    kind: "promotion-intent",
    action: "kill",
  };
  await writeFile(f.checkpoint, JSON.stringify(fault), { mode: 0o600 });
  const interrupted = f.command(start);
  assert.equal(
    interrupted.signal,
    "SIGKILL",
    interrupted.stdout + interrupted.stderr,
  );
  const hit = JSON.parse(
    await readFile(join(f.root, "fault-hit.json"), "utf8"),
  );
  assert.equal(hit.pid, interrupted.pid);
  assert.equal(hit.edge, fault.edge);
  await rm(f.checkpoint);

  const retry = limitedCommand(command("retry-native-source"));
  assert.equal(retry.status, 0, retry.stdout + retry.stderr);
  const admitted: unknown = JSON.parse(retry.stdout);
  assert.ok(
    validateAcquisitionResult(admitted) && admitted.kind === "admitted",
  );
});

for (const boundary of ["unclaimed member", "promotion rename"] as const) {
  it(`recovers native copy after interruption at ${boundary}`, {
    skip: process.platform !== "darwin",
    timeout: 240000,
  }, async (context) => {
    const orphan = boundary === "unclaimed member";
    const f = await fixture(
      orphan ? "native-retained-member" : "native-promoted-recovery",
    );
    context.diagnostic(`Retained native retry fixture ${f.root}`);
    await writeFile(join(f.source, "empty"), "", { mode: 0o640 });
    const installed = await f.run(
      "install-native-source-policy",
      await f.request("install-private"),
    );
    assert.equal(installed.status, 0, JSON.stringify(installed.value));
    const fault = orphan
      ? { edge: "after-payload-create", action: "kill", occurrence: 2 }
      : {
          edge: "after-exclusive-promote",
          kind: "promotion-intent",
          action: "kill",
        };
    await writeFile(f.checkpoint, JSON.stringify(fault), { mode: 0o600 });
    const request = "native-interrupted";
    const cli = (name: string, ...options: string[]) =>
      f.command([
        join(f.host, "src/cli.js"),
        "controls",
        name,
        "--request",
        request,
        ...options,
      ]);
    const create = cli("create-native-source", "--source-key", "private-one");
    assert.equal(create.signal, "SIGKILL", create.stdout + create.stderr);
    const hit = JSON.parse(
      await readFile(join(f.root, "fault-hit.json"), "utf8"),
    );
    assert.equal(hit.pid, create.pid);
    assert.equal(hit.edge, fault.edge);
    await rm(f.checkpoint);

    const interrupted = await f.records();
    const intent = interrupted.find((row) => row.kind === "native-copy-intent");
    assert.ok(intent?.kind === "native-copy-intent");
    const belongs = (row: MixedRecord) =>
      "scope" in row && row.scope.intentDigest === intent.scope.intentDigest;
    const stage = interrupted.find(
      (row) => row.kind === "native-stage-reserved" && belongs(row),
    );
    assert.ok(stage?.kind === "native-stage-reserved");
    const base = join(
      f.anchor,
      "academic-os-control-publication/native-sources",
    );
    const staged = join(base, ".staging", stage.scope.attemptId);
    const final = join(base, intent.scope.candidateId);
    const retained = orphan ? join(staged, "payload/empty") : final;
    const before = await stat(retained, { bigint: true });
    if (orphan) {
      assert.equal(before.size, 0n);
      assert.equal(cli("retry-native-source").status, 2);
      const bytes = await readFile(f.ledger);
      const report = cli("inspect-native-source");
      assert.equal(report.status, 0, report.stdout + report.stderr);
      assert.equal(JSON.parse(report.stdout).phase, "retained");
      assert.deepEqual(await readFile(f.ledger), bytes);
    } else {
      await assert.rejects(stat(staged), { code: "ENOENT" });
      const original = join(f.root, "original-envelope");
      await rename(final, original);
      await cp(original, final, { recursive: true, preserveTimestamps: true });
      const foreign = await stat(final, { bigint: true });
      assert.notEqual(foreign.ino, before.ino);
      assert.deepEqual(
        await readFile(join(final, "payload/empty")),
        Buffer.alloc(0),
      );
      const bytes = await readFile(f.ledger);
      const refused = cli("retry-native-source");
      assert.equal(refused.status, 2, refused.stdout + refused.stderr);
      assert.deepEqual(await readFile(f.ledger), bytes);
      assert.equal((await stat(final, { bigint: true })).ino, foreign.ino);
      await rm(final, { recursive: true });
      await rename(original, final);
    }
    const retry = cli("retry-native-source");
    assert.equal(retry.status, 0, retry.stdout + retry.stderr);
    const outcome: unknown = JSON.parse(retry.stdout);
    assert.ok(
      validateAcquisitionResult(outcome) && outcome.kind === "admitted",
      retry.stdout,
    );
    const after = await stat(retained, { bigint: true });
    assert.equal(after.ino, before.ino);
    assert.equal(after.dev, before.dev);
    assert.deepEqual(await readFile(join(f.source, "empty")), Buffer.alloc(0));
    const exact = (await f.records()).filter(belongs);
    assert.equal(
      exact.filter((row) => row.kind === "native-attempt-retained").length,
      orphan ? 1 : 0,
    );
    assert.equal(
      exact.filter((row) => row.kind === "native-stage-reserved").length,
      orphan ? 2 : 1,
    );
    assert.equal(
      exact.filter((row) => row.kind === "native-promotion-observed").length,
      1,
    );
    assert.equal(
      exact.filter((row) => row.kind === "native-source-admitted").length,
      1,
    );
    assert.ok(
      f.commands.every((command) => !Reflect.get(command, "aliveAfter")),
    );
    await writeFile(
      join(f.root, "interruption-proof.json"),
      JSON.stringify({ commands: f.commands, outcome }),
    );
  });
}

it("uses the native owner and configured exclusions through loopback MCP", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-acquisition-http");
  context.diagnostic(`Retained native HTTP fixture ${f.root}`);
  await writeFile(join(f.source, "member.txt"), "synthetic MCP source\n", {
    mode: 0o640,
  });
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const entry = join(f.host, "native-http.mjs");
  await writeFile(
    entry,
    `
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { createPublicationTools } from "./src/controls-publication/tools.js";
import { createMcpDispatcher } from "./src/operations/dispatch-mcp-message.js";
import { startOperationsServer } from "./src/operations/serve-operations.js";
const configured = process.argv[2];
const ledger = ${JSON.stringify(f.ledger)};
const initial = readFileSync(ledger);
const server = await startOperationsServer({
  hosts: ["127.0.0.1"], port: 0,
  dispatch: createMcpDispatcher({
    tools: createPublicationTools({ exclusionPaths: [configured] }),
    serverInfo: { name: "native-acquisition-fixture", title: "Native copy fixture", version: "1" },
  }),
});
const [url] = server.urls;
let report;
try {
  let id = 0;
  const call = async (name, args) => {
    const response = await fetch(url, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
    });
    assert.equal(response.status, 200);
    const result = (await response.json()).result;
    assert.equal(result.content[0].type, "text");
    return { error: result.isError === true, value: JSON.parse(result.content[0].text) };
  };
  const input = { requestId: "native-http", sourceKey: "private-one", expectedBinding: null };
  const create = await call("controls_create_native_source", input);
  if (configured === ${JSON.stringify(f.source)}) {
    assert.equal(create.error, true, JSON.stringify(create));
    assert.match(JSON.stringify(create), /unsafe-ancestry|unsafe-namespace/);
    assert.deepEqual(readFileSync(ledger), initial);
    report = { create, wroteLedger: false };
  } else {
    assert.equal(create.error, false, JSON.stringify(create));
    assert.equal(create.value.kind, "admitted");
    const after = readFileSync(ledger);
    assert.notDeepEqual(after, initial);
    const inspect = await call("controls_inspect_native_source", {
      kind: "candidate", candidateId: create.value.candidateId,
    });
    assert.equal(inspect.error, false, JSON.stringify(inspect));
    assert.equal(inspect.value.kind, "source-only");
    assert.deepEqual(readFileSync(ledger), after);
    const retry = await call("controls_retry_native_source", { requestId: input.requestId });
    assert.equal(retry.error, false, JSON.stringify(retry));
    assert.deepEqual(retry.value.receipt, create.value.receipt);
    assert.deepEqual(readFileSync(ledger), after);
    report = { create, inspect, retry, wroteLedger: true };
  }
} finally {
  await server.close();
}
await assert.rejects(new Promise((resolve, reject) => {
  const address = new URL(url);
  const socket = connect({ host: address.hostname, port: Number(address.port) });
  socket.once("error", reject);
  socket.once("connect", () => { socket.destroy(); resolve(); });
}), { code: "ECONNREFUSED" });
console.log(JSON.stringify(report));
`,
  );
  const forbidden = f.command([entry, f.source]);
  assert.equal(forbidden.status, 0, forbidden.stdout + forbidden.stderr);
  const admitted = f.command([entry, join(f.root, "inputs")]);
  assert.equal(admitted.status, 0, admitted.stdout + admitted.stderr);
  await writeFile(
    join(f.root, "native-http-proof.json"),
    JSON.stringify({
      forbidden: JSON.parse(forbidden.stdout),
      admitted: JSON.parse(admitted.stdout),
      commands: f.commands,
    }),
  );
});

it("acquires a real CLI native source and returns its owned historical receipt through extracted retry/inspect", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-acquisition-basic");
  context.diagnostic(`Retained native acquisition fixture ${f.root}`);
  const input = join(f.source, "payload.txt");
  await writeFile(input, Buffer.alloc(65537, 42), {
    mode: 0o640,
  });
  const attributeName = "org.academic-os.fixture-source-before";
  const attributeBytes = Buffer.from([0, 8, 127, 128, 255, 10, 0]);
  for (const path of [f.source, input]) {
    execFileSync(
      "/usr/bin/xattr",
      ["-wx", attributeName, attributeBytes.toString("hex"), path],
      { timeout: 5000 },
    );
  }
  const request = await f.request("install-private");
  const installed = await f.run("install-native-source-policy", request);
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const create = f.command([
    join(f.host, "src/cli.js"),
    "controls",
    "create-native-source",
    "--request",
    "acquire-one",
    "--source-key",
    "private-one",
  ]);
  const report: unknown = JSON.parse(create.stdout);
  await writeFile(join(f.root, "native-create.json"), create.stdout);
  assert.ok(validateAcquisitionResult(report), JSON.stringify(report));
  assert.equal(create.status, 0, JSON.stringify(report));
  assert.equal(report.kind, "admitted");
  if (report.kind !== "admitted")
    throw Error("Native source was not admitted.");
  const inspect = f.command([
    join(f.extracted, "publication.mjs"),
    "inspect-native-source",
    "--candidate",
    report.candidateId,
  ]);
  const inspected: unknown = JSON.parse(inspect.stdout);
  assert.ok(
    validateAcquisitionInspectResult(inspected),
    JSON.stringify(inspected),
  );
  assert.equal(inspect.status, 0, JSON.stringify(inspected));
  assert.equal(inspected.kind, "source-only");
  const retry = f.command([
    join(f.extracted, "publication.mjs"),
    "retry-native-source",
    "--request",
    "acquire-one",
  ]);
  const replay: unknown = JSON.parse(retry.stdout);
  assert.ok(validateAcquisitionResult(replay), JSON.stringify(replay));
  assert.equal(retry.status, 0, JSON.stringify(replay));
  assert.equal(replay.kind, "admitted");
  if (replay.kind === "admitted")
    assert.deepEqual(replay.receipt, report.receipt);
  await writeFile(
    join(f.root, "native-public-proof.json"),
    JSON.stringify(
      {
        create: report,
        inspect: inspected,
        retry: replay,
        commands: f.commands,
      },
      null,
      2,
    ),
  );
  const history = await f.records();
  assert.equal(
    history.filter((r) => r.kind === "native-copy-intent").length,
    1,
  );
  assert.equal(
    history.filter((r) => r.kind === "native-source-admitted").length,
    1,
  );
  const metadata = history.find(
    (r) => r.kind === "payload-metadata-intent" && r.before.kind === "regular",
  );
  assert(metadata?.kind === "payload-metadata-intent");
  const sourceSeal = history.find(
    (r) =>
      r.kind === "native-evidence-sealed" &&
      r.scope.attemptId === metadata.scope.attemptId &&
      r.sealed.planned.purpose === "source-before",
  );
  assert(sourceSeal?.kind === "native-evidence-sealed");
  assert(history.indexOf(sourceSeal) < history.indexOf(metadata));
  const envelope = join(
    f.anchor,
    "academic-os-control-publication",
    "native-sources",
    report.candidateId,
  );
  const copied = join(envelope, "payload", "payload.txt");
  for (const path of [copied, join(copied, "..")]) {
    const raw = execFileSync("/usr/bin/xattr", ["-px", attributeName, path], {
      encoding: "utf8",
      timeout: 5000,
    });
    assert.deepEqual(
      Buffer.from(raw.replace(/\s+/gu, ""), "hex"),
      attributeBytes,
    );
  }
  assert.equal((await readFile(join(f.source, "payload.txt"))).length, 65537);

  const relation = history.find(
    (row) =>
      row.kind === "native-evidence-sealed" &&
      row.scope.attemptId === metadata.scope.attemptId &&
      row.sealed.planned.purpose === "relation",
  );
  assert.ok(relation?.kind === "native-evidence-sealed");
  const indexName = Buffer.from(
    relation.sealed.index.claim.location.rawNameBase64,
    "base64",
  ).toString("utf8");
  assert.match(indexName, /^[a-z0-9][a-z0-9.-]*$/u);
  const relationIndex = join(envelope, "evidence", indexName);
  assert.equal(
    sha256(await readFile(relationIndex)),
    relation.sealed.index.sha256,
  );
  const ledger = await readFile(f.ledger);
  const script = join(f.host, "inspect-with-native-read-failure.mjs");
  await writeFile(
    script,
    `
import { createRequire } from "node:module";
import { inspectNative } from "./src/controls-publication/native-source-reader.js";
import { withPublicationOwner } from "./src/controls-publication/owner.js";
const addon = createRequire(import.meta.url)("./src/controls-publication/native/publication-native.node");
const report = await withPublicationOwner({
  mutate: false,
  context: { exclusionPaths: [] },
  run(store) {
    // Start after the synthetic candidate resolves, at its first readback.
    return inspectNative(store, {
      get candidateId() {
        addon.setFixtureCheckpoint((edge) => {
          if (edge === "before-read") throw Error("Synthetic inspection I/O failure.");
        });
        return ${JSON.stringify(report.candidateId)};
      },
    });
  },
});
console.log(JSON.stringify(report));
`,
  );
  const failedRead = f.command([script]);
  assert.equal(failedRead.status, 0, failedRead.stdout + failedRead.stderr);
  const failed = JSON.parse(failedRead.stdout);
  assert.equal(failed.kind, "recovery-required");
  assert.match(failed.evidence.join("\n"), /: io/u);
  assert.deepEqual(await readFile(f.ledger), ledger);
  await writeFile(
    join(f.root, "native-io-failure-proof.json"),
    failedRead.stdout,
  );
  await rename(relationIndex, join(f.root, "retained-relation-index"));
  const missing = f.command([
    join(f.extracted, "publication.mjs"),
    "inspect-native-source",
    "--candidate",
    report.candidateId,
  ]);
  const refused: unknown = JSON.parse(missing.stdout);
  assert.ok(validateAcquisitionInspectResult(refused));
  assert.notEqual(missing.status, 0, missing.stdout + missing.stderr);
  assert.deepEqual(refused, {
    kind: "refused",
    code: "output-changed",
    effects: [],
  });
  assert.deepEqual(await readFile(f.ledger), ledger);
  assert.deepEqual(await readFile(input), Buffer.alloc(65537, 42));
  await writeFile(
    join(f.root, "native-missing-relation-proof.json"),
    missing.stdout,
  );
});

it("publishes and replays generated controls in a catalog with a settled native copy", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-generated-coexistence");
  context.diagnostic(`Retained native and generated fixture ${f.root}`);
  const hostCli = join(f.host, "src/cli.js");
  const host = [hostCli, "controls"];
  const packaged = [join(f.extracted, "publication.mjs")];
  function successful(arguments_: string[]): string {
    const result = f.command(arguments_);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return result.stdout;
  }
  const legacy = join(f.root, "inputs", "ABCD1234A");
  const admin = join(legacy, "00 Module Admin");
  const definition = join(admin, "10 Module Definition.yaml");
  const legacyBytes =
    "schema_version: 2\ncontract_version: 3\nmodule:\n  code: ABCD1234A\n  title: Synthetic legacy controls\n";
  await mkdir(admin, { recursive: true, mode: 0o700 });
  await writeFile(definition, legacyBytes, { mode: 0o600 });
  const inspectLegacy = [
    hostCli,
    "module",
    "inspect",
    "--root",
    legacy,
    "--json",
  ];
  const legacyBefore = successful(inspectLegacy);
  assert.match(legacyBefore, /"kind": "legacy"/u);
  assert.match(legacyBefore, /"coverage": "legacy-observation-only"/u);

  await writeFile(join(f.source, "member.txt"), "Synthetic native member\n", {
    mode: 0o600,
  });
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("coexistence-policy"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const a = join(f.root, "inputs", "generated-a.json");
  const b = join(f.root, "inputs", "generated-b.json");
  await writeFile(a, publicationFixture().bundleBytes, { mode: 0o600 });
  await writeFile(
    b,
    publicationFixture("Synthetic controls after native copy").bundleBytes,
    { mode: 0o600 },
  );
  const created = parsePublicationBytes(
    Buffer.from(
      successful([
        ...host,
        "create-generated-candidate",
        "--request",
        "coexistence-create",
        "--identity",
        f.identityPath,
      ]),
    ),
    validateCreateResult,
  );
  assert.equal(created.kind, "created");
  const candidateId = created.candidate.candidateId;
  const publish = (request: string, bundle: string, ...expectation: string[]) =>
    parsePublicationBytes(
      Buffer.from(
        successful([
          ...host,
          "publish-generation",
          "--candidate",
          candidateId,
          "--request",
          request,
          "--bundle",
          bundle,
          ...expectation,
        ]),
      ),
      validatePublishResult,
    );
  const generationA = publish("coexistence-a", a, "--expect-absent");
  assert.equal(generationA.kind, "published");
  const beforeNative = await readFile(f.ledger);
  const native = parsePublicationBytes(
    Buffer.from(
      successful([
        ...host,
        "create-native-source",
        "--request",
        "coexistence-copy",
        "--source-key",
        "private-one",
      ]),
    ),
    validateAcquisitionResult,
  );
  assert.equal(native.kind, "admitted");
  const nativePrefix = await readFile(f.ledger);
  assert.ok(nativePrefix.length > beforeNative.length);
  assert.deepEqual(nativePrefix.subarray(0, beforeNative.length), beforeNative);
  const receiptPath = join(
    f.anchor,
    "academic-os-control-publication",
    "native-sources",
    native.candidateId,
    "receipt.json",
  );
  const receiptBytes = await readFile(receiptPath);

  const generationB = publish(
    "coexistence-b",
    b,
    "--expected-head",
    generationA.receipt.selectedHead.head.byteSha256,
  );
  assert.equal(generationB.kind, "published");
  assert.equal(generationB.replayed, false);
  const selectedB = generationB.receipt.selectedHead.generationId;
  const selectedA = generationA.receipt.selectedHead.generationId;
  assert.notEqual(selectedB, selectedA);
  const finalLedger = await readFile(f.ledger);
  assert.ok(finalLedger.length > nativePrefix.length);
  assert.deepEqual(finalLedger.subarray(0, nativePrefix.length), nativePrefix);
  const inspect = (...selection: string[]) =>
    parsePublicationBytes(
      Buffer.from(
        successful([
          ...packaged,
          "inspect-candidate",
          "--candidate",
          candidateId,
          ...selection,
        ]),
      ),
      validateInspectResult,
    );
  const pinned = inspect("--generation", selectedA);
  assert.equal(pinned.kind, "inspected");
  assert.equal(pinned.selection.generationId, selectedA);
  const current = inspect();
  assert.equal(current.kind, "inspected");
  assert.equal(current.selection.generationId, selectedB);
  const earlier = publish("coexistence-a", a, "--expect-absent");
  assert.equal(earlier.kind, "published");
  assert.equal(earlier.replayed, true);
  assert.deepEqual(earlier.receipt, generationA.receipt);
  assert.deepEqual(earlier.currentHead, generationB.currentHead);
  const nativeRetry = parsePublicationBytes(
    Buffer.from(
      successful([
        ...packaged,
        "retry-native-source",
        "--request",
        "coexistence-copy",
      ]),
    ),
    validateAcquisitionResult,
  );
  assert.equal(nativeRetry.kind, "admitted");
  assert.equal(nativeRetry.replayed, true);
  assert.deepEqual(nativeRetry.receipt, native.receipt);
  assert.deepEqual(await readFile(receiptPath), receiptBytes);
  assert.equal(successful(inspectLegacy), legacyBefore);
  assert.equal(await readFile(definition, "utf8"), legacyBytes);
  assert.deepEqual(await readFile(f.ledger), finalLedger);
  await writeFile(
    join(f.root, "coexistence.json"),
    JSON.stringify(
      {
        generatedBefore: selectedA,
        generatedAfter: selectedB,
        nativeCandidate: native.candidateId,
        ledgerPrefix: {
          byteLength: nativePrefix.length,
          sha256: sha256(nativePrefix),
        },
        ledgerFinal: {
          byteLength: finalLedger.length,
          sha256: sha256(finalLedger),
        },
        nativeReceipt: {
          byteLength: receiptBytes.length,
          sha256: sha256(receiptBytes),
        },
        legacy: "legacy-observation-only",
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
});

it("preserves actual hardlink partitions, contained relative links and Darwin metadata through the public native create", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-acquisition-links");
  context.diagnostic(`Retained native representation fixture ${f.root}`);
  const directory = join(f.source, "nested");
  const name = "Cafe\u0301.dat";
  const file = join(directory, name);
  const data = Buffer.alloc(262181, 37);
  const fork = Buffer.concat([
    Buffer.alloc(1048576, 113),
    Buffer.of(0, 127, 128, 255),
  ]);
  const resourceFork = (path: string) => `${path}/..namedfork/rsrc`;
  await mkdir(directory, { mode: 0o750 });
  await writeFile(file, data, { mode: 0o640 });
  await writeFile(resourceFork(file), fork);
  await link(file, join(directory, "alias"));
  await symlink("alias", join(directory, "relative-link"));
  const attribute = "org.academic-os.fixture-representation";
  const attributeHex = "007fff100a";
  execFileSync("/usr/bin/xattr", ["-wx", attribute, attributeHex, file], {
    timeout: 5000,
  });
  execFileSync("/bin/chmod", ["+a", "everyone deny execute", file], {
    timeout: 5000,
  });
  execFileSync("/usr/bin/chflags", ["nodump,hidden", file], { timeout: 5000 });
  await utimes(
    file,
    new Date("2001-02-03T04:05:06.789Z"),
    new Date("2002-03-04T05:06:07.890Z"),
  );

  const readMetadata = (path: string) => ({
    attribute: execFileSync("/usr/bin/xattr", ["-px", attribute, path], {
      encoding: "utf8",
      timeout: 5000,
    })
      .replace(/\s+/gu, "")
      .toLowerCase(),
    acl: execFileSync("/bin/ls", ["-lde", path], {
      encoding: "utf8",
      timeout: 5000,
    })
      .trimEnd()
      .split("\n")
      .slice(1),
    flags: execFileSync("/usr/bin/stat", ["-f", "%f", path], {
      encoding: "utf8",
      timeout: 5000,
    }).trim(),
  });
  const metadata = readMetadata(file);
  assert.equal(metadata.attribute, attributeHex);
  assert.match(metadata.acl.join("\n"), /everyone deny execute/u);
  assert.notEqual(metadata.flags, "0");
  const sourceStat = await lstat(file, { bigint: true });
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const cli = join(f.host, "src/cli.js");
  const create = f.command([
    cli,
    "controls",
    "create-native-source",
    "--request",
    "acquire-links",
    "--source-key",
    "private-one",
  ]);
  await writeFile(join(f.root, "native-create.json"), create.stdout);
  const report: unknown = JSON.parse(create.stdout);
  assert.ok(validateAcquisitionResult(report), JSON.stringify(report));
  assert.equal(create.status, 0, JSON.stringify(report));
  assert.equal(report.kind, "admitted");

  const payload = join(
    f.anchor,
    "academic-os-control-publication/native-sources",
    report.candidateId,
    "payload",
  );
  const copiedDirectory = join(payload, "nested");
  const copy = join(copiedDirectory, name);
  const original = await lstat(file, { bigint: true });
  const copied = await lstat(copy, { bigint: true });
  for (const field of ["dev", "ino", "ctimeNs"] as const)
    assert.equal(original[field], sourceStat[field], field);
  for (const field of [
    "mode",
    "uid",
    "gid",
    "nlink",
    "birthtimeNs",
    "mtimeNs",
  ] as const) {
    assert.equal(original[field], sourceStat[field], field);
    assert.equal(copied[field], sourceStat[field], field);
  }
  assert.equal(copied.nlink, 2n);
  assert.equal(
    copied.ino,
    (await lstat(join(copiedDirectory, "alias"), { bigint: true })).ino,
  );
  assert.equal(await readlink(join(copiedDirectory, "relative-link")), "alias");
  for (const [source, destination] of [
    [f.source, payload],
    [directory, copiedDirectory],
  ] as const)
    assert.deepEqual(
      (await readdir(destination, { encoding: "buffer" })).sort(Buffer.compare),
      (await readdir(source, { encoding: "buffer" })).sort(Buffer.compare),
    );
  const members = [
    "",
    "nested",
    ...[name, "alias", "relative-link"].map((member) => join("nested", member)),
  ];
  async function physical(root: string) {
    const result = [];
    for (const member of members) {
      const { dev, ino } = await lstat(join(root, member), { bigint: true });
      result.push(`${dev}:${ino}`);
    }
    return new Set(result);
  }
  const sourceObjects = await physical(f.source);
  const copiedObjects = await physical(payload);
  assert.equal(sourceObjects.size, 4);
  assert.equal(copiedObjects.size, 4);
  assert.ok([...copiedObjects].every((object) => !sourceObjects.has(object)));
  for (const path of [file, copy]) {
    assert.deepEqual(readMetadata(path), metadata);
    assert.deepEqual(await readFile(path), data);
    assert.deepEqual(await readFile(resourceFork(path)), fork);
  }

  const ledger = await readFile(f.ledger);
  const inspection = f.command([
    cli,
    "controls",
    "inspect-native-source",
    "--candidate",
    report.candidateId,
  ]);
  assert.equal(inspection.status, 0, inspection.stdout + inspection.stderr);
  const inspected: unknown = JSON.parse(inspection.stdout);
  assert.ok(validateAcquisitionInspectResult(inspected));
  assert.equal(inspected.kind, "source-only");
  assert.deepEqual(inspected.receipt, report.receipt);
  assert.deepEqual(inspected.effects, []);
  assert.deepEqual(await readFile(f.ledger), ledger);
  await writeFile(
    join(f.root, "native-representation-proof.json"),
    JSON.stringify(
      {
        report,
        inspected,
        ledgerSha256: sha256(ledger),
        sourceObjects: [...sourceObjects],
        copiedObjects: [...copiedObjects],
        dataSha256: sha256(data),
        forkSha256: sha256(fork),
        forkBytes: fork.length,
        commands: f.commands,
      },
      null,
      2,
    ),
  );
});

it("refuses an unsupported FIFO before staging a native copy", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-unsupported-fifo");
  context.diagnostic(
    `Retained unsupported native representation fixture ${f.root}`,
  );
  const fifo = join(f.source, "fifo");
  execFileSync("/usr/bin/mkfifo", [fifo], { timeout: 5000 });
  const source = await lstat(fifo, { bigint: true });
  assert.ok(source.isFIFO());
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const ledger = await readFile(f.ledger);
  const create = f.command([
    join(f.host, "src/cli.js"),
    "controls",
    "create-native-source",
    "--request",
    "unsupported-fifo",
    "--source-key",
    "private-one",
  ]);
  const refused: unknown = JSON.parse(create.stdout);
  assert.ok(validateAcquisitionResult(refused), JSON.stringify(refused));
  assert.equal(create.status, 2, JSON.stringify(refused));
  assert.equal(refused.kind, "refused");
  assert.equal(refused.code, "unsupported-representation");
  assert.deepEqual(await readFile(f.ledger), ledger);
  await assert.rejects(
    lstat(join(f.anchor, "academic-os-control-publication/native-sources")),
    {
      code: "ENOENT",
    },
  );
  const retained = await lstat(fifo, { bigint: true });
  assert.ok(retained.isFIFO());
  for (const field of ["dev", "ino", "ctimeNs", "mtimeNs"] as const)
    assert.equal(retained[field], source[field], field);
  await writeFile(
    join(f.root, "unsupported-native-representation.json"),
    JSON.stringify(
      {
        refused,
        unchangedLedgerSha256: sha256(ledger),
        sourceFifoRetained: true,
        stagingAbsent: true,
        commands: f.commands,
      },
      null,
      2,
    ),
  );
});

for (const edge of [
  "before-payload-metadata-copy",
  "before-payload-metadata-barrier",
]) {
  it(`retries a verified owned metadata endpoint after ${edge}`, {
    skip: process.platform !== "darwin",
    timeout: 240000,
  }, async (context) => {
    const { unlink } = await import("node:fs/promises");
    const f = await fixture(`native-epoch-${edge}`);
    context.diagnostic(`Retained native endpoint fixture ${f.root}`);
    await writeFile(join(f.source, "data"), "owned endpoint fixture\n", {
      mode: 0o640,
    });
    const request = await f.request("install-private");
    const installed = await f.run("install-native-source-policy", request);
    assert.equal(installed.status, 0, JSON.stringify(installed.value));
    await writeFile(
      f.checkpoint,
      JSON.stringify({
        edge,
        kind: "payload-metadata-intent",
        action: "throw",
      }),
      { mode: 0o600 },
    );
    const failed = f.command([
      join(f.host, "src/cli.js"),
      "controls",
      "create-native-source",
      "--request",
      "acquire-endpoint",
      "--source-key",
      "private-one",
    ]);
    const failure: unknown = JSON.parse(failed.stdout);
    assert.ok(validateAcquisitionResult(failure), JSON.stringify(failure));
    assert.equal(failure.kind, "recovery-required");
    assert.equal(failed.status, 2);
    await unlink(f.checkpoint);
    const retried = f.command([
      join(f.extracted, "publication.mjs"),
      "retry-native-source",
      "--request",
      "acquire-endpoint",
    ]);
    const report: unknown = JSON.parse(retried.stdout);
    await writeFile(
      join(f.root, "endpoint-proof.json"),
      JSON.stringify(
        { edge, failure, retry: report, commands: f.commands },
        null,
        2,
      ),
    );
    assert.ok(validateAcquisitionResult(report), JSON.stringify(report));
    assert.equal(retried.status, 0, JSON.stringify(report));
    assert.equal(report.kind, "admitted");
    const records = await f.records();
    assert.equal(
      records.filter((r) => r.kind === "native-copy-intent").length,
      1,
    );
    const intent = records.find((r) => r.kind === "native-copy-intent");
    assert.ok(intent?.kind === "native-copy-intent");
    assert.equal(
      records.filter(
        (r) =>
          r.kind === "native-stage-reserved" &&
          r.scope.intentDigest === intent.scope.intentDigest,
      ).length,
      1,
    );
    assert.equal(
      records.filter((r) => r.kind === "native-source-admitted").length,
      1,
    );
  });
}

for (const scenario of [
  "sealed destination",
  "claimed alias",
  "read-only endpoint",
] as const) {
  it(`replays ${scenario} without taking a different copy attempt`, {
    skip: process.platform !== "darwin",
    timeout: 240000,
  }, async (context) => {
    const f = await fixture("native-settled-endpoint-retry");
    context.diagnostic(`Retained native settled endpoint fixture ${f.root}`);
    const source = join(f.source, "data");
    await writeFile(source, "retained payload\n", { mode: 0o640 });
    if (scenario === "claimed alias")
      await link(source, join(f.source, "alias"));
    if (scenario === "read-only endpoint") await chmod(source, 0o400);
    const installed = await f.run(
      "install-native-source-policy",
      await f.request("install-private"),
    );
    assert.equal(installed.status, 0, JSON.stringify(installed.value));
    const fault =
      scenario === "read-only endpoint"
        ? {
            edge: "before-payload-metadata-barrier",
            kind: "payload-metadata-intent",
          }
        : {
            edge: "after-file-sync",
            kind: "native-evidence-sealed",
            purpose: "destination",
          };
    await writeFile(f.checkpoint, JSON.stringify({ ...fault, action: "kill" }));
    const request = "native-settled-endpoint";
    const create = f.command([
      join(f.host, "src/cli.js"),
      "controls",
      "create-native-source",
      "--request",
      request,
      "--source-key",
      "private-one",
    ]);
    assert.equal(create.signal, "SIGKILL", create.stdout + create.stderr);
    const hit = JSON.parse(
      await readFile(join(f.root, "fault-hit.json"), "utf8"),
    );
    assert.equal(hit.pid, create.pid);
    await rm(f.checkpoint);
    const interrupted = await f.records();
    const stage = interrupted.find(
      (row) =>
        row.kind === "native-stage-reserved" && row.scope.requestId === request,
    );
    assert.ok(stage?.kind === "native-stage-reserved");
    const sources = join(
      f.anchor,
      "academic-os-control-publication/native-sources",
    );
    const prior = join(
      sources,
      ".staging",
      stage.scope.attemptId,
      "payload/data",
    );
    const before = await stat(prior, { bigint: true });
    const retry = f.command([
      join(f.extracted, "publication.mjs"),
      "retry-native-source",
      "--request",
      request,
    ]);
    assert.equal(retry.status, 0, retry.stdout + retry.stderr);
    const outcome: unknown = JSON.parse(retry.stdout);
    assert.ok(
      validateAcquisitionResult(outcome) && outcome.kind === "admitted",
    );
    const final = join(sources, outcome.candidateId, "payload/data");
    const after = await stat(final, { bigint: true });
    assert.equal(after.ino, before.ino);
    assert.equal(after.ctimeNs, before.ctimeNs);
    if (scenario === "claimed alias")
      assert.equal(
        (await stat(join(final, "../alias"), { bigint: true })).ino,
        after.ino,
      );
    const settled = (await f.records()).filter(
      (row) => row.kind === "native-source-admitted",
    );
    assert.equal(settled.length, 1);
  });
}

for (const endpoint of ["foreign inode", "changed bytes"] as const) {
  it(`retains a metadata endpoint with ${endpoint} and advances the same request`, {
    skip: process.platform !== "darwin",
    timeout: 240000,
  }, async (context) => {
    const f = await fixture("native-altered-epoch-endpoint");
    context.diagnostic(`Retained altered endpoint fixture ${f.root}`);
    const source = join(f.source, "data");
    const original = "original data\n";
    await writeFile(source, original, { mode: 0o640 });
    const installed = await f.run(
      "install-native-source-policy",
      await f.request("install-private"),
    );
    assert.equal(installed.status, 0, JSON.stringify(installed.value));
    await writeFile(
      f.checkpoint,
      JSON.stringify({
        edge:
          endpoint === "foreign inode"
            ? "before-payload-metadata-copy"
            : "before-payload-metadata-barrier",
        kind: "payload-metadata-intent",
        action: "kill",
      }),
    );
    const request = "native-altered-epoch";
    const command = (action: string, ...extra: string[]) =>
      f.command([
        join(f.host, "src/cli.js"),
        "controls",
        action,
        "--request",
        request,
        ...extra,
      ]);
    const create = command(
      "create-native-source",
      "--source-key",
      "private-one",
    );
    assert.equal(create.signal, "SIGKILL", create.stdout + create.stderr);
    await rm(f.checkpoint);
    const stage = (await f.records()).find(
      (row) =>
        row.kind === "native-stage-reserved" && row.scope.requestId === request,
    );
    assert.ok(stage?.kind === "native-stage-reserved");
    const sources = join(
      f.anchor,
      "academic-os-control-publication/native-sources",
    );
    const old = join(
      sources,
      ".staging",
      stage.scope.attemptId,
      "payload/data",
    );
    const saved = join(f.root, "original-staged-data");
    const before = await stat(old, { bigint: true });
    const changed = endpoint === "foreign inode" ? original : "modified data\n";
    if (endpoint === "foreign inode") await rename(old, saved);
    await writeFile(old, changed, { mode: 0o640 });
    const altered = await stat(old, { bigint: true });
    if (endpoint === "foreign inode") assert.notEqual(altered.ino, before.ino);
    else assert.equal(altered.ino, before.ino);
    assert.equal(altered.size, before.size);
    const refused = command("retry-native-source");
    assert.equal(refused.status, 2, refused.stdout + refused.stderr);
    const pending = (await f.records()).findLast(
      (row) =>
        row.kind === "native-attempt-retained" &&
        row.scope.requestId === request,
    );
    assert.ok(pending?.kind === "native-attempt-retained");
    assert.equal(pending.reason, "identity-not-at-transition-endpoint");
    assert.equal(pending.scope.attemptId, stage.scope.attemptId);
    const next = command("retry-native-source");
    assert.equal(next.status, 0, next.stdout + next.stderr);
    const admitted: unknown = JSON.parse(next.stdout);
    assert.ok(
      validateAcquisitionResult(admitted) && admitted.kind === "admitted",
    );
    assert.equal(
      await readFile(
        join(sources, admitted.candidateId, "payload/data"),
        "utf8",
      ),
      original,
    );
    assert.equal((await stat(old, { bigint: true })).ino, altered.ino);
    assert.equal(await readFile(old, "utf8"), changed);
    assert.equal(await readFile(source, "utf8"), original);
    if (endpoint === "foreign inode")
      assert.equal(await readFile(saved, "utf8"), original);
  });
}

it("resumes the exact source after access time changes before the first raw observation seal", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-frozen-source-restart");
  context.diagnostic(`Retained early native restart fixture ${f.root}`);
  const member = join(f.source, "member.txt");
  await writeFile(member, "private source contents\n", { mode: 0o640 });
  await utimes(member, 946684800, 946684801);
  const original = await stat(member, { bigint: true });
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-file-sync",
      kind: "native-copy-intent",
      action: "kill",
    }),
  );
  const request = "native-frozen-source";
  const create = f.command([
    join(f.host, "src/cli.js"),
    "controls",
    "create-native-source",
    "--request",
    request,
    "--source-key",
    "private-one",
  ]);
  assert.equal(create.signal, "SIGKILL", create.stdout + create.stderr);
  await rm(f.checkpoint);
  const prefix = await readFile(f.ledger);
  const before = await f.records();
  const intent = before.find((row) => row.kind === "native-copy-intent");
  assert.ok(intent?.kind === "native-copy-intent");
  assert.ok(intent.sourceAccessTimesBase64);
  const accessTimes = Buffer.from(intent.sourceAccessTimesBase64, "base64");
  assert.equal(accessTimes.length, 24);
  assert.equal(
    accessTimes.readBigInt64BE(12) * 1000000000n +
      BigInt(accessTimes.readUInt32BE(20)),
    original.atimeNs,
  );
  assert.equal(
    before.some(
      (row) =>
        row.kind === "native-evidence-sealed" &&
        row.scope.intentDigest === intent.scope.intentDigest,
    ),
    false,
  );
  assert.equal(await readFile(member, "utf8"), "private source contents\n");
  const observed = await stat(member, { bigint: true });
  assert.notEqual(observed.atimeNs, original.atimeNs);
  assert.equal(observed.ctimeNs, original.ctimeNs);
  assert.equal(observed.mtimeNs, original.mtimeNs);
  const retry = f.command([
    join(f.extracted, "publication.mjs"),
    "retry-native-source",
    "--request",
    request,
  ]);
  assert.equal(retry.status, 0, retry.stdout + retry.stderr);
  const outcome: unknown = JSON.parse(retry.stdout);
  assert.ok(validateAcquisitionResult(outcome) && outcome.kind === "admitted");
  assert.equal(outcome.candidateId, intent.scope.candidateId);
  const receipt = (await f.records()).find(
    (row) =>
      row.kind === "native-receipt-intent" &&
      row.scope.intentDigest === intent.scope.intentDigest,
  );
  assert.ok(receipt?.kind === "native-receipt-intent");
  assert.deepEqual(receipt.body.sourceBefore.planned, intent.source.manifest);
  const sourceBefore = await readFile(
    join(
      f.anchor,
      "academic-os-control-publication/native-sources",
      outcome.candidateId,
      "evidence/source-before-chunk-0",
    ),
  );
  assert.equal(intent.source.manifest.chunkCount, 1);
  assert.equal(sha256(sourceBefore), intent.source.manifest.sha256);
  assert.deepEqual(
    (await readFile(f.ledger)).subarray(0, prefix.length),
    prefix,
  );
});

it("preserves the unsealed intent if source bytes change before retry", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-unsealed-source-change");
  context.diagnostic(`Retained unsealed native source fixture ${f.root}`);
  const member = join(f.source, "member.txt");
  await writeFile(member, "old source contents\n", { mode: 0o640 });
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-file-sync",
      kind: "native-copy-intent",
      action: "kill",
    }),
  );
  const request = "native-unsealed-source-change";
  const create = f.command([
    join(f.host, "src/cli.js"),
    "controls",
    "create-native-source",
    "--request",
    request,
    "--source-key",
    "private-one",
  ]);
  assert.equal(create.signal, "SIGKILL", create.stdout + create.stderr);
  await rm(f.checkpoint);
  const prefix = await readFile(f.ledger);
  await writeFile(member, "new source contents\n");
  const retry = f.command([
    join(f.extracted, "publication.mjs"),
    "retry-native-source",
    "--request",
    request,
  ]);
  assert.notEqual(retry.status, 0, retry.stdout + retry.stderr);
  const result: unknown = JSON.parse(retry.stdout);
  assert.ok(
    validateAcquisitionResult(result) && result.kind === "recovery-required",
  );
  assert.equal(result.code, "durability-unavailable");
  assert.deepEqual(await readFile(f.ledger), prefix);
  await assert.rejects(
    stat(
      join(f.anchor, "academic-os-control-publication/native-sources/.staging"),
    ),
    { code: "ENOENT" },
  );
});

it("retains an unclaimed receipt file and settles the same promoted copy", {
  skip: process.platform !== "darwin",
  timeout: 240000,
}, async (context) => {
  const f = await fixture("native-receipt-creation-gap");
  context.diagnostic(`Retained native receipt gap fixture ${f.root}`);
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-create-regular",
      kind: "native-receipt-intent",
      action: "kill",
    }),
  );
  const request = "native-receipt-gap";
  const create = f.command([
    join(f.host, "src/cli.js"),
    "controls",
    "create-native-source",
    "--request",
    request,
    "--source-key",
    "private-one",
  ]);
  assert.equal(create.signal, "SIGKILL", create.stdout + create.stderr);
  await rm(f.checkpoint);
  const rows = await f.records();
  const pending = rows.find(
    (record) => record.kind === "native-receipt-intent",
  );
  assert.ok(pending?.kind === "native-receipt-intent");
  const envelope = join(
    f.anchor,
    "academic-os-control-publication/native-sources",
    pending.scope.candidateId,
  );
  const residue = join(envelope, "receipt-stage-1");
  const foreign = await stat(residue, { bigint: true });
  const exact = Buffer.from(encodePublication(pending.body));
  await writeFile(residue, exact);
  const physical = await stat(envelope, { bigint: true });
  const resume = () =>
    f.command([
      join(f.extracted, "publication.mjs"),
      "retry-native-source",
      "--request",
      request,
    ]);
  await writeFile(
    f.checkpoint,
    JSON.stringify({
      edge: "after-exclusive-promote",
      kind: "promotion-intent",
      action: "kill",
    }),
  );
  const moved = resume();
  assert.equal(moved.signal, "SIGKILL", moved.stdout + moved.stderr);
  const movedReceipt = await stat(join(envelope, "receipt.json"), {
    bigint: true,
  });
  assert.equal(
    (await f.records()).some(
      (record) => record.kind === "native-source-admitted",
    ),
    false,
  );
  await rm(f.checkpoint);
  const retry = resume();
  assert.equal(retry.status, 0, retry.stdout + retry.stderr);
  const outcome: unknown = JSON.parse(retry.stdout);
  assert.ok(validateAcquisitionResult(outcome) && outcome.kind === "admitted");
  assert.equal(outcome.candidateId, pending.scope.candidateId);
  assert.equal((await stat(envelope, { bigint: true })).ino, physical.ino);
  assert.equal((await stat(residue, { bigint: true })).ino, foreign.ino);
  assert.notEqual(movedReceipt.ino, foreign.ino);
  assert.equal(
    (await stat(join(envelope, "receipt.json"), { bigint: true })).ino,
    movedReceipt.ino,
  );
  assert.deepEqual(await readFile(residue), exact);
  assert.deepEqual(await readFile(join(envelope, "receipt.json")), exact);
  const remaining = await f.records();
  assert.equal(
    remaining.filter((record) => record.kind === "native-source-admitted")
      .length,
    1,
  );
  assert.equal(
    remaining.filter(
      (record) =>
        record.kind === "native-stage-reserved" &&
        record.scope.requestId === request,
    ).length,
    1,
  );
});

it("looks up completed native acquisition with unavailable source and policy after fresh-attempt capacity is exhausted", {
  skip: process.platform !== "darwin",
  timeout: 300000,
}, async (context) => {
  const { randomBytes } = await import("node:crypto");
  const { open, rename, stat } = await import("node:fs/promises");
  const { encodePublication, sha256 } = await import(
    "../../src/controls-publication/codec.js"
  );
  const { ReplayAllocation, maximumReplayAllocation } = await import(
    "../../src/controls-publication/replay-allocation.js"
  );
  const { parseBytes, validateMixedEvent } = await import(
    "../../src/controls-publication/schema.js"
  );
  const f = await fixture("native-completed-capacity");
  context.diagnostic(`Retained completed replay fixture ${f.root}`);
  await writeFile(join(f.source, "data"), "completed native acquisition\n", {
    mode: 0o640,
  });
  const installed = await f.run(
    "install-native-source-policy",
    await f.request("install-private"),
  );
  assert.equal(installed.status, 0, JSON.stringify(installed.value));
  const create = (requestId: string) =>
    f.command([
      join(f.host, "src/cli.js"),
      "controls",
      "create-native-source",
      "--request",
      requestId,
      "--source-key",
      "private-one",
    ]);
  const created = create("completed-native");
  const original: unknown = JSON.parse(created.stdout);
  assert.ok(validateAcquisitionResult(original), JSON.stringify(original));
  assert.equal(created.status, 0, JSON.stringify(original));
  assert.equal(original.kind, "admitted");
  if (original.kind !== "admitted")
    throw Error("Native source was not admitted.");

  const originalBytes = await readFile(f.ledger);
  const events = originalBytes
    .toString("utf8")
    .trimEnd()
    .split("\n")
    .map((line) => parseBytes(Buffer.from(line), validateMixedEvent));
  const allocation = new ReplayAllocation();
  const nativeScopes = new Set<string>();
  let compactRows = 0;
  for (const event of events) {
    const record = event.record;
    if (record.kind === "native-copy-intent") {
      nativeScopes.add(record.scope.intentDigest);
      allocation.retainReferencedBytes(nativeCopyRequestAllocation);
    }
    const compact =
      "scope" in record &&
      nativeScopes.has(record.scope.intentDigest) &&
      compactAcquisitionRecord(record, encodePublication(event).byteLength);
    if (compact) compactRows++;
    else allocation.retain(record);
    allocation.addRow(acquisitionRowWorkspace(record, compact));
  }
  assert.ok(compactRows > 0);
  allocation.retainReferencedBytes(compactReferenceAllocation(compactRows));
  const claim = events.find(
    (event) => event.record.kind === "file-claimed",
  )?.record;
  assert.ok(claim?.kind === "file-claimed");
  let sequence = events.length;
  const last = events.at(-1);
  assert.ok(last);
  let previous = sha256(encodePublication(last));
  let ledgerBytes = originalBytes.byteLength;
  const ledger = await open(f.ledger, "a");
  try {
    while (allocation.byteLength < maximumReplayAllocation - 1024 * 1024) {
      const row: Extract<MixedRecord, { kind: "file-claimed" }> =
        structuredClone(claim);
      row.requestId = "capacity-padding";
      row.attemptId = "capacity-padding";
      row.path = `capacity-padding-${sequence}`;
      row.file.object.inode = String(900000 + sequence);
      row.file.metadata.aclBytesBase64 = randomBytes(65536).toString("base64");
      const event: MixedEvent = {
        schemaVersion: 1,
        sequence,
        previousEventByteSha256: previous,
        record: row,
      };
      const encoded = encodePublication(event);
      assert.ok(validateMixedEvent(event));
      allocation.retain(row);
      allocation.addRow();
      await ledger.write(encoded);
      await ledger.write("\n");
      ledgerBytes += encoded.byteLength + 1;
      sequence++;
      previous = sha256(encoded);
    }
    await ledger.sync();
  } finally {
    await ledger.close();
  }
  const before = await readFile(f.ledger),
    beforeHash = sha256(before);
  const refused = create("fresh-must-refuse-capacity");
  const refusal: unknown = JSON.parse(refused.stdout);
  await writeFile(
    join(f.root, "fresh-capacity-refusal.json"),
    JSON.stringify(refusal, null, 2),
  );
  assert.equal(refused.status, 2, JSON.stringify(refusal));
  assert.match(refused.stdout, /complete recovery suffix.*256 MiB/u);
  assert.deepEqual(await readFile(f.ledger), before);

  await rename(f.source, join(f.enclosure, "snapshot-unavailable"));
  await assert.rejects(stat(f.source), { code: "ENOENT" });
  await writeFile(
    f.checkpoint,
    JSON.stringify({ edge: "before-file-sync", action: "throw" }),
    { mode: 0o600 },
  );
  const retry = f.command([
    join(f.extracted, "publication.mjs"),
    "retry-native-source",
    "--request",
    "completed-native",
  ]);
  const retried: unknown = JSON.parse(retry.stdout);
  assert.ok(validateAcquisitionResult(retried), JSON.stringify(retried));
  assert.equal(retry.status, 0, JSON.stringify(retried));
  assert.equal(retried.kind, "admitted");
  if (retried.kind === "admitted")
    assert.deepEqual(retried.receipt, original.receipt);
  await assert.rejects(stat(join(f.root, "fault-hit.json")), {
    code: "ENOENT",
  });
  assert.deepEqual(await readFile(f.ledger), before);

  const selected = events.findLast(
    (event) => event.record.kind === "native-source-policy-selector-settled",
  )?.record;
  assert.ok(selected?.kind === "native-source-policy-selector-settled");
  const generation = join(
    f.anchor,
    "academic-os-control-publication",
    "native-source-policy",
    `${selected.generation.sha256}.json`,
  );
  await rename(generation, join(f.root, "policy-generation-unavailable.json"));
  await assert.rejects(stat(generation), { code: "ENOENT" });
  await writeFile(
    f.checkpoint,
    JSON.stringify({ edge: "before-directory-sync", action: "throw" }),
    { mode: 0o600 },
  );
  const replay = create("completed-native"),
    replayed: unknown = JSON.parse(replay.stdout);
  assert.ok(validateAcquisitionResult(replayed), JSON.stringify(replayed));
  assert.equal(replay.status, 0, JSON.stringify(replayed));
  assert.equal(replayed.kind, "admitted");
  if (replayed.kind === "admitted")
    assert.deepEqual(replayed.receipt, original.receipt);
  await assert.rejects(stat(join(f.root, "fault-hit.json")), {
    code: "ENOENT",
  });
  assert.deepEqual(await readFile(f.ledger), before);
  const records = await f.records();
  assert.equal(
    records.filter((row) => row.kind === "native-copy-intent").length,
    1,
  );
  const intent = records.find((row) => row.kind === "native-copy-intent");
  assert.ok(intent?.kind === "native-copy-intent");
  assert.equal(
    records.filter(
      (row) =>
        row.kind === "native-stage-reserved" &&
        row.scope.intentDigest === intent.scope.intentDigest,
    ).length,
    1,
  );
  assert.equal(
    records.filter((row) => row.kind === "native-source-admitted").length,
    1,
  );
  await writeFile(
    join(f.root, "completed-capacity-proof.json"),
    JSON.stringify(
      {
        created: original,
        freshRefusal: refusal,
        retry: retried,
        replay: replayed,
        padding: {
          rows: sequence,
          ledgerBytes,
          replayAllocationBytes: allocation.byteLength,
          maximumReplayAllocation,
        },
        ledgerBeforeSha256: beforeHash,
        ledgerAfterSha256: sha256(await readFile(f.ledger)),
        sourceUnavailable: true,
        selectedPolicyUnavailable: true,
        fileSyncTrapHit: false,
        directorySyncTrapHit: false,
        nativeIntentCount: 1,
        nativeAttemptCount: 1,
        admissionCount: 1,
        commands: f.commands,
      },
      null,
      2,
    ),
  );
});
