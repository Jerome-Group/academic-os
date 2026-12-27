import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { runCli } from "../support/run-cli.js";

it("selects a multi-unit review exercise without creating coverage; refuses invalid or unavailable sources", async () => {
  const root = await mkdtemp(join(tmpdir(), "review-exercise-"));
  try {
    await mkdir(join(root, "00 Module Admin"));
    await mkdir(join(root, "30 Assessments", "40 Finals"), { recursive: true });
    const file = "30 Assessments/40 Finals/Review_Questions.pdf";
    const path = join(root, file);
    const mapPath = join(root, "00 Module Admin", "40 Source Map.json");
    const map = JSON.stringify({
      units: ["Handout 1", "Handout 2"].map((unit) => ({
        unit,
        source: { topics: [unit], lectures: [], textbook: [], tutorials: [] },
      })),
      exercise_sets: [
        {
          block: "Review Part I",
          exercises: "Questions 1-10",
          units: ["Handout 1", "Handout 2"],
          sources: [{ file, locator: "Questions 1-10", role: "questions" }],
        },
      ],
    });
    await writeFile(mapPath, map);
    await writeFile(path, "synthetic issued bytes");
    const select = (selectedRoot = root) =>
      runCli(
        "learning",
        "exercise",
        "--root",
        selectedRoot,
        "--target",
        "Review Part I",
        "--json",
      );
    const result = await select();
    assert.equal(result.exitCode, 0, result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.pattern, "tutorial");
    assert.deepEqual(report.units, ["Handout 1", "Handout 2"]);
    assert.equal(report.unit, undefined);
    assert.equal(report.sourceMapPath, "00 Module Admin/40 Source Map.json");
    assert.equal(
      report.sourceMapSha256,
      createHash("sha256").update(map).digest("hex"),
    );
    assert.deepEqual(report.writes, []);
    assert.equal(
      report.sources[0].sha256,
      createHash("sha256").update("synthetic issued bytes").digest("hex"),
    );
    assert.equal(await readFile(path, "utf8"), "synthetic issued bytes");
    assert.equal(await readFile(mapPath, "utf8"), map);
    await assert.rejects(readdir(join(root, "70 Learning")), {
      code: "ENOENT",
    });
    const assertRefused = async (
      code: string,
      message: string,
      selectedRoot = root,
    ) => {
      const result = await select(selectedRoot);
      assert.equal(result.exitCode, 2, result.stdout + result.stderr);
      assert.deepEqual(JSON.parse(result.stdout).error, { code, message });
      await assert.rejects(readdir(join(root, "70 Learning")), {
        code: "ENOENT",
      });
    };
    const linkedRoot = join(root, "linked-root");
    await symlink(root, linkedRoot);
    await assertRefused(
      "invalid-target",
      "Exercise selection requires an ordinary module root.",
      linkedRoot,
    );
    await writeFile(
      mapPath,
      map.replace('["Handout 1","Handout 2"]', '["Invented"]'),
    );
    await assertRefused(
      "invalid-target",
      "Exercise set 1 units must be unique existing Lecture-unit keys.",
    );
    await writeFile(mapPath, `\uFEFF${map}`);
    await assertRefused(
      "invalid-target",
      "JSON parser reported: Expected a JSON value at character 0.",
    );
    await rm(mapPath);
    await assertRefused(
      "invalid-target",
      "Source Map component cannot be read: 40 Source Map.json.",
    );
    await writeFile(mapPath, map);
    await rm(path);
    await assertRefused(
      "invalid-target",
      "Exercise source component cannot be read: Review_Questions.pdf.",
    );
    await symlink(mapPath, path);
    await assertRefused(
      "symlink-target",
      "Exercise source component is a symbolic link: Review_Questions.pdf.",
    );
    await rm(path);
    await writeFile(path, "");
    await assertRefused(
      "invalid-target",
      `Source has no ordinary materialized bytes: ${file}.`,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
