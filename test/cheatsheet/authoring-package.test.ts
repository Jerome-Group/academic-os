import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";

import {
  buildCheatsheetReleaseSource,
  createCheatsheetReviewPackage,
} from "../../src/cheatsheet/index.js";
import { sha256, sha256Bytes } from "../../src/checksum.js";
import { cheatsheetToolchainSkip } from "../support/cheatsheet-toolchain.js";
import { recordBehaviorEvidence } from "../support/rule-evidence.js";

const run = promisify(execFile);
const toolchainSkip = await cheatsheetToolchainSkip();

it("rejects symbolic links in module-relative evidence paths", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "cheatsheet-symlink-source-"));
  try {
    const moduleRoot = join(fixture, "module");
    const outside = join(fixture, "outside");
    await Promise.all([mkdir(moduleRoot), mkdir(outside)]);
    await writeFile(join(outside, "source.tex"), "outside");
    await symlink(join(outside, "source.tex"), join(moduleRoot, "source.tex"));
    await symlink(outside, join(moduleRoot, "linked-directory"));
    await assert.rejects(
      buildCheatsheetReleaseSource({
        moduleRoot,
        authoring: {
          kind: "self-contained",
          path: "source.tex",
          sha256: sha256("outside"),
        },
      }),
      /symbolic link/u,
    );
    await assert.rejects(
      buildCheatsheetReleaseSource({
        moduleRoot,
        authoring: {
          kind: "self-contained",
          path: "linked-directory/source.tex",
          sha256: sha256("outside"),
        },
      }),
      /symbolic link/u,
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

it("validates coupled evidence and packages exact independently compiled bytes", {
  skip: toolchainSkip,
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-package-test-"));
  try {
    const personal = join(root, "10 Learning Materials/30 Personal Notes");
    const support = join(personal, "support/final-aid");
    const sourceDirectory = join(root, "NTULearn");
    await Promise.all([
      mkdir(join(support, "content"), { recursive: true }),
      mkdir(sourceDirectory, { recursive: true }),
    ]);
    const first = String.raw`\documentclass[a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\pagestyle{empty}
\begin{document}
\typeout{CHEATSHEET-BODY-PT=10}`;
    const second = String.raw`\label{Q1} Reviewed body: $a^2+b^2=c^2$.
\end{document}`;
    const release = `${first}\n\n${second}\n`;
    const sourceBytes = Buffer.alloc(16 * 1024 * 1024, 0xff);
    await Promise.all([
      writeFile(join(support, "content/00.tex"), first),
      writeFile(join(support, "content/10.tex"), second),
      writeFile(join(personal, "Final Aid.tex"), release),
      writeFile(join(sourceDirectory, "assessment.pdf"), sourceBytes),
    ]);
    await run(
      "latexmk",
      [
        "-norc",
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "Final Aid.tex",
      ],
      { cwd: personal },
    );
    const pdf = await readFile(join(personal, "Final Aid.pdf"));
    const dir = "10 Learning Materials/30 Personal Notes";
    const folder = `${dir}/support/final-aid`;
    const manifestPath = `${folder}/manifest.json`;
    const manifest = JSON.stringify(
      {
        schema_version: 1,
        artifact: {
          id: "final-aid",
          title: "Final aid",
          scope: "Synthetic",
          release_tex: `${dir}/Final Aid.tex`,
          release_pdf: `${dir}/Final Aid.pdf`,
          support: folder,
        },
        authoring: {
          kind: "fragments",
          fragments: [
            { path: `${folder}/content/00.tex`, sha256: sha256(first) },
            { path: `${folder}/content/10.tex`, sha256: sha256(second) },
          ],
        },
        constraints: {
          paper: "A4",
          pages: { maximum: 1 },
          color: "monochrome",
          columns: 1,
          body_pt: { preferred: 10, floor: 9 },
        },
        sources: [
          {
            id: "issued-1",
            path: "NTULearn/assessment.pdf",
            sha256: sha256Bytes(sourceBytes),
            authority: "issued-current",
            locators: ["question 1"],
          },
        ],
        coverage: `${folder}/coverage.csv`,
        release: {
          tex_sha256: sha256(release),
          pdf_sha256: sha256Bytes(pdf),
          review: { status: "passed", reviewed_pdf_sha256: sha256Bytes(pdf) },
        },
      },
      null,
      2,
    );
    const coverage = `item_id,source_id,locator,topic_id,priority,disposition,artifact_locator,note
q1,issued-1,question 1,TOP-A,required,condensed,Q1,
`;
    await Promise.all([
      writeFile(join(support, "manifest.json"), manifest),
      writeFile(join(support, "coverage.csv"), coverage),
    ]);
    const runtime = resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs");
    const audit = await run(runtime, [
      "audit",
      "--module-root",
      root,
      "--manifest",
      manifestPath,
    ]);
    assert.equal(JSON.parse(audit.stdout).coverageItems, 1);
    const built = await buildCheatsheetReleaseSource({
      moduleRoot: root,
      authoring: {
        kind: "fragments",
        fragments: [
          {
            path: `${folder}/content/00.tex`,
            sha256: sha256(first),
          },
          {
            path: `${folder}/content/10.tex`,
            sha256: sha256(second),
          },
        ],
      },
    });
    assert.equal(built.source, release);
    const destination = join(root, "review");
    await t.test("preserves a pre-existing review directory", async () => {
      const emptyDestination = join(root, "existing-empty-review");
      await mkdir(emptyDestination);
      const originalIdentity = (await stat(emptyDestination)).ino;
      await assert.rejects(
        createCheatsheetReviewPackage({
          requireCanonicalTemplate: false,
          moduleRoot: root,
          manifestPath,
          destination: emptyDestination,
        }),
        /already exists/u,
      );
      assert.equal((await stat(emptyDestination)).ino, originalIdentity);
    });
    await t.test("requires canonical packaging by default", async () => {
      for (const operation of ["verify", "package-review"]) {
        await assert.rejects(
          run(runtime, [
            operation,
            "--module-root",
            root,
            "--manifest",
            manifestPath,
            ...(operation === "package-review"
              ? ["--destination", destination]
              : []),
          ]),
          (error: unknown) =>
            error instanceof Error &&
            "stdout" in error &&
            typeof error.stdout === "string" &&
            /Canonical cheatsheet template required|require canonical manifest\.json/u.test(
              error.stdout,
            ),
        );
        assert.equal(existsSync(destination), false);
      }
    });
    await t.test(
      "publishes exact named files and a reproducible release",
      async () => {
        const packageResult = await run(runtime, [
          "package-review",
          "--template",
          "historical",
          "--module-root",
          root,
          "--manifest",
          manifestPath,
          "--destination",
          destination,
        ]);
        const packaged = JSON.parse(packageResult.stdout);
        assert.equal(packaged.verification.isolatedBuild, true);
        const checksummedFiles = [
          "Final Aid.tex",
          "Final Aid.pdf",
          "evidence/manifest.json",
          "evidence/coverage.csv",
          "evidence/sources/0001/assessment.pdf",
          "evidence/source-provenance.json",
          "authoring/content/00.tex",
          "authoring/content/10.tex",
          "evidence/package-verification.json",
        ];
        const expectedFiles = [
          ...checksummedFiles,
          "SHA256SUMS",
          "README.md",
          ".package-publication.json",
        ];
        assert.deepEqual([...packaged.files].sort(), expectedFiles.sort());
        for (const name of expectedFiles) {
          assert.ok((await stat(join(destination, name))).isFile(), name);
        }
        assert.deepEqual(
          JSON.parse(
            await readFile(
              join(destination, "evidence/package-verification.json"),
              "utf8",
            ),
          ),
          packaged.verification,
        );
        assert.deepEqual(
          await readFile(join(destination, "Final Aid.pdf")),
          pdf,
        );
        assert.equal(
          await readFile(join(destination, "Final Aid.tex"), "utf8"),
          release,
        );
        assert.equal(
          await readFile(join(destination, "authoring/content/00.tex"), "utf8"),
          first,
        );
        assert.equal(
          await readFile(join(destination, "authoring/content/10.tex"), "utf8"),
          second,
        );
        assert.deepEqual(
          await readFile(
            join(destination, "evidence/sources/0001/assessment.pdf"),
          ),
          sourceBytes,
        );
        const provenance = JSON.parse(
          await readFile(
            join(destination, "evidence/source-provenance.json"),
            "utf8",
          ),
        );
        assert.equal(provenance[0].sha256, sha256Bytes(sourceBytes));
        const sums = await readFile(join(destination, "SHA256SUMS"), "utf8");
        const expectedSums = [];
        for (const name of checksummedFiles) {
          expectedSums.push(
            `${sha256Bytes(await readFile(join(destination, name)))}  ${name}`,
          );
        }
        assert.equal(sums, `${expectedSums.sort().join("\n")}\n`);
        assert.equal(
          await readFile(join(destination, "evidence/manifest.json"), "utf8"),
          manifest,
        );
        const readme = await readFile(join(destination, "README.md"), "utf8");
        const documentedCommand = /```sh\n([^\n]+)\n```/u.exec(readme)?.[1];
        assert.ok(documentedCommand);
        await rm(join(destination, "Final Aid.pdf"));
        await run("sh", ["-c", documentedCommand], { cwd: destination });
        const releasedPdf = join(personal, "Final Aid.pdf");
        const rebuiltPdf = join(destination, "Final Aid.pdf");
        const extract = async (path: string) =>
          (await run("pdftotext", [path, "-"])).stdout;
        const render = async (path: string) =>
          (
            await run("pdftoppm", ["-scale-to", "1000", "-singlefile", path], {
              encoding: "buffer",
              maxBuffer: 4 * 1024 * 1024,
            })
          ).stdout;
        assert.equal(await extract(rebuiltPdf), await extract(releasedPdf));
        assert.deepEqual(await render(rebuiltPdf), await render(releasedPdf));
        recordBehaviorEvidence("MF-CHEATSHEET-005", () => {
          assert.equal(packaged.verification.rendersMatch, true);
        });
        recordBehaviorEvidence("MF-CHEATSHEET-001", () => {
          assert.deepEqual(packaged.files.slice(0, 2), [
            "Final Aid.tex",
            "Final Aid.pdf",
          ]);
        });
      },
    );
    await t.test(
      "validates source identities without using them as paths",
      async () => {
        const hostileId = "../../../source-escape";
        await writeFile(
          join(support, "manifest.json"),
          manifest.replaceAll("issued-1", hostileId),
        );
        await writeFile(
          join(support, "coverage.csv"),
          coverage.replaceAll("issued-1", hostileId),
        );
        const hostileDestination = join(root, "hostile-id-review");
        await assert.rejects(
          createCheatsheetReviewPackage({
            requireCanonicalTemplate: false,
            moduleRoot: root,
            manifestPath,
            destination: hostileDestination,
          }),
          /unique and stable/u,
        );
        await assert.rejects(
          access(join(root, "source-escape/assessment.pdf")),
        );
        const stableId = "Issued.v2_A";
        await writeFile(
          join(support, "manifest.json"),
          manifest.replaceAll("issued-1", stableId),
        );
        await writeFile(
          join(support, "coverage.csv"),
          coverage.replaceAll("issued-1", stableId),
        );
        await createCheatsheetReviewPackage({
          requireCanonicalTemplate: false,
          moduleRoot: root,
          manifestPath,
          destination: hostileDestination,
        });
        const hostileProvenance = JSON.parse(
          await readFile(
            join(hostileDestination, "evidence/source-provenance.json"),
            "utf8",
          ),
        );
        assert.equal(hostileProvenance[0].id, stableId);
        assert.equal(
          hostileProvenance[0].packagedPath,
          "evidence/sources/0001/assessment.pdf",
        );
        await assert.rejects(
          access(join(root, "source-escape/assessment.pdf")),
        );
        await writeFile(join(support, "manifest.json"), manifest);
        await writeFile(join(support, "coverage.csv"), coverage);
      },
    );
    await t.test("rejects a noncanonical manifest path", async () => {
      await writeFile(join(support, "other.json"), manifest);
      await assert.rejects(
        createCheatsheetReviewPackage({
          requireCanonicalTemplate: false,
          moduleRoot: root,
          manifestPath:
            "10 Learning Materials/30 Personal Notes/support/final-aid/other.json",
          destination: join(root, "invalid-review"),
        }),
        /exact support manifest\.json/u,
      );
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
