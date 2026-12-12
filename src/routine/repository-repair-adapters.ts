import { retainFullCheckDiagnostics } from "./repository-full-check-diagnostics.js";
import {
  concludeRepositoryRepairIssue,
  deliverRepositoryRepairAcceptance,
  renderRepositoryRepairIssue,
} from "./repository-repair-issue.js";
import {
  repositoryDiagnosticSignature,
  repositoryFixtureRoot,
  repositorySandboxArguments,
  runRepositoryProcess,
} from "./repository-repair-process.js";
import { runRepositoryRepairSession } from "./repository-repair-session.js";

export { renderRepositoryRepairIssue } from "./repository-repair-issue.js";

export {
  repositoryDiagnosticSignature,
  repositorySandboxArguments,
  runRepositoryProcess,
} from "./repository-repair-process.js";

import { createHash, randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { FULL_CHECK_PROFILE_TIMEOUT_MS } from "../capabilities/checks.js";
import { isRecord } from "../conformance/value-shape.js";
import {
  observeProtectedRepairPullRequest,
  repairRepository,
} from "./repository-repair-protected-merge.js";
import type {
  RepositoryCandidate,
  RepositoryCheckEvidence,
  RepositoryRepairPorts,
} from "./repository-repair-types.js";

const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const BOOTSTRAP_BUILD_TIMEOUT_MS = 480_000;
const FULL_CHECK_SETTLEMENT_MS = 60_000;
const LANDING_PROOF_TIMEOUT_MS = 25 * 60_000;

export function renderRepositoryRepairPullRequest(issue: number): string {
  return `Fix the reproduced repository verification failure with a meaningful synthetic regression.\n\nCloses #${issue}\n\nValidation: sandboxed exact-head local checks and two independent read-only reviews. Repository landing proof, applicable protected checks, postmerge verification and rollout remain separate gates.\n\n**#${issue} — Scheduled repository verification repair: 2 of 2 criteria delivered, nothing beyond the brief.**\n\nAssisted-by: GPT-6.1 Sol (medium)\nCo-authored-by: OpenAI Codex <noreply@openai.com>\n`;
}

export function createRepositoryRepairPorts(input: {
  repositoryRoot: string;
  privateStateRoot: string;
  codexPath: string;
  ghPath: string;
}): RepositoryRepairPorts {
  const ownedCandidates = new Map<
    string,
    {
      candidate: RepositoryCandidate;
      dev: number;
      ino: number;
    }
  >();
  const git = async (args: string[], cwd = input.repositoryRoot) => {
    const r = await runRepositoryProcess({
      executable: "/usr/bin/git",
      args,
      cwd,
    });
    if (r.code !== 0) throw new Error("Repository git operation failed.");
    return r.output.trim();
  };
  const gh = async (args: string[], timeoutMs?: number) => {
    const r = await runRepositoryProcess({
      executable: input.ghPath,
      args,
      cwd: input.repositoryRoot,
      cleanEnvironment: false,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    });
    if (r.code !== 0 || r.outputTruncated)
      throw new Error("Repository GitHub operation failed.");
    return r.output;
  };
  async function checked(
    candidate: RepositoryCandidate,
    evidence: string,
  ): Promise<RepositoryCheckEvidence> {
    const temporaryRoot = await repositoryFixtureRoot(
      candidate.root,
      candidate.fixtureRoot,
    );
    await mkdir(evidence, { mode: 0o700 });
    const run = (command: string[], log: string, timeoutMs?: number) =>
      runRepositoryProcess({
        executable: input.codexPath,
        args: repositorySandboxArguments(
          candidate.root,
          command,
          temporaryRoot,
        ),
        cwd: candidate.root,
        temporaryRoot,
        fixtureUnixTransport: true,
        log: join(evidence, log),
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      });
    const bootstrap = await run(
      ["npm", "run", "build"],
      "bootstrap.log",
      BOOTSTRAP_BUILD_TIMEOUT_MS,
    );
    const actions: RepositoryCheckEvidence["actions"] = [
      {
        action: "bootstrap build",
        exitCode: bootstrap.code,
        outputSha256: bootstrap.digest,
        outputTruncated: bootstrap.outputTruncated,
        failureSignature: repositoryDiagnosticSignature(
          bootstrap.code === 0 ? "" : bootstrap.output,
          candidate.root,
          temporaryRoot,
        ),
      },
    ];
    if (bootstrap.code === 0) {
      const privateLog = join(temporaryRoot, `full-check-${randomUUID()}.json`);
      const r = await run(
        [
          "node",
          "dist/src/cli.js",
          "capabilities",
          "check",
          "--profile",
          "full",
          "--log",
          privateLog,
          "--json",
        ],
        "check.log",
        FULL_CHECK_PROFILE_TIMEOUT_MS + FULL_CHECK_SETTLEMENT_MS,
      );
      const diagnostics =
        r.code === 0
          ? { complete: true, interrupted: false, summary: "" }
          : await retainFullCheckDiagnostics(
              privateLog,
              join(evidence, "full-check-diagnostics.json"),
              r.output,
            );
      actions.push({
        action: "check",
        exitCode: r.code,
        ...(diagnostics.interrupted ? { childInterrupted: true as const } : {}),
        outputSha256: r.digest,
        outputTruncated: r.outputTruncated || !diagnostics.complete,
        failureSignature: repositoryDiagnosticSignature(
          diagnostics.summary,
          candidate.root,
          temporaryRoot,
        ),
      });
    }
    return {
      passed: actions.every((a) => a.exitCode === 0),
      diagnosticsComplete: actions.every((a) => !a.outputTruncated),
      digest: sha(JSON.stringify(actions)),
      actions,
    };
  }

  const session = (
    candidate: RepositoryCandidate,
    evidence: string,
    reviewHead?: string,
  ) =>
    runRepositoryRepairSession({
      codexPath: input.codexPath,
      candidate,
      evidence,
      git,
      ...(reviewHead === undefined ? {} : { reviewHead }),
    });
  const ports: RepositoryRepairPorts = {
    snapshot: async ({ fastForward } = {}) => {
      await git(["fetch", "origin", "main"]);
      let head = await git(["rev-parse", "HEAD"]);
      const base = await git(["rev-parse", "origin/main"]);
      const branch = await git(["branch", "--show-current"]);
      const statusArgs = ["status", "--porcelain", "--untracked-files=all"];
      const clean = (await git(statusArgs)) === "";
      let fastForwardedFrom: string | undefined;
      if (fastForward && clean && branch === "main" && head !== base) {
        const ancestry = await runRepositoryProcess({
          executable: "/usr/bin/git",
          args: ["merge-base", "--is-ancestor", head, base],
          cwd: input.repositoryRoot,
        });
        if (ancestry.code !== 0 && ancestry.code !== 1)
          throw new Error("Dedicated checkout ancestry is unavailable.");
        if (ancestry.code === 0) {
          await git([
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "submodule.recurse=false",
            "-c",
            "branch.main.mergeOptions=",
            "merge",
            "--ff-only",
            "--no-autostash",
            "--no-overwrite-ignore",
            base,
          ]);
          if (
            (await git(["rev-parse", "HEAD"])) !== base ||
            (await git(["branch", "--show-current"])) !== branch ||
            (await git(statusArgs)) !== ""
          )
            throw new Error("Dedicated checkout changed during fast-forward.");
          fastForwardedFrom = head;
          head = base;
        }
      }
      return {
        base,
        clean: clean && head === base && (branch === "main" || branch === ""),
        baselineOnly: branch === "",
        ...(fastForwardedFrom === undefined ? {} : { fastForwardedFrom }),
        toolsDigest: sha(
          Buffer.concat([
            await readFile(input.codexPath),
            await readFile(input.ghPath),
            Buffer.from(process.version),
          ]),
        ),
      };
    },
    createCandidate: async ({ base, directory, branch }) => {
      await git(["worktree", "add", "--detach", directory, base]);
      await git(["checkout", "-b", branch], directory);
      const root = await realpath(directory);
      const fixtureRoot = await realpath(
        await mkdtemp(join(dirname(root), "fixture-temp-")),
      );
      const candidate = { root, fixtureRoot, branch, base };
      // Install only the captured lockfile; lifecycle scripts cannot execute outside the sandbox.
      const install = await runRepositoryProcess({
        executable: "npm",
        args: ["ci", "--ignore-scripts", "--no-audit", "--no-fund"],
        cwd: candidate.root,
        temporaryRoot: candidate.fixtureRoot,
      });
      if (install.code !== 0)
        throw new Error("Candidate dependencies unavailable.");
      const metadata = await lstat(candidate.root);
      ownedCandidates.set(candidate.root, {
        candidate: { ...candidate },
        dev: metadata.dev,
        ino: metadata.ino,
      });
      return candidate;
    },
    releaseCandidate: async (candidate) => {
      const owned = ownedCandidates.get(candidate.root);
      if (
        !owned ||
        owned.candidate.base !== candidate.base ||
        owned.candidate.branch !== candidate.branch
      )
        return false;
      const metadata = await lstat(candidate.root);
      if (
        !metadata.isDirectory() ||
        metadata.isSymbolicLink() ||
        metadata.dev !== owned.dev ||
        metadata.ino !== owned.ino ||
        (await realpath(candidate.root)) !== candidate.root ||
        (await git(["rev-parse", "HEAD"], candidate.root)) !== candidate.base ||
        (await git(["branch", "--show-current"], candidate.root)) !==
          candidate.branch ||
        (await git(["status", "--porcelain"], candidate.root)) !== ""
      )
        return false;
      // Only dependency/build output belongs to a never-model-used diagnostic checkout.
      const ignored = await git(
        ["status", "--porcelain", "--ignored"],
        candidate.root,
      );
      if (
        ignored
          .split("\n")
          .filter(Boolean)
          .some((line) => !["!! node_modules/", "!! dist/"].includes(line))
      )
        return false;
      for (const name of ["node_modules", "dist"]) {
        const entry = await lstat(join(candidate.root, name)).catch(
          (error: NodeJS.ErrnoException) => {
            if (error.code === "ENOENT") return undefined;
            throw error;
          },
        );
        if (entry && (!entry.isDirectory() || entry.isSymbolicLink()))
          return false;
      }
      const removal = await runRepositoryProcess({
        executable: "/usr/bin/git",
        args: ["worktree", "remove", candidate.root],
        cwd: input.repositoryRoot,
      });
      if (removal.code !== 0) return false;
      ownedCandidates.delete(candidate.root);
      return true;
    },
    checks: checked,
    issue: async (fingerprint) => {
      const marker = `<!-- academic-os-repository-repair:v1 fingerprint=${fingerprint} -->`;
      const matches = JSON.parse(
        await gh([
          "issue",
          "list",
          "--state",
          "all",
          "--search",
          marker,
          "--json",
          "number,body",
          "--limit",
          "100",
        ]),
      ) as { number: number; body: string }[];
      const existing = matches.find((x) => x.body.startsWith(marker));
      if (existing) return existing.number;
      const file = join(
        input.privateStateRoot,
        "repository-repair",
        `${randomUUID()}-issue.md`,
      );
      await writeFile(file, renderRepositoryRepairIssue(fingerprint), {
        flag: "wx",
        mode: 0o600,
      });
      const out = await gh([
        "issue",
        "create",
        "--title",
        "Scheduled repository verification repair",
        "--body-file",
        file,
        "--label",
        "ready-for-agent",
        "--label",
        "bug",
      ]);
      const number = Number(/\/(\d+)\s*$/u.exec(out)?.[1]);
      if (!Number.isSafeInteger(number))
        throw new Error("Issue outcome unknown.");
      return number;
    },
    implement: async (candidate, evidence) => {
      await session(candidate, join(evidence, "implementer"));
    },
    changes: async (candidate) => {
      const paths = (await git(["diff", "--name-only", "HEAD"], candidate.root))
        .split("\n")
        .filter(Boolean);
      const untracked = (
        await git(
          ["ls-files", "--others", "--exclude-standard"],
          candidate.root,
        )
      )
        .split("\n")
        .filter(Boolean);
      paths.push(...untracked);
      let unsafeEntries = false;
      for (const path of paths) {
        try {
          const entry = await lstat(join(candidate.root, path));
          if (!entry.isFile() || entry.isSymbolicLink()) unsafeEntries = true;
        } catch {
          unsafeEntries = true;
        }
      }
      return {
        paths: [...new Set(paths)],
        unsafeEntries,
        regression: paths.some((p) => /^test\/.*\.test\.ts$/u.test(p)),
      };
    },
    commit: async (candidate) => {
      await git(["add", "--all"], candidate.root);
      await git(
        [
          "commit",
          "-m",
          "Fix scheduled repository verification\n\nAssisted-by: GPT-6.1 Sol (medium)\nCo-authored-by: OpenAI Codex <noreply@openai.com>",
        ],
        candidate.root,
      );
      return await git(["rev-parse", "HEAD"], candidate.root);
    },
    review: async (candidate, head, evidence) => {
      const r = await session(candidate, evidence, head);
      if (!r) throw new Error("Review missing.");
      return r;
    },
    publish: async ({ candidate, issue, fingerprint, head }) => {
      if ((await git(["rev-parse", "HEAD"], candidate.root)) !== head)
        throw new Error("Publish head changed.");
      await deliverRepositoryRepairAcceptance({
        issue,
        fingerprint,
        gh,
        privateStateRoot: input.privateStateRoot,
      });
      await git(["push", "origin", candidate.branch], candidate.root);
      const file = join(
        input.privateStateRoot,
        "repository-repair",
        `${randomUUID()}-pr.md`,
      );
      await writeFile(file, renderRepositoryRepairPullRequest(issue), {
        flag: "wx",
        mode: 0o600,
      });
      const out = await gh([
        "pr",
        "create",
        "--head",
        candidate.branch,
        "--base",
        "main",
        "--title",
        "Fix scheduled repository verification",
        "--body-file",
        file,
      ]);
      const number = Number(/\/(\d+)\s*$/u.exec(out)?.[1]);
      if (!Number.isSafeInteger(number)) throw new Error("PR outcome unknown.");
      return number;
    },
    pullRequest: async (number) => {
      for (let n = 0; n < 16; n++) {
        const state = await observeProtectedRepairPullRequest(
          (args) => gh(args, 30_000),
          number,
        ).catch(() => undefined);
        if (
          !state ||
          state.ready ||
          !state.open ||
          !state.owned ||
          state.unresolvedThreads > 0 ||
          n === 15
        )
          return state;
        await sleep(30_000);
      }
      return undefined;
    },
    landingProof: async (candidate, head, evidence) => {
      try {
        const temporaryRoot = await repositoryFixtureRoot(
          candidate.root,
          candidate.fixtureRoot,
        );
        const output = join(temporaryRoot, `landing-${randomUUID()}`);
        if ((await git(["rev-parse", "HEAD"], candidate.root)) !== head)
          return "failed";
        const tree = await git(["rev-parse", "HEAD^{tree}"], candidate.root);
        const result = await runRepositoryProcess({
          executable: input.codexPath,
          args: repositorySandboxArguments(
            candidate.root,
            [
              "bin/academic-os",
              "repo-verify",
              "--base",
              candidate.base,
              "--output",
              output,
            ],
            temporaryRoot,
          ),
          cwd: candidate.root,
          temporaryRoot,
          fixtureUnixTransport: true,
          log: join(evidence, "landing-proof.log"),
          timeoutMs: LANDING_PROOF_TIMEOUT_MS,
        });
        const reportPath = join(output, "report.json");
        if (result.code !== 0 || result.outputTruncated) return "failed";
        const reportFile = await lstat(reportPath);
        if (!reportFile.isFile() || reportFile.size > 1024 * 1024)
          return "failed";
        const bytes = await readFile(reportPath);
        const report: unknown = JSON.parse(bytes.toString("utf8"));
        if (
          !isRecord(report) ||
          report.mode !== "protected" ||
          report.passed !== true ||
          report.head !== head ||
          report.base !== candidate.base ||
          report.tree !== tree ||
          !isRecord(report.host_runtime_required)
        )
          return "failed";
        await writeFile(
          join(evidence, "landing-proof.json"),
          JSON.stringify({
            head,
            base: candidate.base,
            tree,
            output,
            sha256: sha(bytes),
          }),
          { flag: "wx", mode: 0o600 },
        );
        return Object.keys(report.host_runtime_required).length > 0
          ? "native-review-required"
          : "passed";
      } catch {
        return "failed";
      }
    },
    merge: async (number, head) => {
      await gh([
        "pr",
        "merge",
        String(number),
        "--repo",
        repairRepository,
        "--squash",
        "--match-head-commit",
        head,
      ]);
      const p = JSON.parse(
        await gh([
          "pr",
          "view",
          String(number),
          "--repo",
          repairRepository,
          "--json",
          "mergeCommit",
        ]),
      );
      if (typeof p.mergeCommit?.oid !== "string")
        throw new Error("Merge outcome unknown.");
      return p.mergeCommit.oid;
    },
    merged: async (number, head, merge) => {
      const p = JSON.parse(
        await gh([
          "pr",
          "view",
          String(number),
          "--json",
          "state,headRefOid,mergeCommit",
          "--repo",
          repairRepository,
        ]),
      );
      return (
        p.state === "MERGED" &&
        p.headRefOid === head &&
        p.mergeCommit?.oid === merge
      );
    },
    conclude: (conclusion) =>
      concludeRepositoryRepairIssue({
        ...conclusion,
        gh,
        privateStateRoot: input.privateStateRoot,
      }),
    rollout: async (candidate, originalBase, merge, evidence) => {
      const temporaryRoot = await repositoryFixtureRoot(
        candidate.root,
        candidate.fixtureRoot,
      );
      await git(["fetch", "origin", "main"]);
      if (
        (await git(["rev-parse", "origin/main"])) !== merge ||
        (await git(["rev-list", "--parents", "-n", "1", merge])) !==
          `${merge} ${originalBase}` ||
        (await git(["rev-parse", `${merge}^{tree}`])) !==
          (await git(["rev-parse", "HEAD^{tree}"], candidate.root))
      )
        return { postmergeVerified: false, rolledOut: false };
      const root = join(evidence, "merged-checkout");
      await git(["worktree", "add", "--detach", root, merge]);
      const install = await runRepositoryProcess({
        executable: "npm",
        args: ["ci", "--ignore-scripts", "--no-audit", "--no-fund"],
        cwd: root,
        temporaryRoot,
      });
      if (install.code !== 0)
        return { postmergeVerified: false, rolledOut: false };
      if (
        !(
          await checked(
            { ...candidate, root, base: merge },
            join(evidence, "postmerge"),
          )
        ).passed
      )
        return { postmergeVerified: false, rolledOut: false };
      await git(["fetch", "origin", "main"]);
      if ((await git(["rev-parse", "origin/main"])) !== merge)
        return { postmergeVerified: true, rolledOut: false };
      if (
        (await git(["status", "--porcelain"])) !== "" ||
        (await git(["rev-parse", "HEAD"])) !== originalBase ||
        (await git(["branch", "--show-current"])) !== "main"
      )
        return { postmergeVerified: true, rolledOut: false };
      await git(["merge", "--ff-only", merge]);
      const build = await runRepositoryProcess({
        executable: input.codexPath,
        args: repositorySandboxArguments(
          input.repositoryRoot,
          ["npm", "run", "build"],
          temporaryRoot,
        ),
        cwd: input.repositoryRoot,
        temporaryRoot,
        log: join(evidence, "rollout.log"),
      });
      return { postmergeVerified: true, rolledOut: build.code === 0 };
    },
  };
  return ports;
}
