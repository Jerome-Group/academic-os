import assert from "node:assert/strict";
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
import { parseCheatsheetManifest } from "../../src/cheatsheet/manifest.js";
import { readCheatsheetManifestDocument } from "../../src/cheatsheet/manifest-json.js";
import { sha256 } from "../../src/checksum.js";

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
