#!/usr/bin/env node
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises";
import { availableParallelism, homedir } from "node:os";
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
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const usage = [
  "verify-artifacts.mjs check <absolute workspace> <absolute scratch> <absolute file.tex> [...]",
  "verify-artifacts.mjs publish --reviewed <absolute inspection.json> [<absolute file.tex> ...]",
  "verify-artifacts.mjs readback --reviewed <absolute inspection.json> [<absolute file.tex> ...]",
].join("\n");
const execute = promisify(execFile);
const publisher = fileURLToPath(
  new URL("./publish-artifact.py", import.meta.url),
);
const receiptVersion = 3;
const workers = Math.min(3, availableParallelism());
const toolTimeoutMs = 40_000;
const dependencies = join(
  homedir(),
  ".cache/codex-runtimes/codex-primary-runtime/dependencies",
);
const toolPath =
  process.env.ACADEMIC_OS_TOOL_PATH ??
  [
    process.env.PATH,
    ...(process.platform === "darwin"
      ? ["/Library/TeX/texbin", "/opt/homebrew/bin", "/usr/local/bin"]
      : []),
    join(dependencies, "bin/override"),
    join(dependencies, "bin/fallback"),
    join(dependencies, "native/poppler/poppler/bin"),
    join(homedir(), "Library/TinyTeX/bin/universal-darwin"),
    join(homedir(), ".TinyTeX/bin/universal-darwin"),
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
  const info = await lstat(path, { bigint: true }).catch((error) => {
    if (missing && error.code === "ENOENT") return null;
    throw error;
  });
  if (info === null) return null;
  const expected =
    kind === "directory"
      ? info.isDirectory()
      : info.isFile() && info.nlink === 1n;
  if (!expected || (await realpath(path)) !== path) {
    throw new Error(`Expected an ordinary ${kind} without links: ${path}`);
  }
  return info;
}

function identity(stat) {
  return `${stat.dev}:${stat.ino}`;
}

function unchanged(before, after) {
  return (
    identity(before) === identity(after) &&
    before.size === after.size &&
    before.mtimeNs === after.mtimeNs &&
    before.ctimeNs === after.ctimeNs &&
    before.nlink === after.nlink
  );
}

async function readOrdinary(path, read, missing = false) {
  const before = await ordinary(path, "file", missing);
  if (before === null) return null;
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    if (!unchanged(before, await file.stat({ bigint: true })))
      throw new Error(`File changed before read: ${path}`);
    const value = await read(file);
    if (!unchanged(before, await ordinary(path, "file")))
      throw new Error(`File changed during read: ${path}`);
    return { value, stat: before };
  } finally {
    await file.close();
  }
}

async function digestFile(path, missing = false) {
  return readOrdinary(
    path,
    async (file) => {
      const hash = createHash("sha256");
      for await (const chunk of file.createReadStream({ autoClose: false }))
        hash.update(chunk);
      return hash.digest("hex");
    },
    missing,
  );
}

async function sha256(path, missing = false) {
  return (await digestFile(path, missing))?.value ?? null;
}

async function stockLocations() {
  try {
    const { stdout } = await execute(
      "kpsewhich",
      ["-expand-var=$TEXMFDIST|$TEXMFSYSVAR|$TEXMFSYSCONFIG|$SELFAUTOPARENT"],
      { env: { PATH: toolPath, LC_ALL: "C" }, timeout: 5_000 },
    );
    const paths = stdout.trim().split("|");
    if (paths.length !== 4 || !paths.every(isAbsolute)) return [];
    const home = paths.pop();
    return await Promise.all(
      [...paths, join(home, "texmf.cnf")].map(async (path) => {
        const physical = await realpath(path).catch(() => null);
        if (physical === null || dirname(physical) === physical) return null;
        const stat = await lstat(physical);
        return { path: physical, directory: stat.isDirectory() };
      }),
    ).then((locations) => locations.filter(Boolean));
  } catch {
    return [];
  }
}

async function inspectDependencies(root, job, build, stem, loadStock, started) {
  const [recorder, database, locations] = await Promise.all([
    readFile(join(build, `${stem}.fls`), "utf8"),
    readFile(join(build, `${stem}.fdb_latexmk`), "utf8"),
    loadStock(),
  ]);
  const rules = database.split("\n").filter((line) => line.startsWith("["));
  const problems = [];
  if (rules.length !== 1 || !rules[0].startsWith('["pdflatex"] '))
    problems.push(
      "An auxiliary tool such as BibTeX ran outside the TeX recorder.",
    );
  if (!recorder.startsWith(`PWD ${dirname(job.source)}\n`))
    throw new Error(
      "TeX recorder working directory differs from the source directory.",
    );
  const references = new Set();
  for (const line of recorder.split("\n")) {
    if (!line.startsWith("INPUT ")) continue;
    const path = resolve(dirname(job.source), line.slice(6));
    if (path !== job.source && !inside(job.dir, path)) references.add(path);
  }
  const entries = await Promise.all(
    [...references].sort().map(async (reference) => {
      const path = await realpath(reference);
      if (inside(root, reference)) {
        if (path !== reference)
          throw new Error(`Linked TeX input: ${reference}`);
      } else if (
        !locations.some((entry) =>
          entry.directory ? inside(entry.path, path) : entry.path === path,
        )
      ) {
        return { unsupported: reference };
      }
      const digest = await digestFile(path);
      if (digest.stat.ctimeNs > started)
        throw new Error(`TeX input changed during verification: ${reference}`);
      return { reference, path, sha256: digest.value };
    }),
  );
  const unsupported = entries.filter((entry) => entry.unsupported);
  if (unsupported.length)
    problems.push(
      `Untracked external TeX input: ${unsupported[0].unsupported}`,
    );
  return { inputs: entries.filter((entry) => !entry.unsupported), problems };
}

// The recorder lists successful opens. A local class or an optional preamble
// can become selectable even while all those files still match.
async function lookupState(root, source, inputs, started) {
  const directory = dirname(source);
  const local = new Set([source]);
  const installed = new Set();
  for (const { path } of inputs) {
    if (!inside(root, path)) installed.add(basename(path).toLowerCase());
    else if (/\.(?:tex|sty|cls)$/iu.test(path)) local.add(path);
  }
  const present = (await readdir(directory)).filter((name) =>
    installed.has(name.toLowerCase()),
  );
  for (const file of local) {
    const body = (await readOrdinary(file, (handle) => handle.readFile("utf8")))
      .value;
    for (const match of body.matchAll(
      /\\(?:Input)?IfFileExists\s*\{([^{}\\%#\r\n]+)\}/gu,
    )) {
      const path = resolve(directory, match[1]);
      if (!inside(root, path)) continue;
      if (await ordinary(path, "file", true)) present.push(path);
      else if (
        !basename(path).includes(".") &&
        (await ordinary(`${path}.tex`, "file", true))
      )
        present.push(`${path}.tex`);
    }
  }
  if (started !== undefined) {
    for (const name of present) {
      const path = resolve(directory, name);
      if ((await ordinary(path, "file")).ctimeNs > started)
        throw new Error(`TeX lookup changed during verification: ${path}`);
    }
  }
  return createHash("sha256")
    .update(JSON.stringify(present.sort()))
    .digest("hex");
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

async function inspectArtifact(root, runDirectory, source, index, loadStock) {
  const dir = join(runDirectory, String(index + 1));
  const job = { dir, source, logPath: join(dir, "verify.log") };
  const build = join(dir, "build");
  await mkdir(build, { recursive: true, mode: 0o700 });
  try {
    const pdf = destination(root, source);
    const sourceSha256 = await sha256(source);
    const stem = basename(source, ".tex");
    const candidate = join(build, `${stem}.pdf`);
    const texLog = join(build, `${stem}.log`);
    const compileStarted = BigInt(Date.now()) * 1_000_000n;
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
    const pdfSha256 = await sha256(candidate);
    const results = await Promise.allSettled([
      runTool(job, "pdfinfo", [candidate], infoPath),
      runTool(job, "pdftotext", ["-layout", candidate, text]),
      runTool(job, "pdftoppm", [
        "-png",
        "-scale-to",
        "1600",
        candidate,
        join(dir, "page"),
      ]),
      inspectDependencies(root, job, build, stem, loadStock, compileStarted),
    ]);
    for (const result of results)
      if (result.status === "rejected") throw result.reason;
    const { inputs, problems } = results[3].value;

    const info = await readFile(infoPath, "utf8");
    const pages = Number(/^Pages:\s+(\d+)$/mu.exec(info)?.[1]);
    if (!Number.isSafeInteger(pages) || pages < 1)
      throw new Error("PDF has no pages.");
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
    if ((await sha256(candidate)) !== pdfSha256)
      throw new Error("Candidate PDF changed while rendering.");
    if ((await sha256(source)) !== sourceSha256)
      throw new Error("TeX source changed during verification.");
    const derivatives = await Promise.all(
      [text, ...previews].map(async (path) => ({
        path,
        sha256: await sha256(path),
      })),
    );
    return {
      source,
      logPath: job.logPath,
      outcome: problems.length === 0 ? "prepared" : "review-only",
      pdf,
      candidate,
      sourceSha256,
      pdfSha256,
      inputs,
      lookupSha256: await lookupState(root, source, inputs, compileStarted),
      derivatives,
      problems,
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
  let stock;
  const loadStock = () => (stock ??= stockLocations());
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
          loadStock,
        );
      }
    }),
  );
  const receipt = join(runDirectory, "inspection.json");
  await writeFile(
    receipt,
    `${JSON.stringify({ version: receiptVersion, root, artifacts }, null, 2)}\n`,
    {
      flag: "wx",
      mode: 0o600,
    },
  );
  console.log(
    JSON.stringify({
      receipt,
      artifacts: artifacts.map(
        ({ inputs, derivatives, ...artifact }) => artifact,
      ),
    }),
  );
  if (artifacts.some(({ outcome }) => outcome !== "prepared"))
    process.exitCode = 1;
}

async function verifyReview(root, runDirectory, artifact, index) {
  const {
    source,
    sourceSha256,
    pdf,
    candidate,
    pdfSha256,
    inputs,
    derivatives,
  } = artifact;
  const stem = basename(source, ".tex");
  const dir = join(runDirectory, String(index + 1));
  if (artifact.outcome === "review-only")
    throw new Error(`Candidate is review-only: ${artifact.problems.join(" ")}`);
  if (
    artifact.outcome !== "prepared" ||
    pdf !== destination(root, source) ||
    candidate !== join(dir, "build", `${stem}.pdf`) ||
    artifact.text !== join(dir, "text.txt") ||
    !Number.isSafeInteger(artifact.pages) ||
    artifact.pages < 1 ||
    artifact.previews.length !== artifact.pages ||
    derivatives.length !== artifact.pages + 1
  ) {
    throw new Error(
      "Every selected artifact needs a prepared result from this run.",
    );
  }
  await Promise.all([
    (async () => {
      if ((await lookupState(root, source, inputs)) !== artifact.lookupSha256)
        throw new Error(
          `TeX lookup changed. Prepare a fresh inspection for ${source}`,
        );
    })(),
    (async () => {
      if ((await sha256(source)) !== sourceSha256)
        throw new Error(`TeX source changed: ${source}`);
      await Promise.all(
        inputs.map(async ({ reference, path, sha256: digest }) => {
          if (
            (await realpath(reference).catch(() => null)) !== path ||
            (await sha256(path, true)) !== digest
          )
            throw new Error(`TeX input changed: ${reference}`);
        }),
      );
    })(),
    (async () => {
      if ((await sha256(candidate, true)) !== pdfSha256)
        throw new Error(`Reviewed PDF changed: ${candidate}`);
      await Promise.all(
        derivatives.map(async ({ path, sha256: digest }, i) => {
          const expected = [artifact.text, ...artifact.previews][i];
          if (
            path !== expected ||
            dirname(path) !== dir ||
            (i !== 0 && !/^page-\d+\.png$/u.test(basename(path))) ||
            (await sha256(path, true)) !== digest
          )
            throw new Error(`Reviewed text or preview changed: ${path}`);
        }),
      );
    })(),
  ]);
}

async function readReceipt(receipt) {
  if (basename(receipt) !== "inspection.json") throw new Error(usage);
  const { version, root, artifacts } = JSON.parse(
    (await readOrdinary(receipt, (file) => file.readFile("utf8"))).value,
  );
  const runDirectory = dirname(receipt);
  await ordinary(root, "directory");
  if (
    version !== receiptVersion ||
    inside(root, runDirectory) ||
    inside(runDirectory, root) ||
    !Array.isArray(artifacts) ||
    artifacts.length === 0 ||
    new Set(artifacts.map(({ source }) => source)).size !== artifacts.length
  ) {
    throw new Error(
      "Expected a current inspection receipt from separate scratch. Run check again for earlier receipts.",
    );
  }
  return { root, artifacts, runDirectory };
}

async function finalize(receipt, readback, sources) {
  const { root, artifacts, runDirectory } = await readReceipt(receipt);
  const selected = artifacts
    .map((artifact, index) => ({ artifact, index }))
    .filter(
      ({ artifact }) =>
        sources.length === 0 || sources.includes(artifact.source),
    );
  if (sources.length !== 0 && selected.length !== sources.length)
    throw new Error("Select distinct sources covered by the review receipt.");
  const pending = [];
  for (const { artifact, index } of selected) {
    await verifyReview(root, runDirectory, artifact, index);
    const actual = await sha256(artifact.pdf, true);
    if (actual === artifact.pdfSha256) continue;
    if (actual !== null || readback)
      throw new Error(`Destination PDF differs or is missing: ${artifact.pdf}`);
    const parent = await ordinary(dirname(artifact.pdf), "directory");
    pending.push({ artifact, parent: identity(parent) });
  }

  if (pending.length) {
    try {
      const processResult = execute("python3", ["-B", publisher], {
        env: { ...process.env, PATH: toolPath },
        timeout: 20_000,
      });
      await Promise.all([
        processResult,
        pipeline([JSON.stringify(pending)], processResult.child.stdin),
      ]);
    } catch (error) {
      throw new Error(
        `PDF creation could not be confirmed. Preserve the candidates and read back the destinations: ${error.stderr?.trim() || error.message}`,
      );
    }

    for (const { artifact, index } of selected) {
      await verifyReview(root, runDirectory, artifact, index);
      if ((await sha256(artifact.pdf, true)) !== artifact.pdfSha256)
        throw new Error(`Published PDF readback differs: ${artifact.pdf}`);
    }
  }

  for (const {
    artifact: { pdf, pdfSha256 },
  } of selected) {
    console.log(
      JSON.stringify({
        pdf,
        pdfSha256,
        outcome: readback ? "confirmed" : "published",
      }),
    );
  }
}

const [action, first, second, ...sources] = process.argv.slice(2);
process.umask(0o077);
try {
  if (action === "--help") console.log(usage);
  else if (action === "check") await check(first, second, sources);
  else if (
    first === "--reviewed" &&
    (action === "readback" || action === "publish")
  )
    await finalize(second, action === "readback", sources);
  else throw new Error(usage);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
