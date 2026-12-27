import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

import { findPublicationBoundaryViolations } from "../../src/privacy/index.js";
import { scanPublicationCandidates } from "./scan-publication-candidates.js";

it("detects credentials, academic content, and private state before publication", () => {
  const privateKey = [
    "-----BEGIN",
    " PRIVATE KEY-----",
    "\nnot-a-real-key\n",
    "-----END PRIVATE KEY-----",
  ].join("");
  const files = [
    { path: "modules/MH2100/lecture.pdf", contents: privateKey },
    { path: "notes.md", contents: "academic markdown" },
    {
      path: "study-guide.md",
      contents: "# Study Guide\n\nWeek 01: vector spaces.",
    },
    {
      path: "homework.ts",
      contents: "// Assignment 01: prove the theorem.",
    },
    { path: "sorting.ts", contents: "// SC1003 Lab: implement sorting." },
    { path: "proofs.md", contents: "Compactness argument." },
    { path: "reports/audit.json", contents: "private state" },
    { path: "src/credential.ts", contents: privateKey },
  ];

  assert.deepEqual(
    findPublicationBoundaryViolations(files).map(({ kind }) => kind),
    [
      "academic-content",
      "credential",
      "academic-content",
      "academic-content",
      "academic-content",
      "academic-content",
      "academic-content",
      "private-state",
      "credential",
    ],
  );
});

it("keeps every tracked or untracked publication candidate inside the boundary", async () => {
  assert.deepEqual(await scanPublicationCandidates(process.cwd()), []);
});

it("checks staged blobs when worktree bytes are sanitized or missing", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "aos-publication-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const caller = join(root, "caller");
  const fixture = join(root, "fixture");
  await Promise.all([mkdir(caller), mkdir(fixture)]);
  const callerGit = fixtureGit(caller);
  await writeFile(join(caller, "caller.txt"), "Caller index sentinel");
  callerGit.run("add", "--", "caller.txt");
  const callerIndex = join(caller, ".git", "index");
  const before = await readFile(callerIndex);
  const git = fixtureGit(fixture, {
    ...process.env,
    GIT_INDEX_FILE: callerIndex,
  });
  const document = join(fixture, "workshop.md");
  const key = ["-----BEGIN", " PRIVATE KEY-----"].join("");
  await writeFile(document, [`# ${"Theorem"}`, key].join("\n"));
  git.run("add", "--", "workshop.md");
  const expected = [
    { path: "workshop.md", kind: "academic-content", snapshot: "index" },
    { path: "workshop.md", kind: "credential", snapshot: "index" },
  ];
  await writeFile(document, "Public workshop guide");
  assert.deepEqual(await scanPublicationCandidates(fixture, git.env), expected);
  await rm(document);
  assert.deepEqual(await scanPublicationCandidates(fixture, git.env), expected);
  assert.deepEqual(await readFile(callerIndex), before);
  const selectedIndex = join(root, "selected-index");
  const selectedEnv = { ...git.env, GIT_INDEX_FILE: selectedIndex };
  await writeFile(document, `# ${"Theorem"}`);
  execFileSync("git", ["add", "--", "workshop.md"], {
    cwd: fixture,
    env: selectedEnv,
  });
  await rm(document);
  assert.deepEqual(await scanPublicationCandidates(fixture, selectedEnv), [
    expected[0],
  ]);
});

it("checks staged content without reading through a replaced worktree directory", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "aos-publication-"));
  const other = await mkdtemp(join(tmpdir(), "aos-publication-"));
  t.after(() =>
    Promise.all(
      [root, other].map((path) => rm(path, { recursive: true, force: true })),
    ),
  );
  const git = fixtureGit(root);
  const folder = join(root, "workshop");
  await mkdir(folder);
  await writeFile(join(folder, "intro.md"), `# ${"Theorem"}`);
  git.run("add", "--", "workshop/intro.md");
  await rm(folder, { recursive: true });
  await writeFile(join(other, "intro.md"), Buffer.alloc(8 * 1024 * 1024 + 1));
  await symlink(other, folder);
  assert.deepEqual(await scanPublicationCandidates(root, git.env), [
    { path: "workshop/intro.md", kind: "academic-content", snapshot: "index" },
  ]);
});

function fixtureGit(cwd: string, inherited = process.env) {
  const env = { ...inherited };
  const local = execFileSync("git", ["rev-parse", "--local-env-vars"], {
    encoding: "utf8",
  });
  for (const name of local.trim().split("\n")) delete env[name];
  const run = (...args: string[]) => execFileSync("git", args, { cwd, env });
  run("init", "--quiet", "--template=");
  return { env, run };
}

it("checks added coursework in executable tests with approved synthetic lines", () => {
  const candidate = {
    path: "test/privacy/publication-boundary.test.ts",
    contents: [
      'import { it } from "node:test";',
      '    { path: "sorting.ts", contents: "// SC' +
        '1003 Lab: implement sorting." },',
    ].join("\n"),
  };
  assert.deepEqual(findPublicationBoundaryViolations([candidate]), []);
  const sibling = "test/privacy/publication-sibling.test.ts";
  assert.deepEqual(
    findPublicationBoundaryViolations([{ ...candidate, path: sibling }]),
    [{ path: sibling, kind: "academic-content" }],
  );
  const key = ["-----BEGIN", " PRIVATE KEY-----"].join("");
  assert.deepEqual(
    findPublicationBoundaryViolations([
      { ...candidate, contents: `${candidate.contents}\n${key}` },
    ]),
    [{ path: candidate.path, kind: "credential" }],
  );

  const violation = [{ path: candidate.path, kind: "academic-content" }];
  assert.deepEqual(
    findPublicationBoundaryViolations([
      { ...candidate, contents: `${candidate.contents}\n// ${"Theorem"}\n` },
    ]),
    violation,
  );
  assert.deepEqual(
    findPublicationBoundaryViolations([
      {
        ...candidate,
        contents: `${candidate.contents}\n${candidate.contents}`,
      },
    ]),
    violation,
  );
});

it("admits the exact generic compiled cheatsheet example", () => {
  assert.deepEqual(
    findPublicationBoundaryViolations([
      {
        path: "docs/examples/mathematics-cheatsheet.pdf",
        contents: "%PDF-1.7",
      },
    ]),
    [],
  );
});

it("keeps neighboring compiled PDFs outside the specimen allowance", () => {
  assert.deepEqual(
    findPublicationBoundaryViolations([
      {
        path: "docs/examples/mathematics-cheatsheet-copy.pdf",
        contents: "%PDF-1.7",
      },
    ]),
    [
      {
        path: "docs/examples/mathematics-cheatsheet-copy.pdf",
        kind: "academic-content",
      },
    ],
  );
});

it("admits a seed-source template carrying its destination's name", () => {
  const files = [
    {
      path: "seed-templates/70 Learning/templates/lecture-walkthrough.template.tex",
      contents: "\\section{Where this sits}",
    },
    {
      path: "seed-templates/70 Learning/templates/lecture-walkthrough.tex",
      contents: "\\section{Where this sits}",
    },
    {
      path: "seed-templates/70 Learning/templates/reference-sheet.template.tex",
      contents: "\\section{Week 03}",
    },
    {
      path: "seed-templates/70 Learning/templates/reference-sheet.template.pdf",
      contents: "%PDF-1.7",
    },
  ];

  assert.deepEqual(findPublicationBoundaryViolations(files), [
    { path: files[1]?.path, kind: "academic-content" },
    { path: files[2]?.path, kind: "academic-content" },
    { path: files[3]?.path, kind: "academic-content" },
  ]);
});

it("scans named normative research-project documents for injected coursework", () => {
  const normative = [
    "docs/module-folder-contract.md",
    "docs/operator-guide.md",
    "docs/research-project-folder-contract.md",
    "docs/research/ureca-spms-research-project-workspaces.md",
  ].map((path) => ({
    path,
    contents: "# Project 01\n\nMH2100 theorem and proof guidance.\n",
  }));
  const unnamed = {
    path: "docs/research/project-notes.md",
    contents: "# Project 01\n\nMH2100 theorem and proof guidance.\n",
  };

  assert.deepEqual(findPublicationBoundaryViolations(normative), [
    ...normative.map(({ path }) => ({ path, kind: "academic-content" })),
  ]);
  assert.deepEqual(findPublicationBoundaryViolations([unnamed]), [
    { path: unnamed.path, kind: "academic-content" },
  ]);
});

it("scans README prose while admitting an ordinary normative overview", () => {
  const normative = {
    path: "README.md",
    contents:
      "# academic-os\n\nResearch projects use a separate configured root.\n\n`academic-os audit --module MH2200` audits one target.\n",
  };
  const coursework = {
    path: "README.md",
    contents: "# Theorem\n\nProof of the module result.\n",
  };

  assert.deepEqual(findPublicationBoundaryViolations([normative]), []);
  assert.deepEqual(findPublicationBoundaryViolations([coursework]), [
    { path: coursework.path, kind: "academic-content" },
  ]);
});

it("rejects private Calendar workspace and provider-response files", () => {
  const files = [
    {
      path: "calendar/owned-calendars.json",
      contents: '{"Academic":"provider-calendar-id"}',
    },
    {
      path: "calendar-provider-responses/setup.json",
      contents: '{"id":"provider-calendar-id"}',
    },
    {
      path: "tmp/setup.calendar-provider-response.json",
      contents: '{"id":"provider-calendar-id"}',
    },
  ];

  assert.deepEqual(findPublicationBoundaryViolations(files), [
    { path: files[0]?.path, kind: "private-state" },
    { path: files[1]?.path, kind: "private-state" },
    { path: files[2]?.path, kind: "private-state" },
  ]);
});

const assets = [
  "chatgpt-logo",
  "mathematics-cheatsheet-authoring",
  "mathematics-cheatsheet-finals",
  "mathematics-cheatsheet-finals-specimen",
  "mathematics-cheatsheet-preamble",
].map((name) => `skills/cheatsheet/assets/${name}.tex`);

it("rejects neighboring assets and scans every marker combination", () => {
  const key = ["-----BEGIN", " PRIVATE KEY-----"].join("");
  for (const asset of assets) {
    for (const path of [
      asset,
      asset.replace(".tex", "-copy.tex"),
      `modules/AB1234/${asset}`,
    ]) {
      for (const academic of ["", "% Exercise 1: simulated content"]) {
        for (const credential of ["", key]) {
          const contents = `${academic}\n${credential}`;
          const expected = [];
          if (path !== asset || academic)
            expected.push({ path, kind: "academic-content" });
          if (credential) expected.push({ path, kind: "credential" });
          assert.deepEqual(
            findPublicationBoundaryViolations([{ path, contents }]),
            expected,
          );
        }
      }
    }
  }
});

it("scans retired documentation paths like any other Markdown", () => {
  for (const path of [
    "CONTEXT.md",
    "docs/adr/0006-google-calendar-is-the-live-authority.md",
    "docs/adr/0007-ntu-academic-timetable-import.md",
  ]) {
    assert.deepEqual(
      findPublicationBoundaryViolations([{ path, contents: "# Proof" }]),
      [{ path, kind: "academic-content" }],
    );
  }
});
