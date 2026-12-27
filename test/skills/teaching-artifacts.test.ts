import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cheatsheetExecutablePath } from "../../src/cheatsheet/toolchain.js";

const effectivePath = cheatsheetExecutablePath();
const tools = ["latexmk", "pdfinfo", "pdftotext", "pdftoppm"];
const missing = tools.filter(
  (tool) =>
    spawnSync("which", [tool], { env: { ...process.env, PATH: effectivePath } })
      .status !== 0,
);

test("copied teaching verifier publishes only the freshly reviewed candidates", {
  skip: missing.length ? `Missing ${missing.join(", ")}` : false,
}, async (t) => {
  const fixture = await mkdtemp(
    join(await realpath(tmpdir()), "teaching-artifacts-"),
  );
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const workspace = join(fixture, "Mini Module");
  const activity = join(workspace, "Practice A");
  const scratch = join(fixture, "scratch");
  const installed = join(fixture, "verify-artifacts.mjs");
  await mkdir(activity, { recursive: true });
  await mkdir(scratch);
  await writeFile(
    join(activity, ".latexmkrc"),
    'die "Project rc must be ignored";',
  );
  await copyFile("skills/learn/scripts/verify-artifacts.mjs", installed);
  const support = join(workspace, "support.tex");
  const one = join(activity, "Q1 Worked solution.tex");
  const two = join(activity, "verify.tex");
  const issuedMath = String.raw`\documentclass{article}
\input{../support.tex}
\begin{document}
Practice \answer
\end{document}
`;
  await writeFile(support, String.raw`\newcommand{\answer}{$2+3=5$}`);
  await writeFile(one, issuedMath);
  await writeFile(
    two,
    issuedMath.replace(
      "Practice",
      String.raw`Feedback \par\noindent\hbox to 1pt{A wide box}\par`,
    ),
  );
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [installed, ...args], {
      env: { ...process.env, ACADEMIC_OS_TOOL_PATH: effectivePath },
      encoding: "utf8",
      timeout: 20_000,
    });
  const check = (...files: string[]) =>
    run("check", workspace, scratch, ...files);
  const publish = (receipt: string) => run("publish", "--reviewed", receipt);
  const digest = async (path: string) =>
    createHash("sha256")
      .update(await readFile(path))
      .digest("hex");

  const draft = check(one, two);
  assert.equal(draft.status, 0, draft.stderr || draft.stdout);
  const { receipt, artifacts } = JSON.parse(draft.stdout);
  assert.deepEqual(
    artifacts.map((artifact: { source: string }) => artifact.source),
    [one, two],
  );
  for (const artifact of artifacts) {
    assert.equal(artifact.outcome, "prepared");
    assert.equal(artifact.pdfSha256, await digest(artifact.candidate));
    assert.equal(artifact.pages, 1);
    assert.equal(artifact.previews.length, 1);
    assert.equal(
      (await readFile(artifact.previews[0])).subarray(1, 4).toString(),
      "PNG",
    );
    assert.match(await readFile(artifact.text, "utf8"), /2\s*\+\s*3\s*=\s*5/u);
    assert.match(await readFile(artifact.logPath, "utf8"), /latexmk/u);
    await assert.rejects(lstat(artifact.pdf), { code: "ENOENT" });
  }

  await writeFile(support, String.raw`\newcommand{\answer}{$2+3=6$}`);
  assert.ok(
    artifacts[1].warnings.some((warning: string) =>
      warning.startsWith("Overfull"),
    ),
  );
  const changedSupport = publish(receipt);
  assert.equal(changedSupport.status, 1);
  assert.match(changedSupport.stderr, /TeX input changed/u);
  await assert.rejects(lstat(artifacts[0].pdf), { code: "ENOENT" });
  await writeFile(support, String.raw`\newcommand{\answer}{$2+3=5$}`);

  const candidateBytes = await readFile(artifacts[0].candidate);
  await writeFile(artifacts[0].candidate, "Changed after review");
  const changedCandidate = publish(receipt);
  assert.equal(changedCandidate.status, 1);
  assert.match(changedCandidate.stderr, /Reviewed PDF changed/u);
  await assert.rejects(lstat(artifacts[0].pdf), { code: "ENOENT" });
  await writeFile(artifacts[0].candidate, candidateBytes);

  const completed = publish(receipt);
  assert.equal(completed.status, 0, completed.stderr);
  for (const artifact of artifacts)
    assert.equal(await digest(artifact.pdf), artifact.pdfSha256);
  assert.equal(publish(receipt).status, 0);

  await writeFile(
    one,
    issuedMath.replace("Practice", String.raw`\UndefinedControl`),
  );
  const broken = check(one, two);
  assert.equal(broken.status, 1);
  const failed = JSON.parse(broken.stdout);
  assert.equal(failed.artifacts[0].outcome, "failed");
  assert.match(
    await readFile(failed.artifacts[0].logPath, "utf8"),
    /Undefined control sequence/u,
  );
  assert.equal(failed.artifacts[1].outcome, "prepared");
  assert.equal(publish(failed.receipt).status, 1);
  assert.equal(await digest(artifacts[0].pdf), artifacts[0].pdfSha256);

  const alias = join(activity, "Alias.tex");
  await symlink(two, alias);
  const linked = check(alias);
  assert.equal(linked.status, 1);
  assert.match(JSON.parse(linked.stdout).artifacts[0].error, /without links/u);

  await writeFile(one, issuedMath.replace("Practice", "Revised"));
  const recovery = check(one);
  assert.equal(recovery.status, 0, recovery.stderr || recovery.stdout);
  const recovered = JSON.parse(recovery.stdout);
  const output = artifacts[0].pdf;
  await writeFile(output, "Intervening PDF edit");
  const changedPdf = publish(recovered.receipt);
  assert.equal(changedPdf.status, 1);
  assert.match(changedPdf.stderr, /Destination PDF changed/u);
  assert.equal(await readFile(output, "utf8"), "Intervening PDF edit");
  await copyFile(artifacts[0].candidate, output);
  assert.equal(publish(recovered.receipt).status, 0);
  assert.equal(await digest(output), recovered.artifacts[0].pdfSha256);
});
