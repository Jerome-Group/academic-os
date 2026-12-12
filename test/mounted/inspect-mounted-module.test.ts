import assert from "node:assert/strict";
import { unlinkSync, writeFileSync } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  open,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";

import { inspectMountedModule } from "../../src/mounted/index.js";
import { inventoryMountedModule } from "../../src/mounted/inventory-mounted-module.js";
import { readModuleControlView } from "../../src/mounted/read-module-control-view.js";
import { readMountedRecordSelection } from "../../src/mounted/read-mounted-record-selection.js";
import type { LocalConfig } from "../../src/mounted/types.js";
import { canonicalFixture, headPath } from "../controls/fixtures.js";
import { validModuleControls } from "../fixtures/module-controls.js";

const temporaryRoots: string[] = [];
afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("inspectMountedModule", () => {
  it("reads files, reports missing and wrong-kind controls as absent", async () => {
    const { config, moduleRoot } = await mountedModule();
    const controls = validModuleControls();
    await writeControl(moduleRoot, "AGENTS.md", controls.agents ?? "");
    await mkdir(join(moduleRoot, "docs/00 Structure and Naming.md"), {
      recursive: true,
    });

    const result = await inspectMountedModule(config);

    assert.equal(result.controls.agents, controls.agents);
    assert.equal(result.controls.profile, undefined);
    assert.equal(result.controls.structureAndNaming, undefined);
  });

  it("turns an unreadable control into an operational failure", async () => {
    const { config, moduleRoot } = await mountedModule();
    const agentsPath = join(moduleRoot, "AGENTS.md");
    await writeControl(moduleRoot, "AGENTS.md", "instructions\n");
    await chmod(agentsPath, 0);

    try {
      await assert.rejects(
        inspectMountedModule(config),
        /Control cannot be read: AGENTS\.md/u,
      );
    } finally {
      await chmod(agentsPath, 0o600);
    }
  });

  it("does not follow a control symlink", async () => {
    const { config, moduleRoot } = await mountedModule();
    const outside = join(moduleRoot, "..", "outside-source-map.yaml");
    await writeFile(
      outside,
      "units: {external: {topics: [], lectures: [], textbook: [], tutorials: []}}\n",
    );
    const sourceMap = join(moduleRoot, "00 Module Admin", "40 Source Map.yaml");
    await mkdir(dirname(sourceMap), { recursive: true });
    await symlink(outside, sourceMap);

    const result = await inspectMountedModule(config);

    assert.equal(result.controls.sourceMap, undefined);
  });

  it("does not follow a symlinked control ancestor", async () => {
    const { config, moduleRoot } = await mountedModule();
    const outside = join(moduleRoot, "..", "outside-admin");
    await mkdir(outside);
    await writeFile(
      join(outside, "00 Module Profile.md"),
      "# External profile\n",
    );
    await writeFile(join(outside, "01 Module Records.json"), "{}\n");
    await writeFile(join(outside, "00 Module.json"), "{}\n");
    await symlink(outside, join(moduleRoot, "00 Module Admin"));

    const result = await inspectMountedModule(config);

    assert.equal(result.controls.profile, undefined);
    await assert.rejects(
      readMountedRecordSelection(moduleRoot, config.module, config.semester),
    );
  });

  it("refuses a canonical head that changes while its generation is read", async () => {
    const { config, moduleRoot } = await mountedModule();
    const identity = { moduleCode: config.module };
    const files = canonicalFixture({
      head: identity,
      generation: identity,
      identity,
    });
    for (const file of files)
      if (file.kind === "file")
        await writeControl(
          moduleRoot,
          file.path,
          Buffer.from(file.bytes).toString("utf8"),
        );
    const { inventory } = await inventoryMountedModule(config);
    const replacement = canonicalFixture({
      head: identity,
      generation: identity,
      identity: { ...identity, title: "Changed synthetic subject" },
    });
    let reads = 0;
    await assert.rejects(
      readModuleControlView(moduleRoot, {
        ...inventory,
        get entries() {
          if (++reads === 2)
            for (const file of replacement)
              if (file.kind === "file")
                writeFileSync(join(moduleRoot, file.path), file.bytes);
          return inventory.entries;
        },
      }),
      /Module record authority changed during observation/u,
    );
    const restored = await readModuleControlView(moduleRoot, inventory);
    assert.equal(restored.read.kind, "canonical");
    if (restored.read.kind === "canonical")
      assert.equal(
        restored.read.controls.find(
          (control) => control.role === "module-identity",
        )?.value.title,
        "Changed synthetic subject",
      );
  });

  it("refuses a canonical head omitted by a stale inventory", async () => {
    const { config, moduleRoot } = await mountedModule();
    await writeControl(moduleRoot, headPath, "{}\n");
    const { inventory } = await inventoryMountedModule(config);
    await assert.rejects(
      readModuleControlView(moduleRoot, {
        ...inventory,
        entries: inventory.entries.filter(({ path }) => path !== headPath),
      }),
      /Module record authority changed during observation/u,
    );
  });

  it("refuses a canonical head present only during the middle observation", async (context) => {
    const { config, moduleRoot } = await mountedModule();
    const identity = { moduleCode: config.module };
    const files = canonicalFixture({
      head: identity,
      generation: identity,
      identity,
    });
    for (const file of files)
      if (file.kind === "file")
        await writeControl(
          moduleRoot,
          file.path,
          Buffer.from(file.bytes).toString("utf8"),
        );
    const { inventory } = await inventoryMountedModule(config);
    const initial = files.find((file) => file.path === headPath);
    assert.ok(initial?.kind === "file");
    const head = join(moduleRoot, headPath);
    await rm(head);
    const filesystem = createRequire(import.meta.url)(
      "node:fs/promises",
    ) as typeof import("node:fs/promises");
    const openFile = open;
    const replacement = context.mock.method(
      filesystem,
      "open",
      async (...args: Parameters<typeof openFile>) => {
        const handle = await openFile(...args);
        if (args[0] === head) {
          const close = handle.close.bind(handle);
          handle.close = async () => {
            await close();
            unlinkSync(head);
          };
        }
        return handle;
      },
    );
    syncBuiltinESMExports();
    let reads = 0;
    try {
      await assert.rejects(
        readModuleControlView(moduleRoot, {
          ...inventory,
          get entries() {
            if (++reads === 2) writeFileSync(head, initial.bytes);
            return inventory.entries;
          },
        }),
        /Module record authority changed during observation/u,
      );
    } finally {
      replacement.mock.restore();
      syncBuiltinESMExports();
    }
  });
});

async function mountedModule(): Promise<{
  config: LocalConfig;
  moduleRoot: string;
}> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-controls-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const moduleRoot = join(driveMount, "Modules", "Y2S1", "MH2100");
  await mkdir(moduleRoot, { recursive: true });
  await mkdir(stateRoot, { recursive: true });
  return {
    moduleRoot,
    config: {
      driveMount,
      stateRoot,
      semester: "Y2S1",
      module: "MH2100",
      semesterRoots: { Y2S1: "Modules/Y2S1" },
    },
  };
}

async function writeControl(
  moduleRoot: string,
  relativePath: string,
  contents: string,
): Promise<void> {
  const path = join(moduleRoot, relativePath);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
}
