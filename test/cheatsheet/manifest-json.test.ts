import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";
import { stringify } from "yaml";
import { sha256Bytes } from "../../src/checksum.js";
import {
  encodeCheatsheetManifestJson,
  readCheatsheetManifestDocument,
} from "../../src/cheatsheet/manifest-json.js";
import { compilePortableSource } from "../../src/cheatsheet/portable-build.js";
import {
  cheatsheetExecutables,
  findCheatsheetExecutable,
} from "../../src/cheatsheet/toolchain.js";

const run = promisify(execFile);
const runtime = resolve("skills/cheatsheet/scripts/cheatsheet-tool.mjs");
const personal = "10 Learning Materials/30 Personal Notes";
const support = `${personal}/support/final-aid`;
const yamlPath = `${support}/manifest.yaml`;
const jsonPath = `${support}/manifest.json`;
const example = await readFile(
  "skills/cheatsheet/references/manifest-example.json",
  "utf8",
);
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "cheatsheet-json-"));
  const moduleRoot = join(root, "module");
  await mkdir(join(moduleRoot, support), { recursive: true });
  return { root, moduleRoot };
}
async function command(
  moduleRoot: string,
  operation: string,
  args: string[] = [],
) {
  return JSON.parse(
    (
      await run(process.execPath, [
        runtime,
        operation,
        "--module-root",
        moduleRoot,
        ...args,
      ])
    ).stdout,
  );
}

it("encodes finite fractional layout numbers deterministically and preserves unknown provenance", () => {
  const record = JSON.parse(example);
  record.constraints.layout.margins_mm.left = 1.8;
  record.retained_provenance = { z: [1, 0.25], a: "unchanged" };
  const yaml = stringify(record);
  const first = encodeCheatsheetManifestJson(yaml);
  assert.equal(
    first,
    encodeCheatsheetManifestJson(JSON.stringify(record, null, 2)),
  );
  assert.deepEqual(JSON.parse(first), record);
  assert.equal(example, encodeCheatsheetManifestJson(example));
  for (const suffix of [
    "duplicate: 1\nduplicate: 2\n",
    "extra: .nan\n",
    "extra: -0\n",
    "extra: 9007199254740992\n",
    'extra: "\\ud800"\n',
  ])
    assert.throws(() => encodeCheatsheetManifestJson(yaml + suffix));
});

it("previews exact source/candidate bytes without writes and refuses competing or surprising authority", async () => {
  const { root, moduleRoot } = await fixture();
  try {
    const original = stringify(JSON.parse(example));
    await writeFile(join(moduleRoot, yamlPath), original);
    const before = await readdir(join(moduleRoot, support));
    const first = await command(moduleRoot, "manifest-json", [
      "--manifest",
      yamlPath,
    ]);
    assert.deepEqual(
      first,
      await command(moduleRoot, "manifest-json", ["--manifest", yamlPath]),
    );
    assert.equal(first.liveWrites, false);
    assert.equal(first.source.sha256, sha256Bytes(Buffer.from(original)));
    assert.equal(
      Buffer.from(first.source.bytesBase64, "base64").toString(),
      original,
    );
    assert.equal(first.candidate.path, jsonPath);
    assert.equal(first.candidate.text, example);
    assert.equal(first.candidate.sha256, sha256Bytes(Buffer.from(example)));
    assert.deepEqual(await readdir(join(moduleRoot, support)), before);
    await writeFile(
      join(moduleRoot, yamlPath),
      original + "retained_annotation: .nan\n",
    );
    assert.equal(
      (
        await readCheatsheetManifestDocument({
          moduleRoot,
          manifestPath: yamlPath,
        })
      ).format,
      "yaml",
    );
    await assert.rejects(
      command(moduleRoot, "manifest-json", ["--manifest", yamlPath]),
    );
    await writeFile(join(moduleRoot, yamlPath), original);
    await writeFile(join(moduleRoot, jsonPath), first.candidate.text);
    for (const path of [yamlPath, jsonPath])
      await assert.rejects(
        readCheatsheetManifestDocument({ moduleRoot, manifestPath: path }),
        /Competing/u,
      );
    await rm(join(moduleRoot, yamlPath));
    await assert.rejects(
      readCheatsheetManifestDocument({
        moduleRoot,
        manifestPath: jsonPath.replace("manifest.json", "./manifest.json"),
      }),
      /exact artifact support/u,
    );
    await writeFile(
      join(moduleRoot, jsonPath),
      JSON.stringify(JSON.parse(example), null, 2),
    );
    await assert.rejects(
      readCheatsheetManifestDocument({ moduleRoot, manifestPath: jsonPath }),
      /not canonical/u,
    );
    assert.equal(
      (await command(moduleRoot, "manifest-json", ["--manifest", jsonPath]))
        .candidate.text,
      example,
    );
    await writeFile(join(moduleRoot, jsonPath), original);
    await assert.rejects(
      readCheatsheetManifestDocument({
        moduleRoot,
        manifestPath: jsonPath,
        conversionPreview: true,
      }),
      /JSON, not YAML/u,
    );
    await writeFile(join(moduleRoot, jsonPath), example);
    await symlink("absent", join(moduleRoot, yamlPath));
    await assert.rejects(
      readCheatsheetManifestDocument({ moduleRoot, manifestPath: jsonPath }),
      /Competing/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("drives current JSON verify/package while retaining exact historical YAML package bytes", {
  skip: !cheatsheetExecutables.every((name) => findCheatsheetExecutable(name)),
}, async () => {
  const { root, moduleRoot } = await fixture();
  try {
    const source = (
      await run(process.execPath, [runtime, "template", "--mode", "dense"])
    ).stdout.replace(
      "% ACADEMIC-OS-CONTENT-END",
      "\\label{Q1}\n% ACADEMIC-OS-CONTENT-END",
    );
    const record = JSON.parse(example);
    delete record.constraints.layout;
    record.constraints.pages = { exact: 2 };
    record.sources = [
      {
        id: "issued-1",
        path: "source.txt",
        sha256: sha256Bytes(Buffer.from("synthetic source")),
        authority: "issued-current",
        locators: ["synthetic"],
        required_locators: ["synthetic"],
      },
    ];
    record.authoring.sha256 = record.release.tex_sha256 = sha256Bytes(
      Buffer.from(source),
    );
    const folder = join(moduleRoot, personal);
    await mkdir(join(folder, "aux"), { recursive: true });
    await writeFile(join(moduleRoot, "source.txt"), "synthetic source");
    await writeFile(join(folder, "Final Aid.tex"), source);
    await compilePortableSource(folder, "Final Aid.tex");
    record.release.pdf_sha256 = sha256Bytes(
      await readFile(join(folder, "Final Aid.pdf")),
    );
    const original = stringify(record);
    await writeFile(join(moduleRoot, yamlPath), original);
    await writeFile(
      join(moduleRoot, support, "coverage.csv"),
      "item_id,source_id,locator,topic_id,priority,disposition,artifact_locator,note\nq1,issued-1,synthetic,T1,required,condensed,Q1,\n",
    );
    await assert.rejects(
      run(process.execPath, [
        runtime,
        "verify",
        "--module-root",
        moduleRoot,
        "--manifest",
        yamlPath,
      ]),
      (error) =>
        error instanceof Error &&
        "stdout" in error &&
        typeof error.stdout === "string" &&
        /require canonical manifest.json/u.test(error.stdout),
    );
    const historical = join(root, "historical-package");
    await command(moduleRoot, "package-review", [
      "--manifest",
      yamlPath,
      "--template",
      "historical",
      "--destination",
      historical,
    ]);
    const before = await readFile(join(historical, "evidence/manifest.yaml"));
    assert.equal(before.toString(), original);
    const preview = await command(moduleRoot, "manifest-json", [
      "--manifest",
      yamlPath,
    ]);
    await writeFile(join(root, "candidate.json"), preview.candidate.text, {
      flag: "wx",
    });
    await rename(join(moduleRoot, yamlPath), join(root, "original.yaml"));
    await writeFile(
      join(moduleRoot, jsonPath),
      await readFile(join(root, "candidate.json")),
      { flag: "wx" },
    );
    const audit = await command(moduleRoot, "audit", [
      "--manifest",
      jsonPath,
      "--template",
      "canonical",
    ]);
    assert.equal(audit.manifest.format, "canonical-json");
    const verified = await command(moduleRoot, "verify", [
      "--manifest",
      jsonPath,
    ]);
    assert.equal(verified.rendersMatch, true);
    const current = join(root, "current-package");
    const packaged = await command(moduleRoot, "package-review", [
      "--manifest",
      jsonPath,
      "--destination",
      current,
    ]);
    assert(packaged.files.includes("evidence/manifest.json"));
    assert.equal(
      await readFile(join(current, "evidence/manifest.json"), "utf8"),
      preview.candidate.text,
    );
    assert.deepEqual(
      await readFile(join(historical, "evidence/manifest.yaml")),
      before,
    );
    assert.equal(await readFile(join(root, "original.yaml"), "utf8"), original);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
