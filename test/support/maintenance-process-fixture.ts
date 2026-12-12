import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
export async function maintenanceProcessFixture(
  t: TestContext,
  input: {
    runner: "repository" | "check-budget";
    behavior: "normal" | "success" | "ignore-term" | "descendant" | "volume";
    logFault?:
      | "open"
      | "write"
      | "finish"
      | "slow"
      | "paused-write"
      | "paused-close"
      | "paused-stall"
      | "finish-stall";
    timeoutMs?: number;
    startupDelayMs?: number;
    unavailable?: boolean;
  },
) {
  const retained = process.env.AOS_MAINTENANCE_PROCESS_EVIDENCE_ROOT;
  const root = await mkdtemp(
    join(retained ?? tmpdir(), "maintenance-process-"),
  );
  if (retained === undefined)
    t.after(() => rm(root, { recursive: true, force: true }));
  const pidFiles = [join(root, "child.pid"), join(root, "descendant.pid")];
  const marker = join(root, "effect");
  const log = join(root, "repository.log");
  if (input.logFault === "open") await writeFile(log, "original log\n");
  const executable = join(root, "fake-codex.mjs");
  const descendantCode = `
const {writeFileSync} = require('node:fs');
writeFileSync(${JSON.stringify(pidFiles[1])}, String(process.pid));
process.on('SIGTERM', () => {});
process.stdout.write('descendant ready\\n', () => process.send?.('stdout-written'));
setTimeout(() => process.exit(0), 3000);
`;
  await writeFile(
    executable,
    `#!${process.execPath}
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {writeFileSync} from 'node:fs';
if (process.argv.includes('--warm')) process.exit(0);
writeFileSync(${JSON.stringify(pidFiles[0])}, String(process.pid));
if (${JSON.stringify(input.runner)} === 'check-budget') {
  if (process.argv.slice(-3).join(' ') === 'npm run build') process.exit(0);
  setTimeout(()=>process.stdout.write(JSON.stringify({checks:[]})),510);
} else {
const behavior = ${JSON.stringify(input.behavior)};
const waitForDescendantOutput = behavior === 'descendant' && ${input.logFault === "write"};
if (behavior === 'ignore-term' || behavior === 'descendant') process.on('SIGTERM', () => {});
if (behavior === 'descendant') {
  const stdio = ['ignore', 'inherit', 'inherit'];
  if (waitForDescendantOutput) stdio.push('ipc');
  const child = spawn(process.execPath, ['-e', ${JSON.stringify(descendantCode)}], {stdio});
  if (waitForDescendantOutput) {
    child.once('message', (message) => {
      if (message === 'stdout-written') process.exit(0);
    });
    child.once('exit', () => process.exit(1));
  } else {
    child.unref();
  }
}
if (behavior !== 'descendant') {
  process.stdout.write('diagnostic stdout\\n');
  process.stderr.write('diagnostic stderr\\n');
}
if (behavior === 'volume') {
  await Promise.all([process.stdout,process.stderr].map(async stream => {
    for (let i=0;i<64;i++) {
      if (!stream.write(Buffer.alloc(65536,stream===process.stdout?120:121))) await once(stream,'drain');
    }
  }));
}
if (behavior === 'normal') process.exitCode = 7;
if (behavior === 'ignore-term' || behavior === 'descendant') {
  setTimeout(() => writeFileSync(${JSON.stringify(marker)}, 'effect'), 600);
  if (!waitForDescendantOutput)
    setTimeout(() => process.exit(0), behavior === 'descendant' ? 100 : 3000);
}
}
`,
    { mode: 0o700 },
  );
  assert.equal(spawnSync(executable, ["--warm"], { timeout: 5000 }).status, 0);
  const stateRoot = join(root, "State");
  const checkout = join(root, "checkout");
  const fixtureRoot = join(root, "fixture");
  await mkdir(checkout);
  await mkdir(fixtureRoot, { mode: 0o700 });
  const exercisesExpiry =
    input.behavior === "ignore-term" ||
    input.logFault === "paused-stall" ||
    input.logFault === "finish-stall";
  const repositoryTimeoutMs =
    input.timeoutMs ?? (exercisesExpiry ? 250 : 1_500);
  const runner = join(root, "runner.mjs");
  const repositoryApi = new URL(
    "../../src/routine/repository-repair-process.js",
    import.meta.url,
  ).href;
  await writeFile(
    runner,
    `import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {holdLogWrites} from ${JSON.stringify(new URL("./held-log-writes.js", import.meta.url).href)};
const original = fs.createWriteStream;
const fault = ${JSON.stringify(input.logFault ?? "")};
let maxBuffered = 0, backpressureEvents = 0;
let processStarted, releaseLog;
const streams = [];
fs.createWriteStream = (path, options) => {
  if (!String(path).endsWith('repository.log')) return original(path,options);
  processStarted = performance.now();
  process.send?.({kind:"fixture-ready"});
  const stream = original(path,options);
  streams.push(stream);
  const write = stream.write.bind(stream);
  stream.write = (...args) => {
    const ready = write(...args);
    maxBuffered = Math.max(maxBuffered,stream.writableLength);
    if (!ready) {
      backpressureEvents++;
      if (fault === "slow") process.send?.({kind:"log-backpressure"});
    }
    return ready;
  };
  if (fault === 'write' || fault === 'finish' || fault === 'paused-write') {
    const method = fault === 'finish' ? '_final' : '_write';
    stream[method] = (...args) => setTimeout(() => args.at(-1)(Object.assign(new Error('synthetic disk full'),{code:'ENOSPC'})), 50);
  }
  if (fault === 'paused-close') stream._write = () => setTimeout(() => stream.destroy(), 50);
  if (fault === 'finish-stall' || fault === 'paused-stall') {
    stream[fault === 'finish-stall' ? '_final' : '_write'] = () => {
      const pending = setInterval(() => {}, 100);
      stream.once('close', () => clearInterval(pending));
    };
  }
  if (fault === 'slow') releaseLog = holdLogWrites(stream);
  return stream;
};
process.on("message",message=>{if(message?.kind==="release-log")releaseLog?.();});
syncBuiltinESMExports();
const {runRepositoryProcess} = await import(${JSON.stringify(repositoryApi)});
const {createRepositoryRepairPorts} = await import(${JSON.stringify(new URL("../../src/routine/repository-repair-adapters.js", import.meta.url).href)});
await new Promise(resolve => setTimeout(resolve, ${input.startupDelayMs ?? 0}));
const started = performance.now();
let result;
try {
  if (${JSON.stringify(input.runner)} === 'repository') result = await runRepositoryProcess({executable:${JSON.stringify(input.unavailable ? join(root, "missing") : executable)},args:[],cwd:${JSON.stringify(root)},log:${JSON.stringify(log)},timeoutMs:${repositoryTimeoutMs}});
  else {
    const originalTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (callback,delay,...args)=>originalTimeout(callback,delay > 100000 ? delay/1000 : delay,...args);
    const ports = createRepositoryRepairPorts({repositoryRoot:${JSON.stringify(checkout)},privateStateRoot:${JSON.stringify(stateRoot)},codexPath:${JSON.stringify(executable)},ghPath:'/unavailable-fixture-gh'});
    result = await ports.checks({root:${JSON.stringify(checkout)},fixtureRoot:${JSON.stringify(fixtureRoot)},branch:'codex/fixture',base:'fixture'},${JSON.stringify(join(root, "checks"))});
  }
} catch(error) {result = {error:{message:error.message,code:error.code}};}
await writeFile(${JSON.stringify(join(root, "result.json"))},JSON.stringify({elapsedMs:performance.now()-started,processElapsedMs:processStarted === undefined ? undefined : performance.now()-processStarted,result,maxBuffered,backpressureEvents,streams:streams.map(stream=>({closed:stream.closed,destroyed:stream.destroyed,writableFinished:stream.writableFinished,length:stream.writableLength})),activeTimeouts:process.getActiveResourcesInfo().filter(name=>name==='Timeout').length}));
process.exit(0);
`,
  );
  const child = spawn(process.execPath, [runner], {
    detached: true,
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  let stdout = "",
    stderr = "",
    watchdogFired = false;
  assert.ok(child.stdout && child.stderr);
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const pids = async () => {
    const owned: number[] = [];
    for (const path of pidFiles) {
      try {
        owned.push(Number(await readFile(path, "utf8")));
      } catch {}
    }
    return owned;
  };
  const kill = async () => {
    for (const pid of [...(await pids()), child.pid]) {
      if (pid === undefined) continue;
      try {
        process.kill(-pid, "SIGKILL");
      } catch {}
      try {
        process.kill(pid, "SIGKILL");
      } catch {}
    }
  };
  let ready = false;
  let watchdog = setTimeout(() => {
    watchdogFired = true;
    void kill();
  }, 5000);
  let logReleased = false;
  child.on("message", (message) => {
    if (
      !logReleased &&
      typeof message === "object" &&
      message !== null &&
      "kind" in message &&
      message.kind === "log-backpressure"
    ) {
      logReleased = true;
      child.send({ kind: "release-log" });
    }
    if (
      ready ||
      typeof message !== "object" ||
      message === null ||
      !("kind" in message) ||
      message.kind !== "fixture-ready"
    )
      return;
    ready = true;
    clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      watchdogFired = true;
      void kill();
    }, 2000);
  });
  t.after(async () => {
    clearTimeout(watchdog);
    await kill();
  });
  const exit = await new Promise<{
    code: number | null;
    signal: NodeJS.Signals | null;
  }>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code, signal) => resolve({ code, signal }));
  });
  clearTimeout(watchdog);
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const ownedPids = await pids();
  const aliveAtReturn = ownedPids.filter(alive);
  let report:
    | {
        elapsedMs: number;
        processElapsedMs?: number;
        result: {
          error?: { code?: string; message: string };
          code?: number;
          passed?: boolean;
          output?: string;
        };
        activeTimeouts: number;
        maxBuffered: number;
        backpressureEvents: number;
        streams: Array<{
          closed: boolean;
          destroyed: boolean;
          writableFinished: boolean;
          length: number;
        }>;
      }
    | undefined;
  try {
    report = JSON.parse(await readFile(join(root, "result.json"), "utf8"));
  } catch {}
  await kill();
  const evidence = {
    root,
    input,
    exit,
    watchdogFired,
    ready,
    logReleased,
    ownedPids,
    aliveAtReturn,
    report,
    stdout,
    stderr,
  };
  await writeFile(
    join(root, "evidence.json"),
    JSON.stringify(evidence, null, 2),
  );
  assert.equal(
    watchdogFired,
    false,
    `external watchdog fired: ${JSON.stringify(evidence)}`,
  );
  assert.equal(exit.code, 0, stderr);
  assert.ok(report, `controller returned no result: ${stderr}`);
  assert.equal(
    report.activeTimeouts,
    0,
    "a lifecycle deadline remains active after return",
  );
  assert.deepEqual(
    aliveAtReturn,
    [],
    "owned descendants remain active after return",
  );
  return { ...evidence, report, marker, log, pidFiles };
}
