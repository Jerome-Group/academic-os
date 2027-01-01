import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import type { AcademicConfig } from "../../src/config/index.js";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import {
  moduleControlContents,
  validModuleControls,
} from "./module-controls.js";

export async function morningFixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "morning-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config: AcademicConfig = {
    driveMount: join(root, "Drive"),
    stateRoot: join(root, "State"),
    activeSemester: "Y2S1",
    semesters: {
      Y2S1: { root: "Modules/Y2S1", modules: ["MH2100"], status: "active" },
    },
  };
  await mkdir(config.stateRoot, { mode: 0o700 });
  const moduleRoot = join(config.driveMount, "Modules/Y2S1/MH2100");
  for (const [path, body] of moduleControlContents(validModuleControls())) {
    await mkdir(dirname(join(moduleRoot, path)), { recursive: true });
    await writeFile(join(moduleRoot, path), body);
  }
  const configPath = join(root, "config.json");
  await writeFile(configPath, JSON.stringify(config));
  return {
    config,
    configPath,
    moduleRoot,
    root,
    register: join(moduleRoot, writtenControlPaths.taskRegister),
    index: join(config.stateRoot, "morning/index.sqlite"),
  };
}
