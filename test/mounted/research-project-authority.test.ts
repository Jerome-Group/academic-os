import assert from "node:assert/strict";
import { symlinkSync, unlinkSync, writeFileSync } from "node:fs";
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
import { researchProjectControlPaths } from "../../src/conformance/research-project-control-paths.js";
import { readResearchProjectControls } from "../../src/mounted/read-research-project-controls.js";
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

it("requires the canonical Definition and preserves original bytes on strict rejection", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "research-authority-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "00 Project Admin"));
  const retired = join(root, "00 Project Admin", "10 Project Definition.yaml");
  const legacy = "contract_version: 3\n";
  await writeFile(retired, legacy);
  await writeFile(
    join(root, researchProjectControlPaths.taskRegister),
    '{"tasks":[]}',
  );
  await assert.rejects(
    readResearchProjectAuthority(root),
    /closed version-4 JSON shape/u,
  );

  const path = join(root, researchProjectControlPaths.definition);
  const canonical = `${JSON.stringify(definition, null, 2)}\n`;
  await writeFile(path, canonical);
  const authority = await readResearchProjectAuthority(root);
  assert.equal(authority.definitionSource, canonical);
  assert.equal(authority.definitionSha256, sha256(canonical));
  for (const source of [
    "malformed JSON",
    JSON.stringify({ ...definition, contract_version: 3 }),
    '{"contract_version":4,"contract_version":3}',
  ]) {
    await writeFile(path, source);
    await assert.rejects(
      readResearchProjectAuthority(root),
      /(?:JSON|Duplicate object key)/u,
    );
    assert.equal(await readFile(path, "utf8"), source);
    assert.equal(await readFile(retired, "utf8"), legacy);
  }
});

it("rejects nonordinary selected controls and strict JSON violations", async () => {
  const root = await mkdtemp(join(tmpdir(), "research-authority-"));
  try {
    await mkdir(join(root, "00 Project Admin"));
    const path = join(root, researchProjectControlPaths.definition);
    await symlink(join(root, "outside"), path);
    await assert.rejects(readResearchProjectAuthority(root), /ordinary file/u);
    await rm(path);
    await mkdir(path);
    await assert.rejects(readResearchProjectAuthority(root), /ordinary file/u);
    await rm(path, { recursive: true });
    await writeFile(path, JSON.stringify(definition));
    await readResearchProjectAuthority(root);
    for (const [source, diagnostic] of [
      ['{"tasks":[],"tasks":[]}', /Duplicate object key "tasks"/u],
      ["tasks: []", /Expected a JSON value/u],
      [
        '{"tasks":[],"unsafe":9007199254740993}',
        /Numbers must be safe integer literals/u,
      ],
    ] as const) {
      await writeFile(
        join(root, researchProjectControlPaths.taskRegister),
        source,
      );
      await assert.rejects(
        readResearchProjectControl(
          root,
          researchProjectControlPaths.taskRegister,
        ),
        diagnostic,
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

it("refuses a missing, redirected or changed Research Definition after reading controls", async (t) => {
  for (const change of ["disappearance", "digest", "redirect"] as const) {
    await t.test(change, async (t) => {
      const root = await mkdtemp(join(tmpdir(), "research-authority-read-"));
      t.after(() => rm(root, { recursive: true, force: true }));
      await mkdir(join(root, "00 Project Admin"));
      const original = `${JSON.stringify(definition)}\n`;
      const revised = `${JSON.stringify(definition, null, 2)}\n`;
      const canonical = join(root, researchProjectControlPaths.definition);
      await writeFile(canonical, original);
      assert.equal(
        (await readResearchProjectControls(root)).definition,
        original,
      );

      const equivalent = join(root, "same-definition.json");
      await writeFile(equivalent, original);
      const inventoryPaths = ["10 Meetings/00 Index.md"];
      let mutations = 0;
      Object.defineProperty(inventoryPaths, "0", {
        get() {
          mutations += 1;
          if (change === "disappearance") unlinkSync(canonical);
          else if (change === "redirect") {
            unlinkSync(canonical);
            symlinkSync(equivalent, canonical);
          } else writeFileSync(canonical, revised);
          return "10 Meetings/00 Index.md";
        },
      });
      await assert.rejects(
        readResearchProjectControls(root, inventoryPaths),
        change === "disappearance"
          ? /closed version-4 JSON shape/u
          : change === "redirect"
            ? /ordinary file/u
            : /Research Definition authority changed while controls were read/u,
      );
      assert.equal(mutations, 1);
      if (change === "digest") {
        const closing = await readResearchProjectAuthority(root);
        assert.equal(closing.definitionSha256, sha256(revised));
      }
    });
  }
});
