import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs, {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  interpolateModuleCode,
  pinnedDocumentNames,
  pinnedDocumentPaths,
} from "../../src/contract/pinned-documents.js";
import {
  executePinnedDocumentRefresh,
  type PinnedRefreshPlan,
  planPinnedDocumentRefresh,
} from "../../src/pinned/index.js";
import { testModuleContract } from "../fixtures/module-contract.js";

const temporaryRoots: string[] = [];
const teachingProcedure = pinnedDocumentPaths.teachingProcedure;

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

function seededBody(name: keyof typeof pinnedDocumentPaths, module: string) {
  return interpolateModuleCode(
    testModuleContract.pinnedDocuments[name],
    module,
  );
}

async function cohortTree(modules = ["MH2100"]): Promise<{
  driveMount: string;
  stateRoot: string;
  moduleRoots: Map<string, string>;
}> {
  // Resolved, because that is what `observeCohortPinnedCopies` hands the executor and macOS puts
  // the temporary directory behind a symlink.
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "academic-os-pinned-")),
  );
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "state");
  await mkdir(stateRoot, { recursive: true });
  const moduleRoots = new Map<string, string>();
  for (const module of modules) {
    const moduleRoot = join(driveMount, "Modules", "Y2S1", module);
    moduleRoots.set(module, moduleRoot);
    for (const name of pinnedDocumentNames) {
      const path = join(moduleRoot, pinnedDocumentPaths[name]);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, seededBody(name, module), "utf8");
    }
  }
  return { driveMount, stateRoot, moduleRoots };
}

function cohortOf(tree: {
  driveMount: string;
  stateRoot: string;
  moduleRoots: Map<string, string>;
}) {
  return { ...tree, modules: [], unresolved: [] };
}

async function planFor(
  moduleRoots: ReadonlyMap<string, string>,
): Promise<PinnedRefreshPlan> {
  const modules = await Promise.all(
    [...moduleRoots.keys()].map(async (module) => ({
      module,
      semester: "Y2S1",
      controls: Object.fromEntries(
        await Promise.all(
          pinnedDocumentNames.map(async (name) => [
            name,
            await readFile(
              join(moduleRoots.get(module) ?? "", pinnedDocumentPaths[name]),
              "utf8",
            ).catch(() => undefined),
          ]),
        ),
      ),
    })),
  );
  return planPinnedDocumentRefresh({
    modules,
    pinnedDocuments: testModuleContract.pinnedDocuments,
  });
}

async function journalEvents(journal: string | undefined) {
  assert.ok(journal);
  return (await readFile(journal, "utf8"))
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe("executePinnedDocumentRefresh", () => {
  it("journals verified replacement and preserves the exact original bytes", async () => {
    const tree = await cohortTree();
    const target = join(
      tree.moduleRoots.get("MH2100") ?? "",
      teachingProcedure,
    );
    const original = Buffer.from("\uFEFF# Local procedure\r\n", "utf8");
    await writeFile(target, original);
    const plan = await planFor(tree.moduleRoots);
    const cohort = cohortOf(tree);

    const preview = await executePinnedDocumentRefresh({
      plan,
      cohort,
      mode: "preview",
    });
    assert.equal(preview.outcome, "stale");
    assert.equal(preview.rewritten, 0);
    assert.equal(preview.journal, undefined);
    assert.deepEqual(await readFile(target), original);
    assert.deepEqual(await readdir(tree.stateRoot), []);

    const report = await executePinnedDocumentRefresh({
      plan,
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.outcome, "current");
    assert.equal(report.rewritten, 1);
    const published = await readFile(target);
    assert.deepEqual(
      published,
      Buffer.from(seededBody("teachingProcedure", "MH2100")),
    );
    const events = await journalEvents(report.journal);
    assert.deepEqual(
      events.map(({ type, sequence }) => [type, sequence]),
      [
        ["backup", 0],
        ["intent", 1],
        ["result", 2],
      ],
    );
    const [backup, intent, result] = events;
    assert.ok(backup && intent && result);
    assert.deepEqual(await readFile(String(backup.backup)), original);
    assert.equal(intent.backup, backup.backup);
    assert.equal(intent.path, teachingProcedure);
    assert.equal(intent.module, "MH2100");
    const hash = (bytes: Buffer) =>
      createHash("sha256").update(bytes).digest("hex");
    assert.equal(backup.from, hash(original));
    assert.equal(intent.from, hash(original));
    assert.equal(intent.to, hash(published));
    assert.equal(result.outcome, "rewritten");
    assert.equal(backup.runId, intent.runId);
    assert.equal(intent.runId, result.runId);
  });

  it("refuses invalid UTF-8 before any target is rewritten", async () => {
    const tree = await cohortTree(["CC0006", "MH2100"]);
    const first = join(tree.moduleRoots.get("CC0006") ?? "", teachingProcedure);
    const invalid = join(
      tree.moduleRoots.get("MH2100") ?? "",
      teachingProcedure,
    );
    await writeFile(first, "# Stale but valid\n", "utf8");
    await writeFile(invalid, Uint8Array.of(0xff));

    const report = await executePinnedDocumentRefresh({
      plan: await planFor(tree.moduleRoots),
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.outcome, "refused");
    assert.equal(report.rewritten, 0);
    assert.match(report.refusals.join(" "), /not valid UTF-8/u);
    assert.equal(await readFile(first, "utf8"), "# Stale but valid\n");
    assert.deepEqual(await readFile(invalid), Buffer.from([0xff]));
  });

  it("creates a copy that was missing, and journals it with no prior checksum", async () => {
    const tree = await cohortTree();
    const target = join(
      tree.moduleRoots.get("MH2100") ?? "",
      teachingProcedure,
    );
    await rm(target);

    const report = await executePinnedDocumentRefresh({
      plan: await planFor(tree.moduleRoots),
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.rewritten, 1);
    assert.equal(
      await readFile(target, "utf8"),
      seededBody("teachingProcedure", "MH2100"),
    );
    const events = await journalEvents(report.journal);
    assert.deepEqual(
      events.map(({ type }) => type),
      ["intent", "result"],
    );
    assert.equal(events[0]?.from, null);
    assert.equal(events[0]?.backup, undefined);
  });

  it("refuses the whole run when one target moved under the plan, writing nothing", async () => {
    const tree = await cohortTree(["CC0006", "MH2100"]);
    for (const module of ["CC0006", "MH2100"]) {
      await writeFile(
        join(tree.moduleRoots.get(module) ?? "", teachingProcedure),
        `# Edited in ${module}\n`,
        "utf8",
      );
    }
    const plan = await planFor(tree.moduleRoots);
    const moved = join(tree.moduleRoots.get("MH2100") ?? "", teachingProcedure);
    await writeFile(moved, "# Edited again, after the plan\n", "utf8");

    const report = await executePinnedDocumentRefresh({
      plan,
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.outcome, "refused");
    assert.equal(report.rewritten, 0);
    assert.match(report.refusals.join(" "), /MH2100/u);
    assert.equal(
      await readFile(moved, "utf8"),
      "# Edited again, after the plan\n",
    );
    assert.equal(
      await readFile(
        join(tree.moduleRoots.get("CC0006") ?? "", teachingProcedure),
        "utf8",
      ),
      "# Edited in CC0006\n",
    );
  });

  it("refuses a target that resolves outside the Drive mount", async () => {
    const tree = await cohortTree();
    const outside = join(dirname(tree.driveMount), "pinned-escape.md");
    await writeFile(outside, "# Edited in the module\n", "utf8");
    const target = join(
      tree.moduleRoots.get("MH2100") ?? "",
      teachingProcedure,
    );
    await rm(target);
    await symlink(outside, target);

    const report = await executePinnedDocumentRefresh({
      plan: await planFor(tree.moduleRoots),
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.outcome, "refused");
    assert.equal(report.rewritten, 0);
    assert.match(
      report.refusals.join(" "),
      /the target is not an ordinary file/u,
    );
    assert.equal(await readFile(outside, "utf8"), "# Edited in the module\n");
  });

  it("refuses an ordinary target reached through an ancestor outside its configured root", async () => {
    const tree = await cohortTree();
    const moduleRoot = tree.moduleRoots.get("MH2100") ?? "";
    const outsideDocs = join(tree.driveMount, "Other Project", "docs");
    await mkdir(outsideDocs, { recursive: true });
    await writeFile(
      join(outsideDocs, "20 Teaching Procedure.md"),
      "# Outside project\n",
      "utf8",
    );
    await rm(join(moduleRoot, "docs"), { recursive: true });
    await symlink(outsideDocs, join(moduleRoot, "docs"));

    const report = await executePinnedDocumentRefresh({
      plan: await planFor(tree.moduleRoots),
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.outcome, "refused");
    assert.equal(report.rewritten, 0);
    assert.match(
      report.refusals.join(" "),
      /ancestor docs is not an ordinary directory/u,
    );
    assert.equal(
      await readFile(join(outsideDocs, "20 Teaching Procedure.md"), "utf8"),
      "# Outside project\n",
    );
  });

  it("refuses a missing target whose parent is a symlink within the Drive mount", async () => {
    const tree = await cohortTree();
    const moduleRoot = tree.moduleRoots.get("MH2100") ?? "";
    const outsideDocs = join(tree.driveMount, "Other Project", "docs");
    await mkdir(outsideDocs, { recursive: true });
    for (const name of pinnedDocumentNames) {
      const relativePath = pinnedDocumentPaths[name];
      if (name === "teachingProcedure" || !relativePath.startsWith("docs/")) {
        continue;
      }
      const source = join(moduleRoot, relativePath);
      const destination = join(outsideDocs, relativePath.slice(5));
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, await readFile(source));
    }
    await rm(join(moduleRoot, "docs"), { recursive: true });
    await symlink(outsideDocs, join(moduleRoot, "docs"));

    const report = await executePinnedDocumentRefresh({
      plan: await planFor(tree.moduleRoots),
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.outcome, "refused");
    assert.equal(report.rewritten, 0);
    assert.match(
      report.refusals.join(" "),
      /ancestor docs is not an ordinary directory/u,
    );
    await assert.rejects(
      readFile(join(outsideDocs, basename(teachingProcedure))),
      { code: "ENOENT" },
    );
  });

  it("refuses a copy whose folder is not there, which is structure to seed", async () => {
    const tree = await cohortTree();
    const moduleRoot = tree.moduleRoots.get("MH2100") ?? "";
    await rm(join(moduleRoot, "docs"), { recursive: true });

    const report = await executePinnedDocumentRefresh({
      plan: await planFor(tree.moduleRoots),
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.outcome, "refused");
    assert.equal(report.rewritten, 0);
    assert.match(
      report.refusals.join(" "),
      /structure to seed rather than a copy to rewrite/u,
    );
    assert.equal(
      report.refusals.some((line) => line.includes(tree.driveMount)),
      false,
    );
  });

  it("journals partial publication and retries only the retained copy", async (t) => {
    const tree = await cohortTree(["CC0006", "MH2100"]);
    const first = join(tree.moduleRoots.get("CC0006") ?? "", teachingProcedure);
    const second = join(
      tree.moduleRoots.get("MH2100") ?? "",
      teachingProcedure,
    );
    const firstOriginal = "# Edited in CC0006\n";
    const secondOriginal = "# Edited in MH2100\n";
    await writeFile(first, firstOriginal, "utf8");
    await writeFile(second, secondOriginal, "utf8");
    const plan = await planFor(tree.moduleRoots);
    const open = fs.open;
    const denied = t.mock.method(
      fs,
      "open",
      async (...args: Parameters<typeof open>) => {
        const [path, flags] = args;
        if (
          typeof path === "string" &&
          dirname(path) === dirname(second) &&
          basename(path).endsWith(".pending") &&
          flags === "wx"
        ) {
          throw new Error("fixture: marker open denied");
        }
        return open(...args);
      },
    );
    syncBuiltinESMExports();
    const report = await executePinnedDocumentRefresh({
      plan,
      cohort: cohortOf(tree),
      mode: "apply",
    }).finally(() => {
      denied.mock.restore();
      syncBuiltinESMExports();
    });

    assert.equal(report.outcome, "partially-rewritten");
    assert.equal(report.rewritten, 1);
    assert.match(
      report.refusals.join(" "),
      /MH2100.*fixture: marker open denied/u,
    );
    const firstPublished = seededBody("teachingProcedure", "CC0006");
    assert.equal(await readFile(first, "utf8"), firstPublished);
    assert.equal(await readFile(second, "utf8"), secondOriginal);
    const events = await journalEvents(report.journal);
    assert.deepEqual(
      events.map(({ module, type }) => [module, type]),
      [
        ["CC0006", "backup"],
        ["MH2100", "backup"],
        ["CC0006", "intent"],
        ["CC0006", "result"],
        ["MH2100", "intent"],
        ["MH2100", "refused"],
      ],
    );
    assert.equal(
      await readFile(String(events[0]?.backup), "utf8"),
      firstOriginal,
    );
    assert.equal(
      await readFile(String(events[1]?.backup), "utf8"),
      secondOriginal,
    );
    await assert.rejects(readFile(String(events[4]?.capture)), {
      code: "ENOENT",
    });
    await assert.rejects(readFile(String(events[4]?.recoveryMarker)), {
      code: "ENOENT",
    });

    const retry = await executePinnedDocumentRefresh({
      plan: await planFor(tree.moduleRoots),
      cohort: cohortOf(tree),
      mode: "apply",
    });
    assert.equal(retry.outcome, "current");
    assert.equal(retry.rewritten, 1);
    assert.deepEqual(
      (await journalEvents(retry.journal)).map(({ module, type }) => [
        module,
        type,
      ]),
      [
        ["MH2100", "backup"],
        ["MH2100", "intent"],
        ["MH2100", "result"],
      ],
    );
    assert.equal(await readFile(first, "utf8"), firstPublished);
    assert.equal(
      await readFile(second, "utf8"),
      seededBody("teachingProcedure", "MH2100"),
    );
  });

  it("leaves a cohort that is already current untouched and writes no journal", async () => {
    const tree = await cohortTree(["CC0006", "MH2100"]);

    const report = await executePinnedDocumentRefresh({
      plan: await planFor(tree.moduleRoots),
      cohort: cohortOf(tree),
      mode: "apply",
    });

    assert.equal(report.outcome, "current");
    assert.equal(report.rewritten, 0);
    assert.equal(report.journal, undefined);
    assert.deepEqual(await readdir(join(tree.stateRoot)), []);
  });
});
