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
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { cheatsheetExecutablePath } from "../../src/cheatsheet/toolchain.js";

const effectivePath = cheatsheetExecutablePath();
const tools = [
  "latexmk",
  "kpsewhich",
  "bibtex",
  "pdfinfo",
  "pdftotext",
  "pdftoppm",
  "python3",
];
const toolEnv = { ...process.env, PATH: effectivePath };
const missing = tools.filter(
  (tool) => spawnSync("which", [tool], { env: toolEnv }).status !== 0,
);
const required = process.env.ACADEMIC_OS_REQUIRE_TEST_TEX === "1";

test("copied teaching verifier publishes only reviewed bytes at an unused name", {
  skip: !required && missing.length ? `Missing ${missing.join(", ")}` : false,
}, async (t) => {
  assert.deepEqual(
    missing,
    [],
    "Teaching artifact verifier tool prerequisites",
  );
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
  await copyFile(
    "skills/learn/scripts/publish-artifact.py",
    join(fixture, "publish-artifact.py"),
  );
  const support = join(workspace, "support.tex");
  const one = join(activity, "Q1 Worked solution.tex");
  const two = join(activity, "verify.tex");
  const issuedMath = String.raw`\documentclass{article}
\input{../support.tex}
\IfFileExists{answers.tex}{\input{answers.tex}}{}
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
  const run = (args: string[], env = process.env) =>
    spawnSync(process.execPath, [installed, ...args], {
      env,
      encoding: "utf8",
      timeout: 20_000,
    });
  const check = (...files: string[]) =>
    run(["check", workspace, scratch, ...files]);
  const publish = (receipt: string) => run(["publish", "--reviewed", receipt]);
  const readback = (receipt: string, ...files: string[]) =>
    run(["readback", "--reviewed", receipt, ...files]);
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

  const optional = join(activity, "answers.tex");
  await writeFile(optional, String.raw`\renewcommand{\answer}{$2+3=6$}`);
  const added = publish(receipt);
  assert.equal(added.status, 1);
  assert.match(added.stderr, /TeX lookup changed/u);
  await assert.rejects(lstat(artifacts[0].pdf), { code: "ENOENT" });
  await rm(optional);
  const candidateBytes = await readFile(artifacts[0].candidate);
  await writeFile(artifacts[0].candidate, "Changed after review");
  const changedCandidate = publish(receipt);
  assert.equal(changedCandidate.status, 1);
  assert.match(changedCandidate.stderr, /Reviewed PDF changed/u);
  await assert.rejects(lstat(artifacts[0].pdf), { code: "ENOENT" });
  await writeFile(artifacts[0].candidate, candidateBytes);

  const preview = artifacts[0].previews[0];
  const reviewedPreview = await readFile(preview);
  await writeFile(preview, "Different preview");
  const changedPreview = publish(receipt);
  assert.equal(changedPreview.status, 1);
  assert.match(changedPreview.stderr, /Reviewed text or preview changed/u);
  await assert.rejects(lstat(artifacts[0].pdf), { code: "ENOENT" });
  await writeFile(preview, reviewedPreview);

  const completed = publish(receipt);
  assert.equal(completed.status, 0, completed.stderr);
  for (const artifact of artifacts)
    assert.equal(await digest(artifact.pdf), artifact.pdfSha256);
  assert.equal(publish(receipt).status, 0);
  const repeated = readback(receipt, one);
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.deepEqual(JSON.parse(repeated.stdout), {
    pdf: artifacts[0].pdf,
    pdfSha256: artifacts[0].pdfSha256,
    outcome: "confirmed",
  });
  const shadow = join(activity, "article.cls");
  await writeFile(shadow, "Local class");
  assert.match(readback(receipt, one).stderr, /TeX lookup changed/u);
  await rm(shadow);
  await writeFile(support, String.raw`\newcommand{\answer}{$2+3=7$}`);
  assert.match(readback(receipt).stderr, /TeX input changed/u);
  await writeFile(support, String.raw`\newcommand{\answer}{$2+3=5$}`);
  await rm(artifacts[1].pdf);
  assert.equal(readback(receipt).status, 1);
  assert.equal(publish(receipt).status, 0);
  assert.equal(await digest(artifacts[1].pdf), artifacts[1].pdfSha256);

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
  await rm(artifacts[1].pdf);
  assert.equal(run(["publish", "--reviewed", failed.receipt, two]).status, 0);
  assert.equal(await digest(artifacts[1].pdf), failed.artifacts[1].pdfSha256);
  assert.equal(run(["publish", "--reviewed", failed.receipt, one]).status, 1);
  assert.equal(await digest(artifacts[0].pdf), artifacts[0].pdfSha256);

  const alias = join(activity, "Alias.tex");
  await symlink(two, alias);
  const linked = check(alias);
  assert.equal(linked.status, 1);
  assert.match(JSON.parse(linked.stdout).artifacts[0].error, /without links/u);

  const output = artifacts[0].pdf;
  await writeFile(output, "Existing manual edit");
  await writeFile(one, issuedMath.replace("Practice", "Revised"));
  const sameName = check(one);
  assert.equal(sameName.status, 0, sameName.stderr);
  const competing = JSON.parse(sameName.stdout);
  const refused = publish(competing.receipt);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Destination PDF differs/u);
  assert.equal(await readFile(output, "utf8"), "Existing manual edit");
  assert.equal(
    await digest(competing.artifacts[0].candidate),
    competing.artifacts[0].pdfSha256,
  );

  const revised = join(activity, "Q1 Worked solution 02.tex");
  await copyFile(one, revised);
  const revision = check(revised);
  assert.equal(revision.status, 0, revision.stderr);
  const recovered = JSON.parse(revision.stdout);
  const revisedPdf = recovered.artifacts[0].pdf;
  const raceTools = join(fixture, "race-tools");
  await mkdir(raceTools);
  const intercept = (...commands: string[]) =>
    writeFile(
      join(raceTools, "python3"),
      ["#!/bin/sh", "set -eu", ...commands, ""].join("\n"),
      { mode: 0o700 },
    );
  const runPublisher = '"$ARTIFACT_TEST_PYTHON" "$@"';
  const raceEnv = {
    ...process.env,
    ACADEMIC_OS_TOOL_PATH: [raceTools, effectivePath].join(delimiter),
    ARTIFACT_TEST_PYTHON: spawnSync("which", ["python3"], {
      env: toolEnv,
      encoding: "utf8",
    }).stdout.trim(),
    ARTIFACT_TEST_DEST: revisedPdf,
    ARTIFACT_TEST_SOURCE: revised,
  };
  const compiler = join(raceTools, "latexmk");
  await writeFile(
    compiler,
    [
      "#!/bin/sh",
      "set -eu",
      '"$ARTIFACT_TEST_LATEXMK" "$@"',
      'printf "Late optional input" > "$ARTIFACT_TEST_OPTIONAL"',
      "",
    ].join("\n"),
    { mode: 0o700 },
  );
  const late = run(["check", workspace, scratch, one], {
    ...raceEnv,
    ARTIFACT_TEST_LATEXMK: spawnSync("which", ["latexmk"], {
      env: toolEnv,
      encoding: "utf8",
    }).stdout.trim(),
    ARTIFACT_TEST_OPTIONAL: optional,
  });
  assert.equal(late.status, 1, late.stderr || late.stdout);
  assert.match(
    JSON.parse(late.stdout).artifacts[0].error,
    /TeX lookup changed during verification/u,
  );
  await rm(compiler);
  await rm(optional);

  const submit = () =>
    run(["publish", "--reviewed", recovered.receipt], raceEnv);
  await intercept(
    'printf "%s" "Concurrent manual edit" > "$ARTIFACT_TEST_DEST"',
    runPublisher,
  );
  const race = submit();
  assert.equal(race.status, 1);
  assert.match(race.stderr, /Destination PDF appeared/u);
  assert.equal(await readFile(revisedPdf, "utf8"), "Concurrent manual edit");
  await rm(revisedPdf);

  const save = 'printf " " >> "$ARTIFACT_TEST_SOURCE"';
  await intercept(save, runPublisher);
  const beforeLink = submit();
  assert.equal(beforeLink.status, 1, beforeLink.stdout);
  assert.match(beforeLink.stderr, /changed before publication/u);
  await assert.rejects(lstat(revisedPdf), { code: "ENOENT" });
  await copyFile(one, revised);

  await intercept(runPublisher, save);
  const afterLink = submit();
  assert.equal(afterLink.status, 1);
  assert.equal(afterLink.stdout, "");
  assert.match(afterLink.stderr, /TeX source changed/u);
  assert.equal(await digest(revisedPdf), recovered.artifacts[0].pdfSha256);
  await rm(revisedPdf);
  await copyFile(one, revised);

  const moved = join(workspace, "Moved practice");
  const redirected = join(fixture, "Redirected practice");
  await mkdir(redirected);
  await intercept(
    'mv "$ARTIFACT_TEST_ACTIVITY" "$ARTIFACT_TEST_MOVED"',
    'ln -s "$ARTIFACT_TEST_REDIRECT" "$ARTIFACT_TEST_ACTIVITY"',
    runPublisher,
  );
  const parentRace = run(["publish", "--reviewed", recovered.receipt], {
    ...raceEnv,
    ARTIFACT_TEST_ACTIVITY: activity,
    ARTIFACT_TEST_MOVED: moved,
    ARTIFACT_TEST_REDIRECT: redirected,
  });
  assert.equal(parentRace.status, 1);
  assert.match(parentRace.stderr, /PDF creation could not be confirmed/u);
  await assert.rejects(lstat(join(redirected, "Q1 Worked solution 02.pdf")), {
    code: "ENOENT",
  });
  await assert.rejects(lstat(join(moved, "Q1 Worked solution 02.pdf")), {
    code: "ENOENT",
  });
  await rm(activity);
  await rename(moved, activity);
  assert.equal(publish(recovered.receipt).status, 0);
  assert.equal(await digest(revisedPdf), recovered.artifacts[0].pdfSha256);
  assert.equal(await readFile(output, "utf8"), "Existing manual edit");

  const external = join(fixture, "external.tex");
  await writeFile(external, String.raw`\newcommand{\answer}{$2+3=8$}`);
  const untracked = join(activity, "Untracked.tex");
  await writeFile(untracked, issuedMath.replace("../support.tex", external));
  const outside = check(untracked);
  assert.equal(outside.status, 1);
  const outsideResult = JSON.parse(outside.stdout);
  assert.equal(outsideResult.artifacts[0].outcome, "review-only");
  assert.match(
    outsideResult.artifacts[0].problems[0],
    /Untracked external TeX input/u,
  );
  await writeFile(external, String.raw`\newcommand{\answer}{$2+3=9$}`);
  assert.equal(publish(outsideResult.receipt).status, 1);
  assert.equal(
    await digest(outsideResult.artifacts[0].candidate),
    outsideResult.artifacts[0].pdfSha256,
  );
  await assert.rejects(lstat(outsideResult.artifacts[0].pdf), {
    code: "ENOENT",
  });

  const bibFile = join(activity, "references.bib");
  await writeFile(
    bibFile,
    "@book{sample, title={Sample}, author={Ada Example}, year={2020}, publisher={Fixture}}",
  );
  const cited = join(activity, "Cited.tex");
  await writeFile(
    cited,
    String.raw`\documentclass{article}
\begin{document}
See \cite{sample}.
\bibliographystyle{plain}
\bibliography{references}
\end{document}
`,
  );
  const bibliography = check(cited);
  assert.equal(bibliography.status, 1);
  const bibResult = JSON.parse(bibliography.stdout);
  assert.equal(bibResult.artifacts[0].outcome, "review-only");
  assert.match(bibResult.artifacts[0].problems[0], /auxiliary tool/u);
  assert.equal(publish(bibResult.receipt).status, 1);
  await assert.rejects(lstat(bibResult.artifacts[0].pdf), { code: "ENOENT" });
});
