#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { availableParallelism } from "node:os";
import {
  basename,
  delimiter,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";

const usage = [
  "verify-artifacts.mjs check <absolute workspace> <absolute scratch> <absolute file.tex> [...]",
  "verify-artifacts.mjs publish --reviewed <absolute inspection.json>",
].join("\n");
const workers = Math.min(3, availableParallelism());
const toolTimeoutMs = 40_000;
const toolPath =
  process.env.ACADEMIC_OS_TOOL_PATH ??
  [
    process.env.PATH,
    ...(process.platform === "darwin"
      ? ["/Library/TeX/texbin", "/opt/homebrew/bin", "/usr/local/bin"]
      : []),
  ]
    .filter(Boolean)
    .join(delimiter);

function inside(root, path) {
  const local = relative(root, path);
  return local !== ".." && !local.startsWith(`..${sep}`) && !isAbsolute(local);
}

async function ordinary(path, kind, missing = false) {
  if (typeof path !== "string" || !isAbsolute(path) || /[\r\n]/u.test(path)) {
    throw new Error(
      "Use absolute physical paths on the selected mounted volumes.",
    );
  }
  const info = await lstat(path).catch((error) => {
    if (missing && error.code === "ENOENT") return null;
    throw error;
  });
  if (info === null) return null;
  const expected =
    kind === "directory"
      ? info.isDirectory()
      : info.isFile() && info.nlink === 1;
  if (!expected || (await realpath(path)) !== path) {
    throw new Error(`Expected an ordinary ${kind} without links: ${path}`);
  }
  return info;
}

async function sha256(path, missing = false) {
  if (!(await ordinary(path, "file", missing))) return null;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

function destination(root, source) {
  if (
    typeof source !== "string" ||
    !isAbsolute(source) ||
    !source.endsWith(".tex") ||
    !inside(root, source) ||
    root === source
  ) {
    throw new Error(
      "Provide an absolute .tex source inside the selected workspace.",
    );
  }
  return `${source.slice(0, -4)}.pdf`;
}

async function runTool(job, tool, args, output = job.logPath) {
  const log = await open(job.logPath, "a", 0o600);
  try {
    await log.write(`\n$ ${tool} ${JSON.stringify(args)}\n`);
    const stdout =
      output === job.logPath ? log : await open(output, "wx", 0o600);
    try {
      await new Promise((resolveRun, reject) => {
        const child = spawn(tool, args, {
          cwd: dirname(job.source),
          env: {
            ...process.env,
            PATH: toolPath,
            LC_ALL: "C",
            TMPDIR: job.dir,
            TMP: job.dir,
            TEMP: job.dir,
            TEXMFVAR: join(job.dir, "texmf-var"),
            openout_any: "p",
          },
          detached: true,
          stdio: ["ignore", stdout.fd, log.fd],
        });
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          if (child.pid !== undefined) {
            try {
              process.kill(-child.pid, "SIGKILL");
            } catch (error) {
              if (error.code !== "ESRCH") reject(error);
            }
          }
        }, toolTimeoutMs);
        child.once("error", (error) => {
          clearTimeout(timer);
          reject(new Error(`${tool}: ${error.message}`));
        });
        child.once("close", (code, signal) => {
          clearTimeout(timer);
          if (code === 0 && !timedOut) resolveRun();
          else
            reject(
              new Error(
                tool +
                  (timedOut ? " timed out" : ` failed (${signal ?? code})`),
              ),
            );
        });
      });
    } finally {
      if (stdout !== log) await stdout.close();
    }
  } finally {
    await log.close();
  }
}

async function inspectArtifact(root, runDirectory, source, index) {
  const dir = join(runDirectory, String(index + 1));
  const job = { dir, source, logPath: join(dir, "verify.log") };
  const build = join(dir, "build");
  await mkdir(build, { recursive: true, mode: 0o700 });
  try {
    const pdf = destination(root, source);
    const sourceSha256 = await sha256(source);
    const before = await sha256(pdf, true);
    const stem = basename(source, ".tex");
    const candidate = join(build, `${stem}.pdf`);
    const texLog = join(build, `${stem}.log`);
    const compileStarted = Date.now();
    await runTool(job, "latexmk", [
      "-norc",
      "-pdf",
      "-halt-on-error",
      "-interaction=nonstopmode",
      "-file-line-error",
      "-no-shell-escape",
      "-recorder",
      `-outdir=${build}`,
      `./${basename(source)}`,
    ]);
    const infoPath = join(dir, "pdfinfo.txt");
    const text = join(dir, "text.txt");
    await ordinary(candidate, "file");
    await runTool(job, "pdfinfo", [candidate], infoPath);
    const info = await readFile(infoPath, "utf8");
    const pages = Number(/^Pages:\s+(\d+)$/mu.exec(info)?.[1]);
    if (!Number.isSafeInteger(pages) || pages < 1)
      throw new Error("PDF has no pages.");
    await runTool(job, "pdftotext", ["-layout", candidate, text]);
    await ordinary(text, "file");
    await runTool(job, "pdftoppm", [
      "-png",
      "-scale-to",
      "1600",
      candidate,
      join(dir, "page"),
    ]);
    const previews = (await readdir(dir))
      .filter((name) => /^page-\d+\.png$/u.test(name))
      .sort()
      .map((name) => join(dir, name));
    if (previews.length !== pages)
      throw new Error("Preview page count differs from PDF page count.");
    const log = await readFile(texLog, "utf8");
    const commands = await readFile(job.logPath, "utf8");
    if (/^(?:Syntax Error|Internal Error):/mu.test(commands))
      throw new Error("PDF tools reported an error. See the command log.");
    const warnings = [
      ...new Set(
        `${log}\n${commands}`
          .split("\n")
          .filter((line) =>
            /^(?:(?:LaTeX|Package \S+|Class \S+|pdfTeX|Syntax).*Warning|Overfull|Missing character:|Warning--)/iu.test(
              line,
            ),
          ),
      ),
    ];
    const recording = await readFile(join(build, `${stem}.fls`), "utf8");
    const localIncludes = new Set();
    for (const line of recording.split("\n")) {
      if (!line.startsWith("INPUT ")) continue;
      const input = line.slice(6);
      const path = resolve(dirname(source), input);
      if (path === source || inside(dir, path)) continue;
      if (inside(root, path)) localIncludes.add(path);
      else if (!isAbsolute(input))
        throw new Error(`Relative TeX input leaves the workspace: ${input}`);
    }
    const inputs = Object.fromEntries(
      await Promise.all(
        [...localIncludes].sort().map(async (path) => {
          const digest = await sha256(path);
          if ((await lstat(path)).ctimeMs > compileStarted)
            throw new Error(`TeX input changed during verification: ${path}`);
          return [path, digest];
        }),
      ),
    );
    if ((await sha256(source)) !== sourceSha256)
      throw new Error("TeX source changed during verification.");
    return {
      source,
      logPath: job.logPath,
      outcome: "prepared",
      pdf,
      candidate,
      before,
      sourceSha256,
      pdfSha256: await sha256(candidate),
      inputs,
      pages,
      previews,
      text,
      texLog,
      warnings: warnings.slice(0, 8),
      warningCount: warnings.length,
    };
  } catch (error) {
    return {
      source,
      logPath: job.logPath,
      outcome: "failed",
      error: error.message,
    };
  }
}

async function check(root, scratch, sources) {
  await ordinary(root, "directory");
  await ordinary(scratch, "directory");
  if (inside(root, scratch) || inside(scratch, root)) {
    throw new Error(
      "Use a separate verified scratch directory outside the academic workspace.",
    );
  }
  if (sources.length === 0 || new Set(sources).size !== sources.length)
    throw new Error(usage);
  const runDirectory = await mkdtemp(join(scratch, "teaching-"));
  const artifacts = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, sources.length) }, async () => {
      while (next < sources.length) {
        const index = next++;
        artifacts[index] = await inspectArtifact(
          root,
          runDirectory,
          sources[index],
          index,
        );
      }
    }),
  );
  const receipt = join(runDirectory, "inspection.json");
  await writeFile(
    receipt,
    `${JSON.stringify({ version: 1, root, artifacts }, null, 2)}\n`,
    {
      flag: "wx",
      mode: 0o600,
    },
  );
  console.log(
    JSON.stringify({
      receipt,
      artifacts: artifacts.map(({ before, inputs, ...artifact }) => artifact),
    }),
  );
  if (artifacts.some(({ outcome }) => outcome !== "prepared"))
    process.exitCode = 1;
}

async function checkForPublication(root, runDirectory, artifact, index) {
  const { source, sourceSha256, pdf, before, candidate, pdfSha256, inputs } =
    artifact;
  const stem = basename(source, ".tex");
  if (
    artifact.outcome !== "prepared" ||
    pdf !== destination(root, source) ||
    candidate !== join(runDirectory, String(index + 1), "build", `${stem}.pdf`)
  ) {
    throw new Error(
      "Every artifact must have a prepared result from this run.",
    );
  }
  const actual = await sha256(pdf, true);
  if (actual !== before && actual !== pdfSha256)
    throw new Error(`Destination PDF changed: ${pdf}`);
  if ((await sha256(source)) !== sourceSha256)
    throw new Error(`TeX source changed: ${source}`);
  for (const [path, digest] of Object.entries(inputs)) {
    if (!inside(root, path) || (await sha256(path)) !== digest) {
      throw new Error(`TeX input changed: ${path}`);
    }
  }
  if ((await sha256(candidate)) !== pdfSha256)
    throw new Error(`Reviewed PDF changed: ${candidate}`);
  return actual;
}

async function publish(receipt) {
  await ordinary(receipt, "file");
  if (basename(receipt) !== "inspection.json") throw new Error(usage);
  const { version, root, artifacts } = JSON.parse(
    await readFile(receipt, "utf8"),
  );
  const runDirectory = dirname(receipt);
  await ordinary(root, "directory");
  if (
    version !== 1 ||
    inside(root, runDirectory) ||
    !Array.isArray(artifacts) ||
    artifacts.length === 0 ||
    new Set(artifacts.map(({ pdf }) => pdf)).size !== artifacts.length
  ) {
    throw new Error(
      "Expected an inspection receipt from a separate workspace.",
    );
  }
  const existingDigests = [];
  for (const [index, artifact] of artifacts.entries()) {
    existingDigests[index] = await checkForPublication(
      root,
      runDirectory,
      artifact,
      index,
    );
  }

  for (const [index, artifact] of artifacts.entries()) {
    const { pdf, pdfSha256, candidate } = artifact;
    if (existingDigests[index] !== pdfSha256) {
      const stage = await mkdtemp(join(dirname(pdf), ".teaching-"));
      try {
        const stagedPdf = join(stage, "reviewed.pdf");
        await copyFile(candidate, stagedPdf);
        if ((await sha256(stagedPdf)) !== pdfSha256)
          throw new Error(`Staged PDF differs: ${pdf}`);
        await checkForPublication(root, runDirectory, artifact, index);
        await rename(stagedPdf, pdf);
      } finally {
        await rm(join(stage, "reviewed.pdf"), { force: true });
        await rmdir(stage);
      }
    }
    if ((await sha256(pdf)) !== pdfSha256)
      throw new Error(`Published PDF readback differs: ${pdf}`);
    console.log(JSON.stringify({ pdf, pdfSha256, outcome: "published" }));
  }
}

const [action, first, second, ...sources] = process.argv.slice(2);
process.umask(0o077);
try {
  if (action === "--help") console.log(usage);
  else if (action === "check") await check(first, second, sources);
  else if (
    action === "publish" &&
    first === "--reviewed" &&
    sources.length === 0
  )
    await publish(second);
  else throw new Error(usage);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
