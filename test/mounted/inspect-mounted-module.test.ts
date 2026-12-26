import assert from "node:assert/strict";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  inspectMountedModule,
  OperationalError,
} from "../../src/mounted/index.js";
import type { LocalConfig } from "../../src/mounted/types.js";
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

  it("turns an unreadable control into an operational failure", async (t) => {
    const { config, moduleRoot } = await mountedModule();
    const agentsPath = join(moduleRoot, "AGENTS.md");
    await writeControl(moduleRoot, "AGENTS.md", "instructions\n");
    await chmod(agentsPath, 0);

    try {
      const denied = await readFile(agentsPath).then(
        () => false,
        (error: unknown) => {
          assert.ok(error instanceof Error && "code" in error);
          assert.equal(error.code, "EACCES");
          return true;
        },
      );
      if (!denied && process.getuid?.() === 0) {
        t.skip("root can read the mode-zero control");
        return;
      }
      assert.ok(denied, "fixture must be unreadable");
      await assert.rejects(inspectMountedModule(config), {
        name: OperationalError.name,
        code: "operational-failure",
        message: "Control cannot be read: AGENTS.md.",
      });
    } finally {
      await chmod(agentsPath, 0o600);
    }
  });

  it("does not follow a control symlink", async () => {
    const { config, moduleRoot } = await mountedModule();
    const outside = join(moduleRoot, "..", "outside-source-map.json");
    await writeFile(outside, "{}\n");
    const sourceMap = join(moduleRoot, "00 Module Admin", "40 Source Map.json");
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
    await symlink(outside, join(moduleRoot, "00 Module Admin"));

    const result = await inspectMountedModule(config);

    assert.equal(result.controls.profile, undefined);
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
