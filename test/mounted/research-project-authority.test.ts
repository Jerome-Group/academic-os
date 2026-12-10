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
import { sha256 } from "../../src/checksum.js";
import {
  researchProjectControlPaths,
  researchProjectJsonControlPaths,
} from "../../src/conformance/research-project-control-paths.js";
import {
  readResearchProjectAuthority,
  readResearchProjectControl,
} from "../../src/mounted/research-project-authority.js";

const definition = {
  contract_version: 4,
  project: {
    key: "example-project",
    folder: "Example Project",
    title: "Synthetic project",
    status: "active",
  },
  profile: "generic",
  evidence: { identity: "owner-supplied", confirmation: "unresolved" },
};

it("selects one metadata family at Definition cutover and preserves the other bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "research-authority-"));
  try {
    await mkdir(join(root, "00 Project Admin"));
    const legacy = "contract_version: 3\nproject:\n  key: example-project\n";
    await writeFile(join(root, researchProjectControlPaths.definition), legacy);
    await writeFile(
      join(root, researchProjectJsonControlPaths.taskRegister),
      '{"tasks": []}\n',
    );
    const before = await readResearchProjectAuthority(root);
    assert.equal(before.kind, "legacy-yaml");
    assert.equal(before.definitionSource, legacy);
    assert.equal(before.definitionSha256, sha256(legacy));
    assert.equal(
      before.paths.taskRegister,
      researchProjectControlPaths.taskRegister,
    );
    const canonical = `${JSON.stringify(definition, null, 2)}\n`;
    await writeFile(
      join(root, researchProjectJsonControlPaths.definition),
      canonical,
    );
    const selected = await readResearchProjectAuthority(root);
    assert.equal(selected.kind, "json");
    assert.equal(selected.definitionSource, canonical);
    assert.equal(selected.definitionSha256, sha256(canonical));
    assert.equal(
      selected.paths.taskRegister,
      researchProjectJsonControlPaths.taskRegister,
    );
    assert.equal(
      await readFile(
        join(root, researchProjectControlPaths.definition),
        "utf8",
      ),
      legacy,
    );
    assert.equal(
      await readResearchProjectControl(
        root,
        selected.paths.taskRegister,
        selected.kind,
      ),
      '{"tasks": []}\n',
    );
    for (const source of [
      "malformed JSON",
      JSON.stringify({ ...definition, contract_version: 3 }),
      '{"contract_version":4,"contract_version":3}',
    ]) {
      await writeFile(
        join(root, researchProjectJsonControlPaths.definition),
        source,
      );
      await assert.rejects(readResearchProjectAuthority(root));
      assert.equal(
        await readFile(
          join(root, researchProjectControlPaths.definition),
          "utf8",
        ),
        legacy,
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("rejects nonordinary selected controls and strict JSON violations", async () => {
  const root = await mkdtemp(join(tmpdir(), "research-authority-"));
  try {
    await mkdir(join(root, "00 Project Admin"));
    const path = join(root, researchProjectJsonControlPaths.definition);
    await symlink(join(root, "outside"), path);
    await assert.rejects(readResearchProjectAuthority(root), /ordinary file/u);
    await rm(path);
    await mkdir(path);
    await assert.rejects(readResearchProjectAuthority(root), /ordinary file/u);
    await rm(path, { recursive: true });
    await writeFile(path, JSON.stringify(definition));
    const authority = await readResearchProjectAuthority(root);
    for (const source of [
      '{"tasks":[],"tasks":[]}',
      "tasks: []",
      '{"tasks":[],"unsafe":9007199254740993}',
    ]) {
      await writeFile(join(root, authority.paths.taskRegister), source);
      await assert.rejects(
        readResearchProjectControl(
          root,
          authority.paths.taskRegister,
          authority.kind,
        ),
      );
    }
    await rm(join(root, "00 Project Admin"), { recursive: true });
    await symlink(join(root, "foreign"), join(root, "00 Project Admin"));
    await assert.rejects(
      readResearchProjectAuthority(root),
      /ordinary directory/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
