import assert from "node:assert/strict";
import { unlinkSync, writeFileSync } from "node:fs";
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
import { readResearchProjectControls } from "../../src/mounted/read-research-project-controls.js";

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

it("refuses a changed Research Definition kind or digest after reading controls", async (t) => {
  for (const change of ["kind", "digest"] as const) {
    await t.test(change, async (t) => {
      const root = await mkdtemp(join(tmpdir(), "research-authority-read-"));
      t.after(() => rm(root, { recursive: true, force: true }));
      await mkdir(join(root, "00 Project Admin"));
      const original = `${JSON.stringify(definition)}\n`;
      const revised = `${JSON.stringify(definition, null, 2)}\n`;
      const canonical = join(root, researchProjectJsonControlPaths.definition);
      const retained = join(root, researchProjectControlPaths.definition);
      await writeFile(canonical, original);
      await writeFile(retained, original);
      assert.equal(
        (await readResearchProjectControls(root)).definition,
        original,
      );

      const inventoryPaths = ["10 Meetings/00 Index.md"];
      let mutations = 0;
      Object.defineProperty(inventoryPaths, "0", {
        get() {
          mutations += 1;
          if (change === "kind") unlinkSync(canonical);
          else writeFileSync(canonical, revised);
          return "10 Meetings/00 Index.md";
        },
      });
      await assert.rejects(
        readResearchProjectControls(root, inventoryPaths),
        /Research Definition authority changed while controls were read/u,
      );
      assert.equal(mutations, 1);
      const closing = await readResearchProjectAuthority(root);
      assert.equal(closing.kind, change === "kind" ? "legacy-yaml" : "json");
      assert.equal(
        closing.definitionSha256,
        sha256(change === "kind" ? original : revised),
      );
      assert.equal(await readFile(retained, "utf8"), original);
    });
  }
});
