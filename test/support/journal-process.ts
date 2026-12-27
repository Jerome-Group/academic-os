import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

const resources = new WeakMap<TestContext, AsyncDisposableStack>();

function journalResources(t: TestContext): AsyncDisposableStack {
  const existing = resources.get(t);
  if (existing) return existing;
  const stack = new AsyncDisposableStack();
  resources.set(t, stack);
  t.after(() => stack.disposeAsync());
  return stack;
}

export async function journalFixture(
  t: TestContext,
  name: string,
): Promise<string> {
  const root = await mkdtemp(
    join(process.env.AOS_JOURNAL_EVIDENCE_ROOT ?? tmpdir(), `journal-${name}-`),
  );
  if (!process.env.AOS_JOURNAL_EVIDENCE_ROOT)
    journalResources(t).defer(() => rm(root, { recursive: true, force: true }));
  return await realpath(root);
}

export function journalProcess(
  t: TestContext,
  root: string,
  name: string,
  args: string[],
  environment: NodeJS.ProcessEnv = {},
) {
  const messages: unknown[] = [];
  const waiters: Array<{
    kind: string;
    resolve: () => void;
    reject: (reason: Error) => void;
  }> = [];
  const child = spawn(process.execPath, args, {
    env: { ...process.env, ...environment },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  let stdout = "";
  let stderr = "";
  assert.ok(child.stdout);
  assert.ok(child.stderr);
  child.stdout.on("data", (chunk) => {
    stdout += String(chunk);
  });
  child.stderr.on("data", (chunk) => {
    stderr += String(chunk);
  });
  const idleLimitMs = 45_000;
  const activePhaseLimitMs = 2 * idleLimitMs;
  let idleDeadline: NodeJS.Timeout | undefined;
  let phaseDeadline: NodeJS.Timeout | undefined;
  let mayReportProgress = false;
  let progressEvents = 0;
  const clearDeadlines = () => {
    clearTimeout(idleDeadline);
    clearTimeout(phaseDeadline);
  };
  const waitFor = (phase: "startup" | "barrier hold" | "resume") => {
    clearDeadlines();
    mayReportProgress = phase !== "barrier hold";
    const expire = (reason: "idle" | "phase") => {
      clearDeadlines();
      stderr += `\nJournal fixture timed out during ${phase} (${reason}).\n`;
      child.kill("SIGKILL");
    };
    idleDeadline = setTimeout(() => expire("idle"), idleLimitMs);
    if (mayReportProgress)
      phaseDeadline = setTimeout(() => expire("phase"), activePhaseLimitMs);
  };
  waitFor("startup");
  child.on("message", (message) => {
    if (typeof message !== "object" || message === null || !("kind" in message))
      return;
    if (message.kind === "progress") {
      progressEvents += 1;
      if (mayReportProgress) idleDeadline?.refresh();
      return;
    }
    messages.push(message);
    if (message.kind === "barrier") waitFor("barrier hold");
    for (const waiter of waiters.splice(0)) {
      if (message.kind === waiter.kind) waiter.resolve();
      else waiters.push(waiter);
    }
  });
  let terminal: Error | undefined;
  const rejectWaiters = (reason: Error) => {
    terminal = reason;
    for (const waiter of waiters.splice(0))
      waiter.reject(
        new Error(`Child did not reach ${waiter.kind}`, { cause: reason }),
      );
  };
  const closed = new Promise<void>((resolve) =>
    child.once("close", () => resolve()),
  );
  const done = new Promise<{
    code: number | null;
    signal: NodeJS.Signals | null;
    stdout: string;
    stderr: string;
  }>((resolve, reject) => {
    child.on("error", (error) => {
      rejectWaiters(error);
      reject(error);
    });
    child.on("close", async (code, signal) => {
      clearDeadlines();
      const result = { code, signal, stdout, stderr };
      try {
        await writeFile(
          join(root, `${name}.json`),
          JSON.stringify(
            { args, messages, progressEvents, ...result },
            null,
            2,
          ),
        );
        rejectWaiters(
          terminal ?? new Error(`Child exited: ${stderr} ${stdout}`),
        );
        resolve(result);
      } catch (error) {
        rejectWaiters(
          error instanceof Error ? error : new Error(String(error)),
        );
        reject(error);
      }
    });
  });
  void done.catch(() => undefined);
  journalResources(t).defer(async () => {
    clearDeadlines();
    if (child.exitCode === null && child.signalCode === null)
      child.kill("SIGKILL");
    await closed;
    await done.catch(() => undefined);
  });
  return {
    child,
    done,
    release() {
      waitFor("resume");
      child.send("release");
    },
    async wait(kind: string) {
      if (
        messages.some(
          (message) =>
            typeof message === "object" &&
            message !== null &&
            "kind" in message &&
            message.kind === kind,
        )
      )
        return;
      if (terminal)
        throw new Error(`Child did not reach ${kind}`, { cause: terminal });
      await new Promise<void>((resolve, reject) =>
        waiters.push({ kind, resolve, reject }),
      );
    },
  };
}

export async function optionalBytes(path: string): Promise<Buffer> {
  return await readFile(path).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return Buffer.alloc(0);
    throw error;
  });
}
