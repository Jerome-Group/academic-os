import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";
import { parseCheatsheetManifest } from "../../src/cheatsheet/manifest.js";
import { readCheatsheetManifestDocument } from "../../src/cheatsheet/manifest-json.js";
import { compilePortableSource } from "../../src/cheatsheet/portable-build.js";
import {
  cheatsheetExecutables,
  findCheatsheetExecutable,
} from "../../src/cheatsheet/toolchain.js";
import { sha256, sha256Bytes } from "../../src/checksum.js";

const example = await readFile(
  "skills/cheatsheet/references/manifest-example.json",
  "utf8",
);

it("reads one exact JSON manifest and rejects ambiguous releases without rewriting evidence", async (t) => {
  const moduleRoot = await mkdtemp(join(tmpdir(), "cheatsheet-record-"));
  t.after(() => rm(moduleRoot, { recursive: true, force: true }));
  const record = JSON.parse(example);
  const support = record.artifact.support;
  record.constraints.layout.margins_mm.left = 1.8;
  record.provenance = { note: "issued", offsets: [1, 0.25] };
  const source = `${JSON.stringify(record, null, 2).replaceAll("\n", "\r\n")}\r\n`;
  const dir = join(moduleRoot, support);
  await mkdir(dir, { recursive: true });
  const path = join(dir, "manifest.json");
  await writeFile(path, source);
  const read = (name = "manifest.json") =>
    readCheatsheetManifestDocument({
      moduleRoot,
      manifestPath: `${support}/${name}`,
    });
  const current = await read();
  assert.equal(current.sha256, sha256(source));
  assert.equal(current.text, source);
  assert.equal(current.manifest.artifact.support, support);
  await assert.rejects(read("./manifest.json"), /exact/u);
  await writeFile(join(dir, "manifest.yaml"), example);
  await assert.rejects(read("manifest.yaml"), /manifest\.json/u);
  await assert.rejects(read(), /competing/iu);
  await rm(join(dir, "manifest.yaml"));
  await symlink("absent", join(dir, "MANIFEST.YML"));
  await assert.rejects(read(), /competing/iu);
  assert.equal(await readFile(path, "utf8"), source);
});
it("rejects YAML, ambiguous keys, unsafe values and non-scalar manifest text", () => {
  for (const bad of [
    "schema_version: 1",
    `\uFEFF${example}`,
    ...[
      '"artifact":{},',
      '"x":{"a":1,"\\u0061":2},',
      '"x":"\\ud800",',
      '"x":1e999,',
      '"x":9007199254740992,',
      '"x":-0,',
    ].map((extra) => example.replace("{", `{${extra}`)),
  ])
    assert.throws(
      () => parseCheatsheetManifest(bad),
      /JSON|surrogate|number|Duplicate/iu,
    );
});

it("verifies the current template by default and packages the exact edited JSON manifest", {
  skip: !cheatsheetExecutables.every((name) => findCheatsheetExecutable(name)),
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-current-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const moduleRoot = join(root, "module");
  const record = JSON.parse(example);
  const { support, release_tex: tex, release_pdf: pdf } = record.artifact;
  const path = `${support}/manifest.json`;
  const run = promisify(execFile);
  const tool = async (...args: string[]) =>
    (
      await run(process.execPath, [
        "skills/cheatsheet/scripts/cheatsheet-tool.mjs",
        ...args,
      ])
    ).stdout;
  const source = (await tool("template", "--mode", "dense")).replace(
    "% ACADEMIC-OS-CONTENT-END",
    "\\label{Q1}\n% ACADEMIC-OS-CONTENT-END",
  );
  const dir = join(moduleRoot, dirname(tex));
  await mkdir(join(moduleRoot, support), { recursive: true });
  await mkdir(join(dir, "aux"));
  await writeFile(join(moduleRoot, tex), source);
  await compilePortableSource(dir, basename(tex));
  delete record.constraints.layout;
  record.authoring.sha256 = record.release.tex_sha256 = sha256(source);
  record.release.pdf_sha256 = sha256Bytes(
    await readFile(join(moduleRoot, pdf)),
  );
  await writeFile(join(moduleRoot, "issued.txt"), "Q1");
  record.sources = [
    {
      id: "issued",
      path: "issued.txt",
      sha256: sha256("Q1"),
      authority: "issued-current",
      locators: ["Q1"],
      required_locators: ["Q1"],
    },
  ];
  const bytes = JSON.stringify(record, null, 2);
  await writeFile(join(moduleRoot, path), bytes);
  await writeFile(
    join(moduleRoot, record.coverage),
    "item_id,source_id,locator,topic_id,priority,disposition,artifact_locator,note\nq1,issued,Q1,T1,required,condensed,Q1,\n",
  );
  const flags = ["--module-root", moduleRoot, "--manifest", path];
  const verified = JSON.parse(await tool("verify", ...flags));
  assert.equal(verified.rendersMatch, true);
  assert.equal(verified.pdfSha256, record.release.pdf_sha256);
  const destination = join(root, "package");
  await tool("package-review", ...flags, "--destination", destination);
  assert.equal(
    await readFile(join(destination, "evidence/manifest.json"), "utf8"),
    bytes,
  );
});
